import { expect, test } from "vitest";
import type { Report } from "../../game/report";
import { mapAmounts } from "../../game/types";
import { DAY, HOUR, toUnits } from "../../game/units";
import { signedItems, summarize } from "./summary";

const quiet: Report = {
  elapsed: 2 * DAY,
  gained: mapAmounts(() => 0),
  spent: mapAmounts(() => 0),
  populationBefore: 10,
  populationAfter: 10,
  finished: [],
  storageFull: [],
  hungerTime: 0,
};

test("spokojna nieobecność nie ma pustych części", () => {
  expect(summarize(quiet, 5 * DAY)).toEqual({
    resources: [],
    population: { before: 10, after: 10 },
    finishedCount: 0,
    finished: [],
    storageFull: [],
    hunger: null,
  });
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
