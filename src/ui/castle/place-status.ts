import type { GameConfig } from "../../game/config";
import { levelAt, plotCount } from "../../game/rules";
import type { BuildingType, Castle, Construction, Demolition, Place } from "../../game/types";
import { formatDuration, plural } from "../format";
import { BUILDING_NAMES } from "../texts";

export interface PlaceStatus {
  place: Place;
  /** Co stoi, powstaje albo czeka w kolejce. */
  type: BuildingType | null;
  level: number;
  locked: boolean;
  construction: Construction | null;
  demolition: Demolition | null;
  /** Ile poziomów czeka w kolejce i jakiego budynku: na burzonej parceli stoi jeszcze inny. */
  queued: number;
  queuedType: BuildingType | null;
}

export function placeStatus(config: GameConfig, castle: Castle, place: Place): PlaceStatus {
  const construction = castle.constructions.find((c) => c.place === place) ?? null;
  const queue = castle.queue.filter((q) => q.place === place);
  const building = castle.buildings.find((b) => b.place === place);
  return {
    place,
    type: (building ?? construction ?? queue[0])?.type ?? null,
    level: building?.level ?? 0,
    locked: typeof place === "number" && !building && place >= plotCount(config, levelAt(castle, "walls")),
    construction,
    demolition: castle.demolitions.find((d) => d.place === place) ?? null,
    queued: queue.length,
    queuedType: queue[0]?.type ?? null,
  };
}

export const buildProgress = ({ startedAt, endsAt }: Construction | Demolition, time: number): number =>
  Math.min(1, Math.max(0, (time - startedAt) / (endsAt - startedAt)));

/** Na plakietkę mieści się tylko największa jednostka, np. „3 godz.”. */
export const shortDuration = (ms: number): string => formatDuration(ms).split(" ").slice(0, 2).join(" ");

/** Opis miejsca dla czytnika ekranu. */
export function placeLabel(status: PlaceStatus, time: number): string {
  const { place, type, level, locked, construction, demolition, queued, queuedType } = status;
  const parts: string[] = [];
  if (level > 0 && type) parts.push(BUILDING_NAMES[type], `poziom ${level}`);
  if (typeof place === "number") {
    parts.push(level > 0 ? `parcela ${place + 1}` : `${locked ? "Zamknięta" : "Pusta"} parcela ${place + 1}`);
  }
  if (construction) {
    const what = level > 0 ? `poziomu ${construction.level}` : `budynku ${BUILDING_NAMES[construction.type]}`;
    parts.push(`trwa budowa ${what}, zostało ${shortDuration(construction.endsAt - time)}`);
  }
  if (demolition) parts.push(`trwa burzenie, zostało ${shortDuration(demolition.endsAt - time)}`);
  if (queued > 0) {
    const isNew = demolition !== null || (level === 0 && !construction);
    const name = isNew && queuedType ? `${BUILDING_NAMES[queuedType]}, ` : "";
    parts.push(`w kolejce: ${name}${queued} ${plural(queued, "poziom", "poziomy", "poziomów")}`);
  }
  return parts.join(", ");
}
