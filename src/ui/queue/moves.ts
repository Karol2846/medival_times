import { cancel, queueProblem, type ActionError } from "../../game/actions";
import type { GameConfig } from "../../game/config";
import type { Castle, Construction, GameState, QueueItem } from "../../game/types";
import { findCastle } from "../../game/rules";
import type { QueueGroup } from "./groups";

export type Direction = "up" | "down" | "top";

export type MovePlan = { ok: true; order: number[] } | { ok: false; error: ActionError };

/**
 * Które pozycje rusza przycisk. Poziomy jednego budynku muszą iść po kolei, więc pojedynczy poziom
 * jedzie w górę razem z wcześniejszymi z grupy, a w dół i do usunięcia razem z późniejszymi.
 * Bez `itemId` chodzi o całą grupę.
 */
export function affectedItems(group: QueueGroup, action: Direction | "remove", itemId?: number): number[] {
  const ids = group.items.map((i) => i.id);
  const index = itemId === undefined ? -1 : ids.indexOf(itemId);
  if (index < 0) return ids;
  return action === "up" || action === "top" ? ids.slice(0, index + 1) : ids.slice(index);
}

/** Przed którą pozycją ma stanąć blok; null to koniec kolejki, undefined: nie ma dokąd iść. */
export function moveTarget(groups: readonly QueueGroup[], index: number, direction: Direction): number | null | undefined {
  if (direction === "down") {
    if (index >= groups.length - 1) return undefined;
    return groups[index + 2]?.items[0]?.id ?? null;
  }
  if (index <= 0) return undefined;
  return groups[direction === "top" ? 0 : index - 1]?.items[0]?.id;
}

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

export interface Removal {
  order: number[];
  /** Co wypadnie razem z podanymi pozycjami. */
  dropped: QueueItem[];
  /** Budowy, które ruszą od razu na zwolnionym miejscu, np. znowu ten sam poziom. */
  started: Construction[];
}

/** Od końca, żeby usuwanie czoła kolejki było ostatnie. */
export function planRemoval(
  state: GameState,
  castleId: number,
  ids: readonly number[],
  config: GameConfig,
): Removal {
  const order: number[] = [];
  const dropped: QueueItem[] = [];
  let current = state;
  for (const id of [...ids].reverse()) {
    const result = cancel(current, castleId, id, config);
    if (!result.ok) continue;
    order.push(id);
    dropped.push(...result.dropped);
    current = result.state;
  }
  const constructionsOf = (s: GameState) => findCastle(s, castleId)?.constructions ?? [];
  const running = new Set(constructionsOf(state).map((c) => c.id));
  return {
    order,
    dropped: dropped.filter((d) => !ids.includes(d.id)),
    started: constructionsOf(current).filter((c) => !running.has(c.id)),
  };
}
