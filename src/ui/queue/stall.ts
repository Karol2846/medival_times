import type { GameConfig } from "../../game/config";
import { buildCost, buildProblem, levelAt, parallelBuilds, type BuildProblem } from "../../game/rules";
import { RESOURCES, type Castle, type GameState, type Resource } from "../../game/types";
import { toUnits } from "../../game/units";

export type StallReason =
  | { kind: "parallelBuilds" }
  /** Pierwsza pozycja to budynek, który jest właśnie ulepszany. */
  | { kind: "samePlace" }
  /** Pierwsza pozycja ma stanąć na parceli, na której trwa jeszcze burzenie. */
  | { kind: "demolition" }
  /** Pierwsza pozycja czeka, aż trwająca budowa spełni jej warunek, np. wyższy Zamek. */
  | { kind: "requirement"; problem: BuildProblem }
  /** Braki w sztukach, zaokrąglone w górę. */
  | { kind: "resources"; missing: { resource: Resource; items: number }[] };

/** Dlaczego pierwsza pozycja kolejki jeszcze nie ruszyła. Kolejność sprawdzania jak w silniku. */
export function stallReason(config: GameConfig, state: GameState, castle: Castle): StallReason | null {
  const item = castle.queue[0];
  if (!item) return null;
  if (castle.constructions.length >= parallelBuilds(config, castle)) return { kind: "parallelBuilds" };
  if (castle.constructions.some((c) => c.place === item.place)) return { kind: "samePlace" };
  if (castle.demolitions.some((d) => d.place === item.place)) return { kind: "demolition" };
  const problem = buildProblem(config, castle, item);
  if (problem) return { kind: "requirement", problem };
  const cost = buildCost(config, item.type, levelAt(castle, item.place) + 1);
  const missing = RESOURCES.filter((r) => state.resources[r] < cost[r]).map((resource) => ({
    resource,
    items: Math.ceil((cost[resource] - state.resources[resource]) / toUnits(1)),
  }));
  return missing.length > 0 ? { kind: "resources", missing } : null;
}
