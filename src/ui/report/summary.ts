import type { Report } from "../../game/report";
import { RESOURCES, type Resource } from "../../game/types";
import { toUnits } from "../../game/units";
import { formatDuration, formatNumber } from "../format";
import { groupByBuilding, sentence, type LevelsOfBuilding } from "../queue/labels";

export interface ReportSummary {
  resources: { resource: Resource; gained: string; spent: string }[];
  population: { before: number; after: number } | null;
  finishedCount: number;
  finished: LevelsOfBuilding[];
  demolished: LevelsOfBuilding[];
  storageFull: { resource: Resource; when: string }[];
  hunger: string | null;
}

/** Zmiana w sztukach ze znakiem; ucina w stronę zera, żeby ułamek sztuki nie wyglądał jak strata. */
export function signedItems(units: number): string {
  const items = Math.trunc(units / toUnits(1));
  if (items === 0) return "0";
  return `${items > 0 ? "+" : "−"}${formatNumber(Math.abs(items))}`;
}

/** Niezamknięty raport skleja kilka nieobecności, więc nie mówi o „ostatniej wizycie”. */
export const leadText = (report: Report): string => sentence(`Oto, co wydarzyło się przez ${formatDuration(report.elapsed)}`);

/** `hungry`: czy głód trwa jeszcze przy otwarciu raportu. */
export const hungerText = (hunger: string, hungry: boolean): string =>
  `${sentence(`Łącznie trwał ${hunger}`)} ${hungry ? "Gdy żywności wystarczy, mieszkańcy zaczną wracać." : "Już się skończył."}`;

/** Treść raportu bez pustych części. `now`: czas gry przy otwarciu raportu. */
export function summarize(report: Report, now: number): ReportSummary {
  const { populationBefore: before, populationAfter: after } = report;
  return {
    resources: RESOURCES.map((resource) => ({
      resource,
      gained: signedItems(report.gained[resource]),
      spent: signedItems(-report.spent[resource]),
    })).filter((r) => r.gained !== "0" || r.spent !== "0"),
    population: before === 0 && after === 0 ? null : { before, after },
    finishedCount: report.finished.length,
    finished: groupByBuilding(report.finished),
    demolished: report.demolished.map(({ type, place, level }) => ({ type, place, levels: [level] })),
    storageFull: report.storageFull.map(({ resource, time }) => ({
      resource,
      when: now - time >= report.elapsed ? "od początku" : `${formatDuration(now - time)} temu`,
    })),
    hunger: report.hungerTime > 0 ? formatDuration(report.hungerTime) : null,
  };
}
