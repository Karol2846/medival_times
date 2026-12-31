import type { Curve, GameConfig } from "./config";
import {
  mapAmounts,
  RESOURCES,
  type Amounts,
  type Building,
  type BuildingType,
  type BuildTarget,
  type Castle,
  type Construction,
  type Demolition,
  type GameState,
  type Place,
  type QueueItem,
  type Resource,
} from "./types";
import { HOUR, toUnits } from "./units";

export const curveAt = (curve: Curve, level: number): number =>
  level <= 0 ? 0 : Math.round(curve.base * level ** curve.exponent);

/** Koszt wejścia na `level`, w jednostkach wewnętrznych. */
export function buildCost(config: GameConfig, type: BuildingType, level: number): Amounts {
  const curves: Partial<Record<Resource, Curve>> = config.buildings[type].cost;
  return mapAmounts((r) => {
    const curve = curves[r];
    return curve ? toUnits(curveAt(curve, level)) : 0;
  });
}

export const buildDuration = (config: GameConfig, type: BuildingType, level: number): number =>
  Math.max(1, curveAt(config.buildings[type].duration, level));

/** Zwrot za zburzenie budynku na `level`, w jednostkach wewnętrznych. */
export function demolitionRefund(config: GameConfig, type: BuildingType, level: number): Amounts {
  const total = mapAmounts(() => 0);
  for (let l = 1; l <= level; l++) {
    const cost = buildCost(config, type, l);
    for (const r of RESOURCES) total[r] += cost[r];
  }
  return mapAmounts((r) => Math.floor(total[r] * config.demolition.refundShare));
}

export const demolitionDuration = (config: GameConfig, type: BuildingType, level: number): number =>
  Math.max(1, Math.round(buildDuration(config, type, level) * config.demolition.durationShare));

/** Zwrot za przerwaną budowę, w jednostkach wewnętrznych. */
export const cancelRefund = (config: GameConfig, { paid }: Construction): Amounts =>
  mapAmounts((r) => Math.floor(paid[r] * config.cancelRefundShare));

export const buildingAt = (castle: Castle, place: Place): Building | undefined =>
  castle.buildings.find((b) => b.place === place);

export const constructionAt = (castle: Castle, place: Place): Construction | undefined =>
  castle.constructions.find((c) => c.place === place);

export const demolitionAt = (castle: Castle, place: Place): Demolition | undefined =>
  castle.demolitions.find((d) => d.place === place);

export const levelAt = (castle: Castle, place: Place): number => buildingAt(castle, place)?.level ?? 0;

export const typeAt = (castle: Castle, place: Place): BuildingType | null => buildingAt(castle, place)?.type ?? null;

export const parallelBuilds = (config: GameConfig, keepLevel: number): number =>
  Math.max(1, ...config.parallelBuilds.filter((p) => p.keepLevel <= keepLevel).map((p) => p.builds));

export const plotCount = (config: GameConfig, wallLevel: number): number =>
  Math.min(config.plots.max, config.plots.initial + config.plots.perWallLevel * Math.max(0, wallLevel - 1));

const sumCurve = (castle: Castle, type: BuildingType, curve: Curve): number =>
  castle.buildings.reduce((sum, b) => (b.type === type ? sum + curveAt(curve, b.level) : sum), 0);

const sumCastles = (state: GameState, value: (castle: Castle) => number): number =>
  state.castles.reduce((sum, castle) => sum + value(castle), 0);

export const populationLimit = (config: GameConfig, castle: Castle): number =>
  sumCurve(castle, "house", config.housing);

/** Pojemność na każdy surowiec, w jednostkach wewnętrznych. */
export const storageCapacity = (config: GameConfig, state: GameState): number =>
  toUnits(
    sumCastles(
      state,
      (c) => sumCurve(c, "keep", config.storage.keep) + sumCurve(c, "storehouse", config.storage.storehouse),
    ),
  );

export const totalPopulation = (state: GameState): number => sumCastles(state, (c) => c.population);

export const foodProduction = (config: GameConfig, state: GameState): number =>
  sumCastles(state, (c) => sumCurve(c, "farm", config.production.farm));

/** Zmiana na godzinę w sztukach, czyli zarazem jednostki na ms. Żywność po odjęciu jedzenia. */
export function netRates(config: GameConfig, state: GameState): Amounts {
  const people = totalPopulation(state);
  return {
    wood: sumCastles(state, (c) => sumCurve(c, "woodcutter", config.production.woodcutter)),
    stone: sumCastles(state, (c) => sumCurve(c, "quarry", config.production.quarry)),
    food: foodProduction(config, state) - people * config.population.foodPerHour,
    gold: people * config.population.goldPerHour,
  };
}

/** Zapas żywności, od którego ludzie przybywają mimo zbyt małej produkcji. */
export const foodReserve = (config: GameConfig, state: GameState): number =>
  totalPopulation(state) * config.population.foodPerHour * config.population.reserveHours * HOUR;

/** Liczba mieszkańców, do której zmierza zamek w obecnych warunkach. */
export function populationTarget(config: GameConfig, state: GameState, castle: Castle): number {
  const limit = populationLimit(config, castle);
  const feedable = Math.floor(foodProduction(config, state) / config.population.foodPerHour);
  const sustainable = Math.max(0, feedable - (totalPopulation(state) - castle.population));
  if (isHungry(config, state)) {
    const floor = Math.ceil(limit * config.population.minShare);
    return Math.min(castle.population, Math.max(floor, sustainable));
  }
  const goal = state.resources.food >= foodReserve(config, state) ? limit : Math.min(limit, sustainable);
  return Math.max(castle.population, goal);
}

export const isHungry = (config: GameConfig, state: GameState): boolean =>
  state.resources.food <= 0 && netRates(config, state).food < 0;

export type BuildProblem = "wrongPlace" | "plotLocked" | "plotOccupied" | "maxLevel" | "keepTooLow";

/** Czy da się podnieść budynek o poziom, pomijając surowce i zajęte równoległe budowy. */
export function buildProblem(
  config: GameConfig,
  castle: Castle,
  { place, type }: BuildTarget,
): BuildProblem | null {
  if (typeof place === "number") {
    if (type === "keep" || type === "walls" || !Number.isInteger(place) || place < 0) return "wrongPlace";
    if (place >= plotCount(config, levelAt(castle, "walls"))) return "plotLocked";
  } else if (place !== type) {
    return "wrongPlace";
  }
  const existing = buildingAt(castle, place);
  if (existing && existing.type !== type) return "plotOccupied";
  const level = (existing?.level ?? 0) + 1;
  if (level > config.buildings[type].maxLevel) return "maxLevel";
  if (type !== "keep" && level > levelAt(castle, "keep")) return "keepTooLow";
  return null;
}

export type StartBlock =
  | { kind: "parallelBuilds" }
  /** Ten budynek jest właśnie ulepszany. */
  | { kind: "samePlace" }
  /** Na tej parceli trwa jeszcze burzenie. */
  | { kind: "demolition" }
  /** Trwająca budowa musi najpierw spełnić warunek, np. wyższy Zamek. */
  | { kind: "requirement"; problem: BuildProblem };

/** Co poza surowcami nie pozwala pozycji kolejki ruszyć w tej chwili. */
export function startBlock(config: GameConfig, castle: Castle, item: BuildTarget): StartBlock | null {
  if (castle.constructions.length >= parallelBuilds(config, levelAt(castle, "keep"))) return { kind: "parallelBuilds" };
  if (constructionAt(castle, item.place)) return { kind: "samePlace" };
  if (demolitionAt(castle, item.place)) return { kind: "demolition" };
  const problem = buildProblem(config, castle, item);
  return problem ? { kind: "requirement", problem } : null;
}

/** Podnosi budynek o poziom albo stawia nowy. Zmienia przekazany zamek. */
export function raiseBuilding(castle: Castle, { place, type }: BuildTarget): void {
  const existing = buildingAt(castle, place);
  if (existing) existing.level += 1;
  else castle.buildings.push({ place, type, level: 1 });
}

/** Usuwa budynek z miejsca. Zmienia przekazany zamek. */
export function removeBuilding(castle: Castle, place: Place): void {
  castle.buildings = castle.buildings.filter((b) => b.place !== place);
}

/** Zamek po trwających burzeniach i budowach oraz podanych pozycjach kolejki. */
export function plannedCastle(castle: Castle, queue: readonly QueueItem[] = castle.queue): Castle {
  const plan = structuredClone(castle);
  for (const { place } of castle.demolitions) removeBuilding(plan, place);
  for (const item of [...castle.constructions, ...queue]) raiseBuilding(plan, item);
  return plan;
}

/** Ostatniego takiego budynku nie wolno zburzyć: bez drewna i kamienia nie da się nic zbudować. */
const ESSENTIAL: readonly BuildingType[] = ["woodcutter", "quarry"];

/** Czy poza budynkiem w tym miejscu nie ma innego tego rodzaju. Burzony się nie liczy, choć jeszcze stoi. */
export function isLastOfType(castle: Castle, place: Place): boolean {
  const type = typeAt(castle, place);
  return type !== null && !castle.buildings.some((b) => b.type === type && b.place !== place && !demolitionAt(castle, b.place));
}

export type DemolishProblem = "nothingToDemolish" | "permanent" | "alreadyDemolishing" | "beingUpgraded" | "lastOfType";

/** Dlaczego nie wolno zburzyć budynku w tym miejscu; null, gdy wolno. */
export function demolishProblem(castle: Castle, place: Place): DemolishProblem | null {
  const building = buildingAt(castle, place);
  if (!building) return "nothingToDemolish";
  if (typeof place !== "number") return "permanent";
  if (demolitionAt(castle, place)) return "alreadyDemolishing";
  if (constructionAt(castle, place)) return "beingUpgraded";
  return ESSENTIAL.includes(building.type) && isLastOfType(castle, place) ? "lastOfType" : null;
}

export const findCastle = (state: GameState, castleId: number): Castle | undefined =>
  state.castles.find((c) => c.id === castleId);
