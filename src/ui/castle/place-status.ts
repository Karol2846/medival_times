import type { GameConfig } from "../../game/config";
import { buildingAt, constructionAt, demolitionAt, levelAt, plotCount } from "../../game/rules";
import type { BuildingType, Castle, Construction, Demolition, Place } from "../../game/types";
import { DAY, HOUR, MINUTE } from "../../game/units";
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
  const construction = constructionAt(castle, place) ?? null;
  const queue = castle.queue.filter((q) => q.place === place);
  const building = buildingAt(castle, place);
  return {
    place,
    type: (building ?? construction ?? queue[0])?.type ?? null,
    level: building?.level ?? 0,
    locked: typeof place === "number" && !building && place >= plotCount(config, levelAt(castle, "walls")),
    construction,
    demolition: demolitionAt(castle, place) ?? null,
    queued: queue.length,
    queuedType: queue[0]?.type ?? null,
  };
}

/** Na plakietkę mieści się tylko jedna jednostka. Zaokrągla w górę, żeby nie obiecywać za wcześnie: 1 godz. 59 min to „2 godz.”. */
export function shortDuration(ms: number): string {
  let rounded = Math.ceil(ms / 1000) * 1000;
  // Po kolei, bo zaokrąglenie może przejść do większej jednostki: 59 min 30 s to „1 godz.”, nie „60 min”.
  for (const unit of [MINUTE, HOUR, DAY]) {
    if (rounded >= unit) rounded = Math.ceil(rounded / unit) * unit;
  }
  return formatDuration(rounded);
}

/** Poniżej godziny pełne minuty w górę, żeby opis dla czytnika ekranu nie zmieniał się co sekundę. Sekundy tylko w ostatniej minucie. */
const spokenDuration = (ms: number): string => (ms < HOUR ? shortDuration(ms) : formatDuration(ms));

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
    parts.push(`trwa budowa ${what}, zostało ${spokenDuration(construction.endsAt - time)}`);
  }
  if (demolition) parts.push(`trwa burzenie, zostało ${spokenDuration(demolition.endsAt - time)}`);
  if (queued > 0) {
    const isNew = demolition !== null || (level === 0 && !construction);
    const name = isNew && queuedType ? `${BUILDING_NAMES[queuedType]}, ` : "";
    parts.push(`w kolejce: ${name}${queued} ${plural(queued, "poziom", "poziomy", "poziomów")}`);
  }
  return parts.join(", ");
}
