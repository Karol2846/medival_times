import { defaultConfig, type GameConfig } from "./config";
import { settle } from "./engine";
import {
  buildingAt,
  buildProblem,
  cancelRefund,
  demolishProblem,
  demolitionDuration,
  demolitionRefund,
  findCastle,
  plannedCastle,
  raiseBuilding,
  type BuildProblem,
  type DemolishProblem,
} from "./rules";
import {
  RESOURCES,
  type BuildingType,
  type Castle,
  type GameEvent,
  type GameState,
  type Outcome,
  type Place,
  type QueueItem,
} from "./types";

export type ActionError = BuildProblem | DemolishProblem | "unknownCastle" | "unknownItem";
export type ActionResult =
  /** `dropped`: pozycje usunięte z kolejki, bo po tej akcji nie są już możliwe. */
  ({ ok: true; dropped: QueueItem[] } & Outcome) | { ok: false; error: ActionError };

// Akcje działają w chwili `state.time`, więc najpierw trzeba doliczyć czas przez `advance`.

/** Dodaje jeden poziom budynku na koniec kolejki. */
export function enqueue(
  state: GameState,
  castleId: number,
  place: Place,
  type: BuildingType,
  config: GameConfig = defaultConfig,
): ActionResult {
  return act(state, castleId, config, (castle, next) => {
    const item: QueueItem = { id: next.nextId, place, type };
    const problem = buildProblem(config, plannedCastle(castle), item);
    if (problem) return problem;
    next.nextId += 1;
    castle.queue.push(item);
    return [];
  });
}

/** Ustawia całą kolejkę w podanej kolejności, naraz. Odmawia, gdy kolejka by się zablokowała. */
export function reorderQueue(
  state: GameState,
  castleId: number,
  itemIds: readonly number[],
  config: GameConfig = defaultConfig,
): ActionResult {
  return act(state, castleId, config, (castle) => {
    const byId = new Map(castle.queue.map((q) => [q.id, q]));
    const queue = [...new Set(itemIds)].flatMap((id) => byId.get(id) ?? []);
    if (queue.length !== castle.queue.length || itemIds.length !== queue.length) return "unknownItem";
    const problem = queueProblem(config, castle, queue);
    if (problem) return problem;
    castle.queue = queue;
    return [];
  });
}

/** Powód, dla którego kolejka w tej kolejności kiedyś by stanęła na zawsze. */
export const queueProblem = (config: GameConfig, castle: Castle, queue: QueueItem[]): BuildProblem | null =>
  keepFeasible(config, castle, queue).problem;

/**
 * Usuwa pozycje z kolejki albo przerywa trwające budowy (ze zwrotem kosztu) i burzenia, naraz.
 * Przerwane burzenie zostawia stary budynek, więc z kolejki wypada wszystko, co miało stanąć na jego parceli.
 * Pomija id, których już nie ma. W `dropped` są tylko pozycje spoza `itemIds`.
 */
export function cancel(
  state: GameState,
  castleId: number,
  itemIds: readonly number[],
  config: GameConfig = defaultConfig,
): ActionResult {
  return act(state, castleId, config, (castle, next) => {
    const stays = ({ id }: { id: number }) => !itemIds.includes(id);
    if ([...castle.constructions, ...castle.demolitions, ...castle.queue].every(stays)) return "unknownItem";
    for (const construction of castle.constructions) {
      if (stays(construction)) continue;
      const refund = cancelRefund(config, construction);
      for (const r of RESOURCES) next.resources[r] += refund[r];
    }
    const keptPlaces = new Set(castle.demolitions.filter((d) => !stays(d)).map((d) => d.place));
    castle.constructions = castle.constructions.filter(stays);
    castle.demolitions = castle.demolitions.filter(stays);
    const queue = castle.queue.filter(stays);
    castle.queue = keepFeasible(config, castle, queue.filter((q) => !keptPlaces.has(q.place))).kept;
    return queue.filter((q) => !castle.queue.includes(q));
  });
}

/** Zaczyna burzyć cały budynek, od razu i poza kolejką. Przerywa to `cancel`. */
export function demolish(
  state: GameState,
  castleId: number,
  place: Place,
  config: GameConfig = defaultConfig,
): ActionResult {
  return act(state, castleId, config, (castle, next) => {
    const problem = demolishProblem(castle, place);
    if (problem) return problem;
    const { type, level } = buildingAt(castle, place)!;
    castle.demolitions.push({
      id: next.nextId,
      place,
      type,
      level,
      startedAt: next.time,
      endsAt: next.time + demolitionDuration(config, type, level),
      refund: demolitionRefund(config, type, level),
    });
    next.nextId += 1;
    // Zostawione poziomy tego budynku po burzeniu postawiłyby go od nowa.
    const dropped = castle.queue.filter((q) => q.place === place);
    castle.queue = castle.queue.filter((q) => q.place !== place);
    return dropped;
  });
}

function act(
  state: GameState,
  castleId: number,
  config: GameConfig,
  change: (castle: Castle, next: GameState) => QueueItem[] | ActionError,
): ActionResult {
  const next = structuredClone(state);
  const castle = findCastle(next, castleId);
  if (!castle) return { ok: false, error: "unknownCastle" };
  const result = change(castle, next);
  if (typeof result === "string") return { ok: false, error: result };
  const events: GameEvent[] = [];
  settle(config, next, events);
  return { ok: true, state: next, events, dropped: result };
}

/** Oddziela pozycje, które po wykonaniu poprzednich dadzą się zbudować, od niemożliwych. */
function keepFeasible(config: GameConfig, castle: Castle, queue: QueueItem[]) {
  const plan = plannedCastle(castle, []);
  const kept: QueueItem[] = [];
  const dropped: QueueItem[] = [];
  let problem: BuildProblem | null = null;
  for (const item of queue) {
    const found = buildProblem(config, plan, item);
    if (found) {
      problem ??= found;
      dropped.push(item);
    } else {
      raiseBuilding(plan, item);
      kept.push(item);
    }
  }
  return { kept, dropped, problem };
}
