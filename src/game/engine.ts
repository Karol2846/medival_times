import { defaultConfig, type GameConfig } from "./config";
import {
  buildCost,
  buildDuration,
  buildProblem,
  foodReserve,
  isHungry,
  levelAt,
  netRates,
  parallelBuilds,
  populationLimit,
  populationTarget,
  raiseBuilding,
  removeBuilding,
  storageCapacity,
} from "./rules";
import { mapAmounts, RESOURCES, type Amounts, type Castle, type GameEvent, type GameState, type Outcome } from "./types";
import { toUnits } from "./units";

export function createGame(config: GameConfig = defaultConfig): GameState {
  const { resources, population, buildings } = config.start;
  const state: GameState = {
    version: 2,
    time: 0,
    nextId: 2,
    resources: mapAmounts((r) => toUnits(resources[r])),
    hungry: false,
    castles: [
      {
        id: 1,
        buildings: structuredClone(buildings),
        constructions: [],
        demolitions: [],
        queue: [],
        population,
        populationChange: null,
      },
    ],
  };
  settle(config, state, []);
  return state;
}

/**
 * Przesuwa grę do chwili `to` (czas gry w ms). Liczy od zdarzenia do zdarzenia, a pomiędzy nimi
 * tempo jest stałe, więc jeden długi skok daje dokładnie ten sam stan co wiele krótkich.
 */
export function advance(state: GameState, to: number, config: GameConfig = defaultConfig): Outcome {
  const next = structuredClone(state);
  const events: GameEvent[] = [];
  const target = Math.floor(to);
  settle(config, next, events);
  while (next.time < target) {
    flow(config, next, Math.min(target, nextEventTime(config, next)), events);
    settle(config, next, events);
  }
  return { state: next, events };
}

/**
 * Wykonuje wszystko, co należy się w bieżącej chwili. Zmienia przekazany stan.
 * Powtórzone w tej samej chwili nic już nie robi, na tym opiera się niezależność od podziału czasu.
 */
export function settle(config: GameConfig, state: GameState, events: GameEvent[]): void {
  for (const castle of state.castles) finishConstructions(state, castle, events);
  finishDemolitions(config, state, events);
  for (const castle of state.castles) changePopulation(config, state, castle);
  for (const castle of state.castles) startConstructions(config, state, castle, events);

  const hungry = isHungry(config, state);
  if (hungry !== state.hungry) {
    state.hungry = hungry;
    events.push({ kind: hungry ? "hungerStarted" : "hungerEnded", time: state.time });
  }
  for (const castle of state.castles) schedulePopulationChange(config, state, castle);
}

function finishConstructions(state: GameState, castle: Castle, events: GameEvent[]): void {
  const done = castle.constructions
    .filter((c) => c.endsAt <= state.time)
    .sort((a, b) => a.endsAt - b.endsAt || a.id - b.id);
  if (done.length === 0) return;
  castle.constructions = castle.constructions.filter((c) => c.endsAt > state.time);
  for (const { place, type, level } of done) {
    raiseBuilding(castle, { place, type });
    events.push({ kind: "buildFinished", time: state.time, castleId: castle.id, type, place, level });
  }
}

function finishDemolitions(config: GameConfig, state: GameState, events: GameEvent[]): void {
  if (!state.castles.some((castle) => castle.demolitions.some((d) => d.endsAt <= state.time))) return;
  const capacityBefore = storageCapacity(config, state);
  const before = { ...state.resources };
  for (const castle of state.castles) {
    const done = castle.demolitions
      .filter((d) => d.endsAt <= state.time)
      .sort((a, b) => a.endsAt - b.endsAt || a.id - b.id);
    castle.demolitions = castle.demolitions.filter((d) => d.endsAt > state.time);
    for (const { place, type, level, refund } of done) {
      removeBuilding(castle, place);
      for (const r of RESOURCES) state.resources[r] += refund[r];
      // Bez domu nie ma gdzie mieszkać, a ludzie ponad limit płaciliby podatki w nieskończoność.
      if (type === "house") castle.population = Math.min(castle.population, populationLimit(config, castle));
      events.push({ kind: "demolished", time: state.time, castleId: castle.id, type, place, level, refund: { ...refund } });
    }
  }
  // Zwrot albo zburzony magazyn może zapełnić magazyny skokiem, którego `flow` nie zobaczy.
  const capacity = storageCapacity(config, state);
  const rates = netRates(config, state);
  for (const resource of RESOURCES) {
    if (rates[resource] > 0 && before[resource] < capacityBefore && state.resources[resource] >= capacity) {
      events.push({ kind: "storageFull", time: state.time, resource });
    }
  }
}

function changePopulation(config: GameConfig, state: GameState, castle: Castle): void {
  const change = castle.populationChange;
  if (!change || change.at > state.time) return;
  castle.populationChange = null;
  const target = populationTarget(config, state, castle);
  const limit = populationLimit(config, castle);
  const step = Math.max(1, Math.ceil(limit * config.population.change[change.trend].share));
  if (change.trend === "growing") {
    castle.population = Math.max(castle.population, Math.min(target, castle.population + step));
  } else {
    castle.population = Math.min(castle.population, Math.max(target, castle.population - step));
  }
}

function schedulePopulationChange(config: GameConfig, state: GameState, castle: Castle): void {
  const target = populationTarget(config, state, castle);
  if (target === castle.population) {
    castle.populationChange = null;
    return;
  }
  const trend = target > castle.population ? "growing" : "shrinking";
  if (castle.populationChange?.trend === trend) return;
  const { interval } = config.population.change[trend];
  castle.populationChange = { trend, at: state.time + interval };
}

/** Pierwsza pozycja kolejki, jeśli do startu brakuje jej najwyżej surowców. */
function readyItem(config: GameConfig, castle: Castle) {
  const item = castle.queue[0];
  if (!item || castle.constructions.length >= parallelBuilds(config, castle)) return null;
  if ([...castle.constructions, ...castle.demolitions].some((c) => c.place === item.place)) return null;
  if (buildProblem(config, castle, item)) return null;
  const level = levelAt(castle, item.place) + 1;
  return { item, level, cost: buildCost(config, item.type, level) };
}

function startConstructions(config: GameConfig, state: GameState, castle: Castle, events: GameEvent[]): void {
  for (;;) {
    const ready = readyItem(config, castle);
    if (!ready || !RESOURCES.every((r) => state.resources[r] >= ready.cost[r])) return;
    const { item, level, cost } = ready;
    castle.queue.shift();
    for (const r of RESOURCES) state.resources[r] -= cost[r];
    castle.constructions.push({
      ...item,
      level,
      startedAt: state.time,
      endsAt: state.time + buildDuration(config, item.type, level),
      paid: cost,
    });
    events.push({
      kind: "buildStarted",
      time: state.time,
      castleId: castle.id,
      type: item.type,
      place: item.place,
      level,
      paid: { ...cost },
    });
  }
}

/** Najbliższa chwila, w której może zmienić się tempo albo ruszyć budowa. Zawsze po `state.time`. */
function nextEventTime(config: GameConfig, state: GameState): number {
  const rates = netRates(config, state);
  const capacity = storageCapacity(config, state);
  const { food } = state.resources;
  let next = Infinity;

  for (const castle of state.castles) {
    for (const { endsAt } of [...castle.constructions, ...castle.demolitions]) next = Math.min(next, endsAt);
    if (castle.populationChange) next = Math.min(next, castle.populationChange.at);
    const ready = readyItem(config, castle);
    if (ready) next = Math.min(next, state.time + timeToAfford(state.resources, ready.cost, rates, capacity));
  }

  const reserve = foodReserve(config, state);
  if (rates.food < 0 && food > 0) {
    next = Math.min(next, state.time + Math.ceil(food / -rates.food));
    // Pierwsza ms, w której zapas jest już poniżej progu.
    if (food >= reserve) next = Math.min(next, state.time + Math.floor((food - reserve) / -rates.food) + 1);
  } else if (rates.food > 0 && food < reserve && reserve <= capacity) {
    next = Math.min(next, state.time + Math.ceil((reserve - food) / rates.food));
  }
  return next;
}

function timeToAfford(have: Amounts, cost: Amounts, rates: Amounts, capacity: number): number {
  let wait = 0;
  for (const r of RESOURCES) {
    const missing = cost[r] - have[r];
    if (missing <= 0) continue;
    if (rates[r] <= 0 || cost[r] > capacity) return Infinity;
    wait = Math.max(wait, Math.ceil(missing / rates[r]));
  }
  return wait;
}

/** Dolicza surowce do chwili `to` przy stałym tempie. */
function flow(config: GameConfig, state: GameState, to: number, events: GameEvent[]): void {
  const elapsed = to - state.time;
  const rates = netRates(config, state);
  const capacity = storageCapacity(config, state);
  const full: GameEvent[] = [];
  for (const resource of RESOURCES) {
    const have = state.resources[resource];
    const rate = rates[resource];
    if (rate < 0) {
      state.resources[resource] = Math.max(0, have + rate * elapsed);
    } else if (rate > 0 && have < capacity) {
      // Zwrot za budowę albo burzenie może przekroczyć pojemność: wtedy nic nie przepada, produkcja stoi.
      state.resources[resource] = Math.min(capacity, have + rate * elapsed);
      const wait = Math.ceil((capacity - have) / rate);
      if (wait <= elapsed) full.push({ kind: "storageFull", time: state.time + wait, resource });
    }
  }
  events.push(...full.sort((a, b) => a.time - b.time));
  state.time = to;
}
