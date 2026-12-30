import { defaultConfig, type GameConfig } from "./config";
import { advance } from "./engine";
import type { GameEvent, GameState } from "./types";
import { DAY } from "./units";

/** Różnice do doby traktujemy jako rozjazd zegarów między urządzeniami. */
const CLOCK_DRIFT = DAY;

/** Stan gry razem ze wskazaniem zegara urządzenia (ms od 1970), przy którym go policzono. */
export interface Session {
  wallTime: number;
  state: GameState;
}

/**
 * Dolicza czas, który minął na zegarze urządzenia. Gdy zegar się cofnął, nic nie ubywa:
 * - trochę: gra czeka, aż nadrobi, więc przełączanie urządzeń nie dolicza czasu dwa razy,
 * - o ponad dobę: zegar był źle ustawiony, więc gra liczy dalej od nowego wskazania.
 */
export function catchUp(
  session: Session,
  now: number,
  config: GameConfig = defaultConfig,
): { session: Session; events: GameEvent[] } {
  const device = Math.floor(now);
  const elapsed = Math.max(0, device - session.wallTime);
  const wallTime = session.wallTime - device > CLOCK_DRIFT ? device : Math.max(device, session.wallTime);
  const { state, events } = advance(session.state, session.state.time + elapsed, config);
  return { session: { wallTime, state }, events };
}
