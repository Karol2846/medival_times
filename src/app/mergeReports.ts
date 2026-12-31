import type { Report } from "../game/report";
import { mapAmounts } from "../game/types";

/**
 * Skleja raporty z następujących po sobie okresów. Akcje gracza wypadają pomiędzy okresami,
 * więc ich koszty i zwroty nie zniekształcają bilansu.
 */
export function mergeReports(first: Report, second: Report): Report {
  const known = new Set(first.storageFull.map((e) => e.resource));
  return {
    elapsed: first.elapsed + second.elapsed,
    gained: mapAmounts((r) => first.gained[r] + second.gained[r]),
    spent: mapAmounts((r) => first.spent[r] + second.spent[r]),
    populationBefore: first.populationBefore,
    populationAfter: second.populationAfter,
    finished: [...first.finished, ...second.finished],
    demolished: [...first.demolished, ...second.demolished],
    storageFull: [...first.storageFull, ...second.storageFull.filter((e) => !known.has(e.resource))],
    hungerTime: first.hungerTime + second.hungerTime,
  };
}
