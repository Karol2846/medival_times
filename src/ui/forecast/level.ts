import type { GameView } from "../../app/types";
import { FORECAST_HORIZON } from "../../game/forecast";
import { findCastle } from "../../game/rules";
import { DAY } from "../../game/units";
import { formatDuration } from "../format";
import { sentence } from "../queue/labels";

/** calm: nie grozi; far: nadejdzie, ale po ponad tygodniu; near: przed końcem tygodnia; urgent: w ciągu doby. */
export type HungerLevel = "calm" | "far" | "near" | "urgent" | "hungry";

/** Gracz zagląda zwykle raz w tygodniu, więc głód bliższy niż tydzień może go zastać pod nieobecność. */
const VISIT_INTERVAL = 7 * DAY;

export function hungerLevel(hungerAt: number | null, now: number, hungry: boolean): HungerLevel {
  if (hungry || (hungerAt !== null && hungerAt <= now)) return "hungry";
  if (hungerAt === null) return "calm";
  const left = hungerAt - now;
  if (left < DAY) return "urgent";
  return left < VISIT_INTERVAL ? "near" : "far";
}

export interface ForecastText {
  level: HungerLevel;
  title: string;
  advice: string;
}

export function forecastText({ state, castleId, hungerAt }: GameView): ForecastText {
  const level = hungerLevel(hungerAt, state.time, state.hungry);
  const castle = findCastle(state, castleId);
  const farmQueued = castle?.queue.some((q) => q.type === "farm") ?? false;
  const left = formatDuration((hungerAt ?? state.time) - state.time);
  switch (level) {
    case "calm":
      return { level, title: `Głód nie grozi przez ${FORECAST_HORIZON / DAY} dni.`, advice: "Nowe domy planuj razem z farmami." };
    case "far":
      return { level, title: sentence(`Głód za ${left}`), advice: "Zaplanuj farmę albo ulepsz obecną." };
    case "near":
      return {
        level,
        title: sentence(`Uwaga, głód za ${left}`),
        advice: farmQueued ? "Przesuń farmę wyżej w kolejce." : "Postaw albo ulepsz farmę.",
      };
    case "urgent":
      return {
        level,
        title: sentence(`Pilne! Głód za ${left}`),
        advice: farmQueued ? "Daj farmę na początek kolejki." : "Postaw albo ulepsz farmę.",
      };
    case "hungry": {
      const shrinking = state.castles.some((c) => c.populationChange?.trend === "shrinking");
      return {
        level,
        title: shrinking ? "Głód! Ubywa mieszkańców." : "Głód! Nowi mieszkańcy nie przybywają.",
        advice: farmQueued ? "Daj farmę na początek kolejki." : "Postaw albo ulepsz farmę.",
      };
    }
  }
}
