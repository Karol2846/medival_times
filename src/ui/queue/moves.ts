import { cancel } from "../../game/actions";
import type { GameConfig } from "../../game/config";
import type { Construction, GameState, QueueItem } from "../../game/types";
import { findCastle } from "../../game/rules";
import type { QueueGroup } from "./groups";

export type Direction = "up" | "down" | "top";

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

export interface Removal {
  /** Co wypadnie razem z podanymi pozycjami. */
  dropped: QueueItem[];
  /** Budowy, które ruszą od razu na zwolnionym miejscu, np. znowu ten sam poziom. */
  started: Construction[];
}

/** Zapowiada skutki `cancel`. */
export function planRemoval(
  state: GameState,
  castleId: number,
  ids: readonly number[],
  config: GameConfig,
): Removal {
  const result = cancel(state, castleId, ids, config);
  if (!result.ok) return { dropped: [], started: [] };
  const constructionsOf = (s: GameState) => findCastle(s, castleId)?.constructions ?? [];
  const running = new Set(constructionsOf(state).map((c) => c.id));
  return { dropped: result.dropped, started: constructionsOf(result.state).filter((c) => !running.has(c.id)) };
}
