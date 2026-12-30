import type { PlannedBuild } from "../../app/types";
import type { BuildingType, Place, QueueItem } from "../../game/types";

/** Kolejne pozycje tego samego miejsca, pokazywane jako jeden wiersz. */
export interface QueueGroup {
  /** Stały klucz wiersza: nie zmienia się, gdy pierwsza pozycja ruszy albo dojdzie następna. */
  key: number;
  type: BuildingType;
  place: Place;
  items: QueueItem[];
}

/** `previous`: grupy z ostatniego rysowania, z których przechodzą klucze. */
export function groupQueue(queue: readonly QueueItem[], previous: readonly QueueGroup[] = []): QueueGroup[] {
  const groups: QueueGroup[] = [];
  for (const item of queue) {
    const last = groups.at(-1);
    if (last && last.place === item.place) last.items.push(item);
    else groups.push({ key: item.id, type: item.type, place: item.place, items: [item] });
  }
  const oldKeys = new Map(previous.flatMap((g) => g.items.map((item) => [item.id, g.key] as const)));
  const used = new Set<number>();
  for (const group of groups) {
    // Po rozcięciu grupy klucz zostaje przy pierwszej części, reszta bierze id swojej pozycji.
    const candidates = [...group.items.map((i) => oldKeys.get(i.id)), ...group.items.map((i) => i.id)];
    group.key = candidates.find((key) => key !== undefined && !used.has(key)) ?? group.key;
    used.add(group.key);
  }
  return groups;
}

export type Plan = ReadonlyMap<number, PlannedBuild>;

export const levelsOf = (items: readonly QueueItem[], plan: Plan): number[] =>
  items.flatMap((item) => plan.get(item.id)?.level ?? []);

/** Koniec ostatniej z podanych budów; null, gdy któraś wykracza poza prognozę. */
export function lastEnd(ids: readonly number[], plan: Plan): number | null {
  let end = 0;
  for (const id of ids) {
    const endsAt = plan.get(id)?.endsAt ?? null;
    if (endsAt === null) return null;
    end = Math.max(end, endsAt);
  }
  return end;
}
