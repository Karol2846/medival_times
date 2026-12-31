import { demolish, enqueue, reorderQueue, type ActionResult } from "./actions";
import type { BuildingConfig, Curve, GameConfig } from "./config";
import { advance, createGame } from "./engine";
import { BUILDING_TYPES, type BuildTarget, type Castle, type GameEvent, type GameState, type Outcome, type Place } from "./types";
import { DAY, HOUR, MINUTE } from "./units";

export const linear = (base: number): Curve => ({ base, exponent: 1 });

const building = (maxLevel: number, gold = 0): BuildingConfig => ({
  cost: { wood: linear(10), stone: linear(10), ...(gold ? { gold: linear(gold) } : {}) },
  duration: linear(HOUR),
  maxLevel,
});

/** Mały config z prostymi liczbami: poziom L kosztuje 10 L drewna i kamienia i trwa L godzin. */
export function testConfig(change: (config: GameConfig) => void = () => {}): GameConfig {
  const config: GameConfig = {
    buildings: {
      keep: building(10, 5),
      walls: building(3),
      woodcutter: building(10),
      quarry: building(10),
      farm: building(10),
      house: building(10, 5),
      storehouse: building(10),
    },
    production: { woodcutter: linear(10), quarry: linear(10), farm: linear(20) },
    storage: { keep: linear(1000), storehouse: linear(1000) },
    housing: linear(10),
    parallelBuilds: [
      { keepLevel: 1, builds: 1 },
      { keepLevel: 3, builds: 2 },
    ],
    cancelRefundShare: 1,
    demolition: { refundShare: 0.5, durationShare: 0.1 },
    plots: { initial: 5, perWallLevel: 2, max: 8 },
    population: {
      foodPerHour: 1,
      goldPerHour: 1,
      change: {
        growing: { interval: HOUR, share: 0.1 },
        shrinking: { interval: HOUR, share: 0.1 },
      },
      minShare: 0.2,
      reserveHours: 10,
    },
    forecast: { horizon: 14 * DAY, warnWithin: 7 * DAY, urgentWithin: DAY },
    clockDrift: DAY,
    reportAfter: 5 * MINUTE,
    start: {
      resources: { wood: 100, stone: 100, food: 100, gold: 100 },
      population: 10,
      buildings: [
        { place: "keep", type: "keep", level: 1 },
        { place: "walls", type: "walls", level: 1 },
        { place: 0, type: "woodcutter", level: 1 },
        { place: 1, type: "quarry", level: 1 },
        { place: 2, type: "farm", level: 1 },
        { place: 3, type: "house", level: 1 },
      ],
    },
  };
  change(config);
  return config;
}

export function setLevel(config: GameConfig, place: Place, level: number): void {
  config.start.buildings.find((b) => b.place === place)!.level = level;
}

/** Deterministyczny generator (mulberry32), wynik w [0, 1). */
export function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(random: () => number, items: readonly T[]): T =>
  items[Math.floor(random() * items.length)]!;

export function unwrap(result: ActionResult): Extract<ActionResult, { ok: true }> {
  if (!result.ok) throw new Error(`Akcja odrzucona: ${result.error}`);
  return result;
}

export const castleOf = (state: GameState): Castle => state.castles[0]!;

export function randomTarget(random: () => number): BuildTarget {
  const type = pick(random, BUILDING_TYPES);
  const place = type === "keep" || type === "walls" ? type : Math.floor(random() * 9);
  return { place, type };
}

/** Losuje `tries` pozycji do kolejki; niewykonalne silnik odrzuca. */
export function fillQueue(state: GameState, config: GameConfig, random: () => number, tries: number): GameState {
  for (let i = 0; i < tries; i++) {
    const { id } = pick(random, state.castles);
    const { place, type } = randomTarget(random);
    const result = enqueue(state, id, place, type, config);
    if (result.ok) state = result.state;
  }
  return state;
}

/** Zaczyna burzyć wszystko, co wolno. */
export function demolishAll(state: GameState, config: GameConfig): GameState {
  for (const { id, buildings } of state.castles) {
    for (const { place } of buildings) {
      const result = demolish(state, id, place, config);
      if (result.ok) state = result.state;
    }
  }
  return state;
}

export const queued = (config: GameConfig, seed: number, tries: number): GameState =>
  fillQueue(createGame(config), config, prng(seed), tries);

export function advanceInSteps(state: GameState, to: number, config: GameConfig, step: () => number): Outcome {
  const events: GameEvent[] = [];
  while (state.time < to) {
    const part = advance(state, Math.min(to, state.time + step()), config);
    state = part.state;
    events.push(...part.events);
  }
  return { state, events };
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** Przestawia jedną pozycję na miejsce `toIndex`, przycięte do długości kolejki. */
export function moveInQueue(state: GameState, castleId: number, itemId: number, toIndex: number, config: GameConfig): ActionResult {
  const ids = state.castles.find((c) => c.id === castleId)!.queue.map((q) => q.id).filter((id) => id !== itemId);
  ids.splice(Math.max(0, Math.min(ids.length, toIndex)), 0, itemId);
  return reorderQueue(state, castleId, ids, config);
}
