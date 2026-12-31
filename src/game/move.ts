import { queueProblem, type ActionError } from "./actions";
import type { GameConfig } from "./config";
import type { Castle } from "./types";

export type MovePlan = { ok: true; order: number[] } | { ok: false; error: ActionError };

/**
 * Nowa kolejność po przesunięciu sąsiednich pozycji `ids` w stronę `beforeId` (null: koniec kolejki).
 * Gdy cały blok nie może tam stanąć (np. farma wyżej niż poziom Zamku, którego potrzebuje), każdy poziom
 * idzie tak daleko, jak się da, nawet między poziomy innego budynku. Odmowa dopiero, gdy nic nie drgnie.
 */
export function planMove(castle: Castle, ids: readonly number[], beforeId: number | null, config: GameConfig): MovePlan {
  const { queue } = castle;
  const block = queue.filter((q) => ids.includes(q.id));
  const rest = queue.filter((q) => !ids.includes(q.id));
  const target = beforeId === null ? rest.length : rest.findIndex((q) => q.id === beforeId);
  if (block.length === 0 || target < 0) return { ok: false, error: "unknownItem" };

  const whole = rest.toSpliced(target, 0, ...block);
  const problem = queueProblem(config, castle, whole);
  if (!problem) return { ok: true, order: whole.map((q) => q.id) };

  const up = target < queue.indexOf(block[0]!);
  let order = queue;
  let limit = up ? target : target + block.length - 1;
  for (const item of up ? block : block.toReversed()) {
    const from = order.indexOf(item);
    const others = order.filter((q) => q !== item);
    let to = limit;
    while (to !== from && queueProblem(config, castle, others.toSpliced(to, 0, item))) to += up ? 1 : -1;
    order = others.toSpliced(to, 0, item);
    limit = up ? to + 1 : to - 1;
  }
  const moved = order.some((q, i) => q !== queue[i]);
  return moved ? { ok: true, order: order.map((q) => q.id) } : { ok: false, error: problem };
}
