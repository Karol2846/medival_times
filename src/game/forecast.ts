import { defaultConfig, type GameConfig } from "./config";
import { advance } from "./engine";
import type { GameState } from "./types";
import { DAY } from "./units";

/**
 * Za ile ms zacznie się głód, jeśli gracz nic nie zmieni; 0, gdy już trwa, null, gdy nie grozi.
 * Rozgrywa przyszłość silnikiem, więc uwzględnia kolejkę, nowe domy i farmy.
 */
export function timeToHunger(
  state: GameState,
  horizon: number = 14 * DAY,
  config: GameConfig = defaultConfig,
): number | null {
  if (state.hungry) return 0;
  const { events } = advance(state, state.time + horizon, config);
  const hunger = events.find((e) => e.kind === "hungerStarted");
  return hunger ? hunger.time - state.time : null;
}
