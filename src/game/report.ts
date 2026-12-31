import { defaultConfig, type GameConfig } from "./config";
import { netRates, storageCapacity, totalPopulation } from "./rules";
import { mapAmounts, RESOURCES, type Amounts, type GameEvent, type GameState, type Outcome, type Resource } from "./types";

export interface Report {
  /** Długość nieobecności w ms. */
  elapsed: number;
  /** Przybyło na czysto, już po odjęciu jedzenia i ze zwrotem za burzenie, bez kosztów budów. Jednostki wewnętrzne. */
  gained: Amounts;
  spent: Amounts;
  populationBefore: number;
  populationAfter: number;
  finished: Extract<GameEvent, { kind: "buildFinished" }>[];
  demolished: Extract<GameEvent, { kind: "demolished" }>[];
  /** Od kiedy magazyn był pełny (czas gry), po jednym wpisie na surowiec, także gdy był pełny już na początku. */
  storageFull: { resource: Resource; time: number }[];
  /** Łączny czas głodu w ms. */
  hungerTime: number;
}

/** Raport „co się wydarzyło” z wyniku `advance`. */
export function createReport(
  before: GameState,
  { state: after, events }: Outcome,
  config: GameConfig = defaultConfig,
): Report {
  const spent = mapAmounts(() => 0);
  const finished: Report["finished"] = [];
  const demolished: Report["demolished"] = [];
  const capacity = storageCapacity(config, before);
  const rates = netRates(config, before);
  const storageFull: Report["storageFull"] = RESOURCES.filter(
    (r) => rates[r] > 0 && before.resources[r] >= capacity,
  ).map((resource) => ({ resource, time: before.time }));
  let hungerTime = 0;
  let hungrySince = before.hungry ? before.time : null;

  for (const event of events) {
    if (event.kind === "buildStarted") {
      for (const r of RESOURCES) spent[r] += event.paid[r];
    } else if (event.kind === "buildFinished") {
      finished.push(event);
    } else if (event.kind === "demolished") {
      demolished.push(event);
    } else if (event.kind === "storageFull") {
      if (!storageFull.some((e) => e.resource === event.resource)) {
        storageFull.push({ resource: event.resource, time: event.time });
      }
    } else if (event.kind === "hungerStarted") {
      hungrySince = event.time;
    } else if (hungrySince !== null) {
      hungerTime += event.time - hungrySince;
      hungrySince = null;
    }
  }
  if (hungrySince !== null) hungerTime += after.time - hungrySince;

  return {
    elapsed: after.time - before.time,
    gained: mapAmounts((r) => after.resources[r] - before.resources[r] + spent[r]),
    spent,
    populationBefore: totalPopulation(before),
    populationAfter: totalPopulation(after),
    finished,
    demolished,
    storageFull,
    hungerTime,
  };
}
