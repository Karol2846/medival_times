import { describe, expect, it } from "vitest";
import { defaultConfig as config, type Curve } from "./config";
import { advance, createGame } from "./engine";
import {
  buildCost,
  buildDuration,
  curveAt,
  demolitionRefund,
  foodProduction,
  foodReserve,
  netRates,
  plotCount,
  populationLimit,
  storageCapacity,
} from "./rules";
import { BUILDING_TYPES, RESOURCES, type Building, type BuildingType, type GameState } from "./types";
import { DAY, HOUR, MINUTE, toUnits } from "./units";

const WEEK = 7 * DAY;
const KEEP_LEVELS = levels(config.buildings.keep.maxLevel);
const ORDINARY = BUILDING_TYPES.filter((type) => type !== "keep");

function levels(max: number): number[] {
  return Array.from({ length: max }, (_, i) => i + 1);
}

function settlement(buildings: Building[]): GameState {
  const state = createGame(config);
  const castle = state.castles[0]!;
  castle.buildings = buildings;
  castle.population = populationLimit(config, castle);
  return state;
}

/**
 * Rozsądny zamek z rozbudową dociągniętą do poziomu Zamku: co piąta parcela to magazyn, a reszta
 * dzieli się na drewno, kamień, farmy i domy. Domów i farm jest tyle, że zamek się wyżywi.
 */
function typicalCity(keepLevel: number): GameState {
  const wallLevel = Math.min(keepLevel, config.buildings.walls.maxLevel);
  const plots = plotCount(config, wallLevel);
  const storehouses = Math.round(plots / 5);
  const rest = plots - storehouses;
  const woodcutters = Math.round(rest * 0.3);
  const quarries = Math.round(rest * 0.3);
  const farms = Math.ceil((rest - woodcutters - quarries) / 3);
  const counts: Partial<Record<BuildingType, number>> = {
    storehouse: storehouses,
    woodcutter: woodcutters,
    quarry: quarries,
    farm: farms,
    house: rest - woodcutters - quarries - farms,
  };
  const types = BUILDING_TYPES.flatMap((type) => Array<BuildingType>(counts[type] ?? 0).fill(type));
  return settlement([
    { place: "keep", type: "keep", level: keepLevel },
    { place: "walls", type: "walls", level: wallLevel },
    ...types.map((type, place) => ({ place, type, level: keepLevel })),
  ]);
}

describe("pojemność magazynów", () => {
  it.each(KEEP_LEVELS)("Zamek %i bez magazynów pomieści koszt każdej dostępnej budowy", (keepLevel) => {
    const capacity = storageCapacity(config, settlement([{ place: "keep", type: "keep", level: keepLevel }]));
    for (const type of BUILDING_TYPES) {
      const reachable = type === "keep" ? keepLevel + 1 : keepLevel;
      for (const level of levels(Math.min(reachable, config.buildings[type].maxLevel))) {
        const cost = buildCost(config, type, level);
        for (const r of RESOURCES) expect(cost[r], `${type} ${level}: ${r}`).toBeLessThanOrEqual(capacity);
      }
    }
  });

  it.each(KEEP_LEVELS)("sam Zamek na poziomie %i mieści tydzień produkcji jednego budynku danego typu", (keepLevel) => {
    for (const type of ORDINARY) {
      const level = Math.min(keepLevel, config.buildings[type].maxLevel);
      const state = settlement([
        { place: "keep", type: "keep", level: keepLevel },
        { place: type === "walls" ? "walls" : 0, type, level },
      ]);
      const { wood, stone, gold } = netRates(config, state);
      const produced = { wood, stone, gold, food: foodProduction(config, state) };
      const capacity = storageCapacity(config, settlement([{ place: "keep", type: "keep", level: keepLevel }]));
      for (const r of RESOURCES) expect(produced[r] * WEEK, `${type}: ${r}`).toBeLessThanOrEqual(capacity);
    }
  });

  it.each(KEEP_LEVELS)("typowy zamek z Zamkiem %i mieści tydzień produkcji", (keepLevel) => {
    const state = typicalCity(keepLevel);
    const capacity = storageCapacity(config, state);
    const { wood, stone, gold } = netRates(config, state);
    // Żywność brutto, bez odejmowania jedzenia, czyli z zapasem.
    const produced = { wood, stone, gold, food: foodProduction(config, state) };
    for (const r of RESOURCES) expect(produced[r] * WEEK, r).toBeLessThanOrEqual(capacity);
  });

  it.each(KEEP_LEVELS)("typowy zamek z Zamkiem %i mieści zapas jedzenia, od którego rośnie ludność", (keepLevel) => {
    const state = typicalCity(keepLevel);
    expect(foodReserve(config, state)).toBeLessThan(storageCapacity(config, state));
  });

  it("zamek startowy bez magazynu mieści zapasy początkowe i tydzień produkcji", () => {
    const { events } = advance(createGame(config), WEEK, config);
    expect(events.filter((e) => e.kind === "storageFull")).toEqual([]);
  });
});

describe("wyżywienie", () => {
  it("zamek startowy sam się wyżywi, także przy pełnych domach", () => {
    const { state, events } = advance(createGame(config), 4 * WEEK, config);
    expect(state.castles[0]!.population).toBe(populationLimit(config, state.castles[0]!));
    expect(netRates(config, state).food).toBeGreaterThanOrEqual(0);
    expect(events.filter((e) => e.kind === "hungerStarted")).toEqual([]);
  });

  it.each(KEEP_LEVELS)("typowy zamek z Zamkiem %i wyżywi pełne domy", (keepLevel) => {
    expect(netRates(config, typicalCity(keepLevel)).food).toBeGreaterThanOrEqual(0);
  });
});

describe("poprawność liczb", () => {
  const { production, storage, housing, population } = config;
  const curves: [string, Curve][] = [
    ...Object.entries(production),
    ...Object.entries(storage).map(([name, curve]): [string, Curve] => [`pojemność ${name}`, curve]),
    ["mieszkańcy domu", housing],
    ...BUILDING_TYPES.flatMap((type) => [
      [`czas ${type}`, config.buildings[type].duration] as [string, Curve],
      ...Object.entries(config.buildings[type].cost).map(([r, c]): [string, Curve] => [`koszt ${type} ${r}`, c]),
    ]),
  ];

  it.each(curves)("krzywa „%s” jest całkowita, bezpieczna i nie maleje", (_, curve) => {
    let previous = 0;
    for (const level of KEEP_LEVELS) {
      const value = curveAt(curve, level);
      expect(Number.isSafeInteger(toUnits(value))).toBe(true);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("największy zamek nie wychodzi poza bezpieczne liczby", () => {
    const state = typicalCity(config.buildings.keep.maxLevel);
    const { buildings } = state.castles[0]!;
    for (const b of buildings) if (typeof b.place === "number") b.type = "storehouse";
    expect(Number.isSafeInteger(storageCapacity(config, state))).toBe(true);
  });

  it("jedzenie i podatek na osobę są całkowite i dodatnie", () => {
    for (const value of [population.foodPerHour, population.goldPerHour]) {
      expect(Number.isSafeInteger(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });

  it("odstępy i udziały zmian ludności są poprawne", () => {
    for (const { interval, share } of Object.values(population.change)) {
      expect(Number.isSafeInteger(interval)).toBe(true);
      expect(interval).toBeGreaterThan(0);
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThanOrEqual(1);
    }
    expect(population.minShare).toBeGreaterThan(0);
    expect(population.minShare).toBeLessThan(1);
    expect(Number.isSafeInteger(population.reserveHours)).toBe(true);
  });

  it("burzenie oddaje mniej, niż kosztowała budowa, i trwa krócej", () => {
    for (const share of Object.values(config.demolition)) {
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(1);
    }
    for (const type of BUILDING_TYPES) {
      const refund = demolitionRefund(config, type, config.buildings[type].maxLevel);
      for (const r of RESOURCES) expect(Number.isSafeInteger(refund[r])).toBe(true);
    }
  });

  it("progi równoległych budów zaczynają się od poziomu 1 i rosną", () => {
    const steps = config.parallelBuilds;
    expect(steps[0]?.keepLevel).toBe(1);
    steps.slice(1).forEach((step, i) => {
      expect(step.keepLevel).toBeGreaterThan(steps[i]!.keepLevel);
      expect(step.builds).toBeGreaterThan(steps[i]!.builds);
    });
  });

  it("każdy poziom murów daje nową parcelę, a ostatni dochodzi do limitu", () => {
    const { maxLevel } = config.buildings.walls;
    for (const level of levels(maxLevel).slice(1)) {
      expect(plotCount(config, level)).toBeGreaterThan(plotCount(config, level - 1));
    }
    expect(plotCount(config, maxLevel)).toBe(config.plots.max);
  });

  it("żadna budowa nie kosztuje żywności, a każda coś kosztuje", () => {
    for (const type of BUILDING_TYPES) {
      expect(config.buildings[type].cost).not.toHaveProperty("food");
      const cost = buildCost(config, type, 1);
      expect(cost.wood + cost.stone + cost.gold).toBeGreaterThan(0);
    }
  });
});

describe("tempo", () => {
  it.each(BUILDING_TYPES)("%s: poziomy 1-3 trwają od minuty do około godziny", (type) => {
    expect(buildDuration(config, type, 1)).toBeGreaterThanOrEqual(MINUTE);
    expect(buildDuration(config, type, 1)).toBeLessThanOrEqual(5 * MINUTE);
    expect(buildDuration(config, type, 3)).toBeLessThanOrEqual(70 * MINUTE);
  });

  it.each(BUILDING_TYPES)("%s: poziomy 5-7 (pierwszy i drugi tydzień) trwają godziny", (type) => {
    expect(buildDuration(config, type, 5)).toBeGreaterThanOrEqual(HOUR);
    expect(buildDuration(config, type, 7)).toBeLessThanOrEqual(DAY);
  });

  it.each(BUILDING_TYPES)("%s: poziom 11 (po miesiącu) trwa 1-3 dni", (type) => {
    expect(buildDuration(config, type, 11)).toBeGreaterThanOrEqual(DAY);
    expect(buildDuration(config, type, 11)).toBeLessThanOrEqual(3 * DAY);
  });

  it("Zamek buduje się najdłużej z budynków tego samego poziomu", () => {
    for (const level of KEEP_LEVELS) {
      const keep = buildDuration(config, "keep", level);
      for (const type of ORDINARY) expect(keep).toBeGreaterThan(buildDuration(config, type, level));
    }
  });

  it("zapasy początkowe wystarczają na cztery nowe budynki i drugi poziom Zamku", () => {
    const total = { wood: 0, stone: 0, food: 0, gold: 0 };
    for (const type of ["storehouse", "house", "woodcutter", "quarry"] as const) {
      const cost = buildCost(config, type, 1);
      for (const r of RESOURCES) total[r] += cost[r];
    }
    const keep = buildCost(config, "keep", 2);
    for (const r of RESOURCES) {
      expect(total[r] + keep[r], r).toBeLessThanOrEqual(toUnits(config.start.resources[r]));
    }
  });
});
