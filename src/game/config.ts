import type { Amounts, Building, BuildingType, PopulationTrend, Resource } from "./types";
import { DAY, HOUR, MINUTE } from "./units";

/** Wartość na danym poziomie: base * level^exponent, zaokrąglona do całości. */
export interface Curve {
  base: number;
  exponent: number;
}

export interface BuildingConfig {
  /** Koszt wejścia na dany poziom, w sztukach. Bez żywności, żeby budowa nie głodziła ludzi. */
  cost: Partial<Record<Exclude<Resource, "food">, Curve>>;
  /** Czas budowy w ms. */
  duration: Curve;
  /** Własny limit poziomu. Oprócz niego poziom nie może przekroczyć poziomu Zamku. */
  maxLevel: number;
}

export interface GameConfig {
  buildings: Record<BuildingType, BuildingConfig>;
  /** Produkcja na godzinę. */
  production: {
    woodcutter: Curve;
    quarry: Curve;
    farm: Curve;
  };
  /** Pojemność na każdy surowiec osobno, w sztukach. */
  storage: { keep: Curve; storehouse: Curve };
  /** Liczba mieszkańców w jednym domu. */
  housing: Curve;
  /** Liczba równoległych budów od danego poziomu Zamku, rosnąco. */
  parallelBuilds: { keepLevel: number; builds: number }[];
  /** Część zapłaconego kosztu, która wraca po przerwaniu budowy. */
  cancelRefundShare: number;
  /** Burzenie: część kosztu wszystkich poziomów, która wraca, i część czasu budowy obecnego poziomu. */
  demolition: { refundShare: number; durationShare: number };
  /**
   * Parcele: `initial` przy murach na poziomie 1, potem `perWallLevel` za poziom, do `max`.
   * `max` najwyżej 24, bo tyle miejsc ma rysunek, a najwyższy poziom murów ma do niego dochodzić.
   */
  plots: { initial: number; perWallLevel: number; max: number };
  population: {
    /** Na osobę na godzinę, liczby całkowite. */
    foodPerHour: number;
    goldPerHour: number;
    /** Co `interval` ms przybywa lub ubywa `share` limitu (minimum 1 osoba). */
    change: Record<PopulationTrend, { interval: number; share: number }>;
    /** Część limitu, która zostaje nawet przy najdłuższym głodzie. */
    minShare: number;
    /** Zapas żywności (w godzinach jedzenia), przy którym ludzie przybywają mimo zbyt małych farm. */
    reserveHours: number;
  };
  /** Prognoza żywności, w ms: jak daleko patrzy i na ile przed głodem ostrzega wyraźniej oraz najmocniej. */
  forecast: { horizon: number; warnWithin: number; urgentWithin: number };
  /** O tyle (ms) mogą się różnić zegary urządzeń. Bardziej cofnięty zegar był źle ustawiony. */
  clockDrift: number;
  /** Od tak długiej nieobecności (ms) gracz dostaje raport. */
  reportAfter: number;
  start: {
    /** W sztukach. */
    resources: Amounts;
    population: number;
    buildings: Building[];
  };
}

const DURATION_EXPONENT = 2.8;
const COST_EXPONENT = 3.05;
/** Złoto drożeje szybciej niż drewno i kamień: inaczej brakuje go na początku, a potem zalega. */
const GOLD_COST_EXPONENT = 3.2;

const cost = (wood: number, stone: number, gold: number): BuildingConfig["cost"] => ({
  wood: { base: wood, exponent: COST_EXPONENT },
  stone: { base: stone, exponent: COST_EXPONENT },
  gold: { base: gold, exponent: GOLD_COST_EXPONENT },
});
const duration = (minutes: number): Curve => ({
  base: minutes * MINUTE,
  exponent: DURATION_EXPONENT,
});

const MAX_LEVEL = 30;

export const defaultConfig: GameConfig = {
  buildings: {
    keep: { cost: cost(90, 100, 28), duration: duration(3), maxLevel: MAX_LEVEL },
    walls: { cost: cost(45, 90, 13), duration: duration(2.5), maxLevel: 17 },
    woodcutter: { cost: cost(30, 25, 0), duration: duration(2), maxLevel: MAX_LEVEL },
    quarry: { cost: cost(40, 15, 0), duration: duration(2), maxLevel: MAX_LEVEL },
    farm: { cost: cost(30, 20, 3), duration: duration(2), maxLevel: MAX_LEVEL },
    house: { cost: cost(40, 30, 8), duration: duration(2.5), maxLevel: MAX_LEVEL },
    storehouse: { cost: cost(45, 35, 5), duration: duration(2.5), maxLevel: MAX_LEVEL },
  },
  production: {
    woodcutter: { base: 115, exponent: 1.15 },
    quarry: { base: 105, exponent: 1.15 },
    farm: { base: 56, exponent: 1 },
  },
  storage: {
    keep: { base: 21_000, exponent: 1.8 },
    storehouse: { base: 15_000, exponent: 1.3 },
  },
  housing: { base: 28, exponent: 1 },
  parallelBuilds: [
    { keepLevel: 1, builds: 1 },
    { keepLevel: 3, builds: 2 },
    { keepLevel: 6, builds: 3 },
    { keepLevel: 10, builds: 4 },
    { keepLevel: 15, builds: 5 },
  ],
  cancelRefundShare: 1,
  demolition: { refundShare: 0.5, durationShare: 0.1 },
  plots: { initial: 8, perWallLevel: 1, max: 24 },
  population: {
    foodPerHour: 1,
    goldPerHour: 1,
    change: {
      growing: { interval: MINUTE, share: 0.01 },
      shrinking: { interval: HOUR, share: 0.01 },
    },
    minShare: 0.5,
    reserveHours: 24,
  },
  forecast: { horizon: 14 * DAY, warnWithin: 7 * DAY, urgentWithin: DAY },
  clockDrift: DAY,
  reportAfter: 5 * MINUTE,
  start: {
    resources: { wood: 1200, stone: 1200, food: 500, gold: 350 },
    population: 10,
    buildings: [
      { place: "keep", type: "keep", level: 1 },
      { place: "walls", type: "walls", level: 1 },
      { place: 0, type: "woodcutter", level: 1 },
      { place: 1, type: "quarry", level: 1 },
      { place: 2, type: "farm", level: 1 },
      { place: 3, type: "house", level: 1 },
    ],
  },
};
