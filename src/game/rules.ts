import type { Curve, GameConfig } from "./config";
import { mapAmounts, type Amounts, type BuildingType, type BuildTarget, type Castle, type GameState, type Place, type Resource } from "./types";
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

export const levelAt = (castle: Castle, place: Place): number =>
  castle.buildings.find((b) => b.place === place)?.level ?? 0;

export function parallelBuilds(config: GameConfig, castle: Castle): number {
  const level = levelAt(castle, "keep");
  return Math.max(1, ...config.parallelBuilds.filter((p) => p.keepLevel <= level).map((p) => p.builds));
}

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

/** Czy da się podnieść budynek o poziom, pomijając surowce i wolnych budowniczych. */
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
  const existing = castle.buildings.find((b) => b.place === place);
  if (existing && existing.type !== type) return "plotOccupied";
  const level = (existing?.level ?? 0) + 1;
  if (level > config.buildings[type].maxLevel) return "maxLevel";
  if (type !== "keep" && level > levelAt(castle, "keep")) return "keepTooLow";
  return null;
}

/** Podnosi budynek o poziom albo stawia nowy. Zmienia przekazany zamek. */
export function raiseBuilding(castle: Castle, { place, type }: BuildTarget): void {
  const existing = castle.buildings.find((b) => b.place === place);
  if (existing) existing.level += 1;
  else castle.buildings.push({ place, type, level: 1 });
}

export const findCastle = (state: GameState, castleId: number): Castle | undefined =>
  state.castles.find((c) => c.id === castleId);
