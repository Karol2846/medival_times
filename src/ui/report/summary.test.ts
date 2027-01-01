import { expect, test } from "vitest";
import type { Report } from "../../game/report";
import { mapAmounts } from "../../game/types";
import { DAY, HOUR, MINUTE, toUnits } from "../../game/units";
import { hungerText, leadText, signedItems, summarize } from "./summary";

const quiet: Report = {
  elapsed: 2 * DAY,
  gained: mapAmounts(() => 0),
  spent: mapAmounts(() => 0),
  populationBefore: 10,
  populationAfter: 10,
  finished: [],
  demolished: [],
  storageFull: [],
  hungerTime: 0,
};

test("spokojna nieobecność nie ma pustych części", () => {
  expect(summarize(quiet, 5 * DAY)).toEqual({
    resources: [],
    population: { before: 10, after: 10 },
    finishedCount: 0,
    finished: [],
    demolished: [],
    storageFull: [],
    hunger: null,
  });
});

test("poziomy zburzonego i nowego budynku na tej samej parceli się nie mieszają", () => {
  const event = { castleId: 1, place: 4, time: 0 } as const;
  const summary = summarize(
    {
      ...quiet,
      finished: [
        { ...event, kind: "buildFinished", type: "farm", level: 5 },
        { ...event, kind: "buildFinished", type: "house", level: 1 },
      ],
      demolished: [{ ...event, kind: "demolished", type: "farm", level: 5, refund: mapAmounts(() => 0) }],
    },
    5 * DAY,
  );
  expect(summary.finished).toEqual([
    { type: "farm", place: 4, levels: [5] },
    { type: "house", place: 4, levels: [1] },
  ]);
  expect(summary.demolished).toEqual([{ type: "farm", place: 4, levels: [5] }]);
});

test("pokazuje zmiany surowców, magazyny i głód", () => {
  const now = 5 * DAY;
  const summary = summarize(
    {
      ...quiet,
      gained: { wood: toUnits(1200), stone: 0, food: toUnits(-40), gold: 0 },
      spent: { wood: toUnits(300), stone: 0, food: 0, gold: 0 },
      storageFull: [
        { resource: "stone", time: now - 2 * DAY },
        { resource: "wood", time: now - 5 * HOUR },
      ],
      hungerTime: 3 * HOUR,
    },
    now,
  );
  expect(summary.resources).toEqual([
    { resource: "wood", gained: "+1200", spent: "−300" },
    { resource: "food", gained: "−40", spent: "0" },
  ]);
  expect(summary.storageFull).toEqual([
    { resource: "stone", when: "od początku" },
    { resource: "wood", when: "5 godz. temu" },
  ]);
  expect(summary.hunger).toBe("3 godz.");
});

test("ułamek sztuki to brak zmiany", () => {
  expect(signedItems(toUnits(0.9))).toBe("0");
  expect(signedItems(toUnits(-0.9))).toBe("0");
  expect(signedItems(toUnits(-1.9))).toBe("−1");
});

test("wstęp mówi o czasie objętym raportem, a nie o ostatniej wizycie", () => {
  expect(leadText({ ...quiet, elapsed: 2 * DAY + 5 * HOUR })).toBe("Oto, co wydarzyło się przez 2 d 5 godz.");
  expect(leadText({ ...quiet, elapsed: 3 * HOUR + 10 * MINUTE })).toBe("Oto, co wydarzyło się przez 3 godz. 10 min.");
});

test("powrót mieszkańców zapowiada tylko głód, który dalej trwa", () => {
  expect(hungerText("5 godz.", true)).toBe("Łącznie trwał 5 godz. Gdy żywności wystarczy, mieszkańcy zaczną wracać.");
  expect(hungerText("5 godz.", false)).toBe("Łącznie trwał 5 godz. Już się skończył.");
});
