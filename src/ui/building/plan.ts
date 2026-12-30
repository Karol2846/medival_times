import type { GameConfig } from "../../game/config";
import {
  buildCost,
  buildDuration,
  buildProblem,
  curveAt,
  levelAt,
  parallelBuilds,
  plotCount,
  raiseBuilding,
  type BuildProblem,
} from "../../game/rules";
import {
  mapAmounts,
  RESOURCES,
  type Amounts,
  type BuildingType,
  type BuildTarget,
  type Castle,
  type Place,
  type Resource,
} from "../../game/types";

/** Zamek po ukończeniu trwających budów i całej kolejki. */
export function plannedCastle(castle: Castle): Castle {
  const plan = structuredClone(castle);
  for (const item of [...castle.constructions, ...castle.queue]) raiseBuilding(plan, item);
  return plan;
}

/** Kilka kolejnych poziomów jednego budynku, dodawanych naraz. */
export interface Batch {
  count: number;
  toLevel: number;
  /** W jednostkach wewnętrznych. */
  cost: Amounts;
  /** Suma: poziomy jednego budynku zawsze powstają jeden po drugim. */
  duration: number;
}

export interface Upgrades {
  /** Od +1 do wszystkich poziomów, które wejdą za obecną kolejką. */
  batches: Batch[];
  /** Co zatrzymuje dalsze poziomy. */
  limit: BuildProblem;
  /** Pierwszy poziom, który na razie nie wejdzie; null, gdy budynek nie może już rosnąć. */
  blocked: Batch | null;
}

export function upgrades(config: GameConfig, castle: Castle, target: BuildTarget): Upgrades {
  const plan = plannedCastle(castle);
  const batches: Batch[] = [];
  const after = (last: Batch | undefined, toLevel: number): Batch => {
    const step = buildCost(config, target.type, toLevel);
    return {
      count: (last?.count ?? 0) + 1,
      toLevel,
      cost: mapAmounts((r) => (last?.cost[r] ?? 0) + step[r]),
      duration: (last?.duration ?? 0) + buildDuration(config, target.type, toLevel),
    };
  };
  for (;;) {
    const toLevel = levelAt(plan, target.place) + 1;
    const limit = buildProblem(config, plan, target);
    if (limit) return { batches, limit, blocked: limit === "keepTooLow" ? after(undefined, toLevel) : null };
    batches.push(after(batches.at(-1), toLevel));
    raiseBuilding(plan, target);
  }
}

/** Propozycje na przyciski: +1, +5 i wszystkie. */
export function offers(type: BuildingType, batches: Batch[]): Batch[] {
  // Zamku nic poza najwyższym poziomem nie ogranicza, więc „do maks.” zatkałoby kolejkę na miesiące.
  const counts = type === "keep" ? [1, 5] : [1, 5, batches.length];
  return batches.filter((b) => counts.includes(b.count));
}

export const missingResources = (have: Amounts, cost: Amounts): Resource[] =>
  RESOURCES.filter((r) => cost[r] > have[r]);

/** Poziom murów, który odblokowuje parcelę; null, gdy żaden. */
export function unlockingWallLevel(config: GameConfig, plot: number): number | null {
  for (let level = 1; level <= config.buildings.walls.maxLevel; level++) {
    if (plot < plotCount(config, level)) return level;
  }
  return null;
}

export interface Benefit {
  label: string;
  value: number;
}

/** Co daje budynek na danym poziomie. */
export function benefits(config: GameConfig, type: BuildingType, level: number): Benefit[] {
  switch (type) {
    case "keep":
      return [
        { label: "Pojemność na każdy surowiec", value: curveAt(config.storage.keep, level) },
        { label: "Równoległe budowy", value: parallelBuilds(config, keepOnly(level)) },
        { label: "Najwyższy poziom budynków", value: level },
      ];
    case "walls":
      return [{ label: "Otwarte parcele", value: plotCount(config, level) }];
    case "woodcutter":
      return [{ label: "Drewno na godzinę", value: curveAt(config.production.woodcutter, level) }];
    case "quarry":
      return [{ label: "Kamień na godzinę", value: curveAt(config.production.quarry, level) }];
    case "farm":
      return [{ label: "Żywność na godzinę", value: curveAt(config.production.farm, level) }];
    case "house":
      return [{ label: "Miejsca dla mieszkańców", value: curveAt(config.housing, level) }];
    case "storehouse":
      return [{ label: "Pojemność na każdy surowiec", value: curveAt(config.storage.storehouse, level) }];
  }
}

const keepOnly = (level: number): Castle => ({
  id: 0,
  buildings: [{ place: "keep", type: "keep", level }],
  constructions: [],
  queue: [],
  population: 0,
  populationChange: null,
});

export const typeAt = (castle: Castle, place: Place): BuildingType | null =>
  castle.buildings.find((b) => b.place === place)?.type ?? null;
