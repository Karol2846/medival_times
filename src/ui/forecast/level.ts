import type { GameView } from "../../app/types";
import { queueProblem } from "../../game/actions";
import type { GameConfig } from "../../game/config";
import { findCastle } from "../../game/rules";
import type { Castle } from "../../game/types";
import { DAY } from "../../game/units";
import { formatDuration, formatNumber } from "../format";
import { sentence } from "../queue/labels";

/** calm: nie grozi; far: nadejdzie, ale nieprędko; near i urgent: bliżej niż `warnWithin` i `urgentWithin` z configu. */
export type HungerLevel = "calm" | "far" | "near" | "urgent" | "hungry";

export function hungerLevel(
  { warnWithin, urgentWithin }: GameConfig["forecast"],
  hungerAt: number | null,
  now: number,
  hungry: boolean,
): HungerLevel {
  if (hungry || (hungerAt !== null && hungerAt <= now)) return "hungry";
  if (hungerAt === null) return "calm";
  const left = hungerAt - now;
  if (left < urgentWithin) return "urgent";
  return left < warnWithin ? "near" : "far";
}

export interface ForecastText {
  level: HungerLevel;
  title: string;
  advice: string;
}

/** Czy jakaś farma może wyprzedzić coś innego niż farma. Nie może np. ta, która czeka na wyższy Zamek. */
function farmCanRise(castle: Castle, config: GameConfig): boolean {
  const { queue } = castle;
  // Farma na samym początku i tak nie wystarczy, bo prognoza już ją uwzględnia.
  if (queue[0]?.type === "farm") return false;
  return queue.some((farm, from) => {
    if (farm.type !== "farm") return false;
    const to = queue.slice(0, from).findLastIndex((q) => q.type !== "farm");
    return !queueProblem(config, castle, queue.toSpliced(from, 1).toSpliced(to, 0, farm));
  });
}

export function forecastText({ config, state, castleId, hungerAt }: GameView): ForecastText {
  const level = hungerLevel(config.forecast, hungerAt, state.time, state.hungry);
  const castle = findCastle(state, castleId);
  const adviceFor = (move: string) => (castle && farmCanRise(castle, config) ? move : "Postaw albo ulepsz farmę.");
  const left = formatDuration((hungerAt ?? state.time) - state.time);
  switch (level) {
    case "calm":
      return { level, title: `Głód nie grozi przez ${formatNumber(config.forecast.horizon / DAY)} dni.`, advice: "Nowe domy planuj razem z farmami." };
    case "far":
      return { level, title: sentence(`Głód za ${left}`), advice: "Zaplanuj farmę albo ulepsz obecną." };
    case "near":
      return {
        level,
        title: sentence(`Uwaga, głód za ${left}`),
        advice: adviceFor("Przesuń farmę wyżej w kolejce."),
      };
    case "urgent":
      return {
        level,
        title: sentence(`Pilne! Głód za ${left}`),
        advice: adviceFor("Daj farmę na początek kolejki."),
      };
    case "hungry": {
      const shrinking = state.castles.some((c) => c.populationChange?.trend === "shrinking");
      return {
        level,
        title: shrinking ? "Głód! Ubywa mieszkańców." : "Głód! Nowi mieszkańcy nie przybywają.",
        advice: adviceFor("Daj farmę na początek kolejki."),
      };
    }
  }
}
