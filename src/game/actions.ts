import { defaultConfig, type GameConfig } from "./config";
import { settle } from "./engine";
import { buildProblem, findCastle, raiseBuilding, type BuildProblem } from "./rules";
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

export type ActionError = BuildProblem | "unknownCastle" | "unknownItem";
export type ActionResult =
  /** `dropped`: pozycje usunięte z kolejki, bo bez anulowanej budowy nigdy by nie ruszyły. */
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
    const problem = buildProblem(config, planned(castle, castle.queue), item);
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

/** Usuwa pozycję z kolejki albo przerywa trwającą budowę i zwraca 100% kosztu. */
export function cancel(
  state: GameState,
  castleId: number,
  itemId: number,
  config: GameConfig = defaultConfig,
): ActionResult {
  return act(state, castleId, config, (castle, next) => {
    const construction = castle.constructions.find((c) => c.id === itemId);
    if (construction) {
      for (const r of RESOURCES) next.resources[r] += construction.paid[r];
      castle.constructions = castle.constructions.filter((c) => c !== construction);
    } else if (castle.queue.some((q) => q.id === itemId)) {
      castle.queue = castle.queue.filter((q) => q.id !== itemId);
    } else {
      return "unknownItem";
    }
    const { kept, dropped } = keepFeasible(config, castle, castle.queue);
    castle.queue = kept;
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

/** Zamek po ukończeniu trwających budów i podanych pozycji kolejki. */
function planned(castle: Castle, queue: QueueItem[]): Castle {
  const plan = structuredClone(castle);
  for (const item of [...castle.constructions, ...queue]) raiseBuilding(plan, item);
  return plan;
}

/** Oddziela pozycje, które po wykonaniu poprzednich dadzą się zbudować, od niemożliwych. */
function keepFeasible(config: GameConfig, castle: Castle, queue: QueueItem[]) {
  const plan = planned(castle, []);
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
