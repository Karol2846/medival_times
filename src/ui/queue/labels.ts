import { RESOURCES, type Amounts, type BuildingType, type Place } from "../../game/types";
import { formatNumber, formatUnits, plural } from "../format";
import { BUILDING_NAMES, RESOURCE_NAMES } from "../texts";

/** Numer parceli dla gracza liczy się od 1. Zamek i mury parceli nie mają. */
export const plotLabel = (place: Place): string => (typeof place === "number" ? `parcela ${place + 1}` : "");

/** „Farma (parcela 3)”, „Zamek”. */
export function buildingLabel(type: BuildingType, place: Place): string {
  const plot = plotLabel(place);
  return plot ? `${BUILDING_NAMES[type]} (${plot})` : BUILDING_NAMES[type];
}

/** „poziom 4”, „poziomy 3-7”, „poziomy 2, 5-6”. */
export function levelsLabel(levels: readonly number[]): string {
  const sorted = [...new Set(levels)].sort((a, b) => a - b);
  const ranges: [number, number][] = [];
  for (const level of sorted) {
    const last = ranges.at(-1);
    if (last && last[1] === level - 1) last[1] = level;
    else ranges.push([level, level]);
  }
  const text = ranges.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ");
  return `${sorted.length === 1 ? "poziom" : "poziomy"} ${text}`;
}

export interface BuiltLevel {
  type: BuildingType;
  place: Place;
  level: number;
  castleId?: number;
}

export interface LevelsOfBuilding {
  type: BuildingType;
  place: Place;
  levels: number[];
}

const placeOrder = (place: Place): number => (place === "keep" ? -2 : place === "walls" ? -1 : place);

/** Zbiera poziomy tego samego budynku, także rozrzucone; po burzeniu na parceli może stać już inny. Zamek i mury pierwsze, potem parcele po kolei. */
export function groupByBuilding(builds: readonly BuiltLevel[]): LevelsOfBuilding[] {
  const groups = new Map<string, LevelsOfBuilding & { castleId: number }>();
  for (const { type, place, level, castleId = 0 } of builds) {
    const key = `${castleId}:${place}:${type}`;
    const group = groups.get(key);
    if (group) group.levels.push(level);
    else groups.set(key, { type, place, levels: [level], castleId });
  }
  return [...groups.values()]
    .sort((a, b) => a.castleId - b.castleId || placeOrder(a.place) - placeOrder(b.place))
    .map(({ type, place, levels }) => ({ type, place, levels }));
}

/** „3 pozycje”. */
export const entries = (n: number): string => `${formatNumber(n)} ${plural(n, "pozycja", "pozycje", "pozycji")}`;

/** Dopisek do pytania, ze spacją na początku. */
export const droppedText = (n: number): string =>
  n === 0 ? "" : ` Z kolejki ${plural(n, "wypadnie", "wypadną", "wypadnie")} też ${entries(n)}.`;

const MAX_LISTED = 3;

/** „Farma (parcela 3), poziomy 5-6; Magazyn (parcela 7), poziom 5 i jeszcze 2 budynki”. */
export function listBuilds(builds: readonly BuiltLevel[]): string {
  const groups = groupByBuilding(builds);
  const listed = groups
    .slice(0, MAX_LISTED)
    .map((g) => `${buildingLabel(g.type, g.place)}, ${levelsLabel(g.levels)}`)
    .join("; ");
  const rest = groups.length - MAX_LISTED;
  return rest > 0 ? `${listed} i jeszcze ${rest} ${plural(rest, "budynek", "budynki", "budynków")}` : listed;
}

/** „drewno 1200, kamień 300”. */
export const listAmounts = (amounts: Amounts): string =>
  RESOURCES.filter((r) => amounts[r] > 0)
    .map((r) => `${RESOURCE_NAMES[r].toLowerCase()} ${formatUnits(amounts[r])}`)
    .join(", ");

/** Kończy zdanie kropką, chyba że zamyka je skrót: „za 3 godz.”. */
export const sentence = (text: string): string => (text.endsWith(".") ? text : `${text}.`);
