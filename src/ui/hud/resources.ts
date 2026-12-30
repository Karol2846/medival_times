import type { GameConfig } from "../../game/config";
import { netRates, storageCapacity } from "../../game/rules";
import { RESOURCES, type GameState, type Resource } from "../../game/types";
import { toItems } from "../../game/units";

export interface ResourceStatus {
  resource: Resource;
  /** Sztuki. */
  amount: number;
  /** Sztuki na godzinę. */
  rate: number;
  /** Zapełnienie od 0 do 1. Zwrot za przerwaną budowę może przekroczyć pojemność, pasek nie. */
  fill: number;
  /** Produkcja przepada, bo nie ma miejsca. */
  full: boolean;
}

export function resourceStatuses(config: GameConfig, state: GameState): ResourceStatus[] {
  const rates = netRates(config, state);
  const capacity = storageCapacity(config, state);
  return RESOURCES.map((resource) => {
    const have = state.resources[resource];
    return {
      resource,
      amount: toItems(have),
      rate: rates[resource],
      fill: capacity > 0 ? Math.min(1, have / capacity) : 1,
      full: have >= capacity && rates[resource] >= 0,
    };
  });
}
