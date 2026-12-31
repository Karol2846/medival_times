import type { GameConfig } from "../game/config";
import { advance } from "../game/engine";
import { findCastle, levelAt, plannedCastle } from "../game/rules";
import type { GameState, Place } from "../game/types";
import { DAY } from "../game/units";
import type { PlannedBuild } from "./types";

/** Dalej nie zaglądamy: kolejka na kilka tygodni ma się zmieścić, a koszt liczenia ma zostać mały. */
const PLAN_HORIZON = 60 * DAY;
const FIRST_STEP = DAY;

/** Przewidywany przebieg trwających budów i kolejki zamku, jeśli gracz nic nie zmieni. Klucz: id pozycji. */
export function planBuilds(state: GameState, castleId: number, config: GameConfig): Map<number, PlannedBuild> {
  const plan = new Map<number, PlannedBuild>();
  const castle = findCastle(state, castleId);
  if (!castle) return plan;

  // Zdarzenia nie mają id, ale każdy poziom na danym miejscu powstaje tylko raz (burzenie zaczyna tylko gracz).
  const byBuild = new Map<string, PlannedBuild>();
  const key = (place: Place, level: number) => `${place}:${level}`;
  const levels = new Map<Place, number>();
  const add = (id: number, place: Place, build: PlannedBuild) => {
    levels.set(place, build.level);
    byBuild.set(key(place, build.level), build);
    plan.set(id, build);
  };
  for (const c of castle.constructions) {
    add(c.id, c.place, { level: c.level, startsAt: c.startedAt, endsAt: c.endsAt });
  }
  // Na burzonej parceli kolejka zaczyna od nowa, od poziomu 1.
  const cleared = plannedCastle(castle, []);
  for (const { id, place } of castle.queue) {
    const level = (levels.get(place) ?? levelAt(cleared, place)) + 1;
    add(id, place, { level, startsAt: null, endsAt: null });
  }

  // Coraz dłuższe kroki, żeby krótka kolejka nie kosztowała tyle, co cały horyzont.
  const end = state.time + PLAN_HORIZON;
  let current = state;
  let step = FIRST_STEP;
  let open = castle.queue.length;
  while (open > 0 && current.time < end) {
    const { state: next, events } = advance(current, Math.min(end, current.time + step), config);
    for (const event of events) {
      if ((event.kind !== "buildStarted" && event.kind !== "buildFinished") || event.castleId !== castleId) continue;
      const build = byBuild.get(key(event.place, event.level));
      if (!build) continue;
      if (event.kind === "buildStarted") {
        build.startsAt = event.time;
      } else if (build.endsAt === null) {
        build.endsAt = event.time;
        open -= 1;
      }
    }
    current = next;
    step *= 2;
  }
  return plan;
}
