import type { GameConfig } from "../../game/config";
import { buildCost, levelAt, startBlock, type StartBlock } from "../../game/rules";
import { RESOURCES, type Castle, type GameState, type Resource } from "../../game/types";
import { toUnits } from "../../game/units";

export type StallReason =
  | StartBlock
  /** Braki w sztukach, zaokrąglone w górę. */
  | { kind: "resources"; missing: { resource: Resource; items: number }[] };

/** Dlaczego pierwsza pozycja kolejki jeszcze nie ruszyła. */
export function stallReason(config: GameConfig, state: GameState, castle: Castle): StallReason | null {
  const item = castle.queue[0];
  if (!item) return null;
  const block = startBlock(config, castle, item);
  if (block) return block;
  const cost = buildCost(config, item.type, levelAt(castle, item.place) + 1);
  const missing = RESOURCES.filter((r) => state.resources[r] < cost[r]).map((resource) => ({
    resource,
    items: Math.ceil((cost[resource] - state.resources[resource]) / toUnits(1)),
  }));
  return missing.length > 0 ? { kind: "resources", missing } : null;
}
