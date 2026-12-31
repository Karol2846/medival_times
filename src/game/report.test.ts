import { expect, test } from "vitest";
import { advance, createGame } from "./engine";
import { createReport } from "./report";
import { castleOf, demolishAll, linear, prng, queued, testConfig } from "./testing";
import { RESOURCES } from "./types";
import { DAY, HOUR, toUnits } from "./units";

test.each([1, 2, 3, 4, 5, 6])("bilans raportu zgadza się ze stanem, seed %i", (seed) => {
  const config = testConfig();
  const random = prng(seed);
  const before = advance(queued(config, seed, 80), Math.floor(random() * 3 * DAY), config).state;
  const outcome = advance(before, before.time + 7 * DAY, config);
  const report = createReport(before, outcome, config);
  const levels = (s: typeof before) => castleOf(s).buildings.reduce((sum, b) => sum + b.level, 0);

  expect(report.elapsed).toBe(7 * DAY);
  for (const r of RESOURCES) {
    expect(before.resources[r] + report.gained[r] - report.spent[r]).toBe(outcome.state.resources[r]);
  }
  expect(report.finished.length).toBeGreaterThan(0);
  expect(report.finished).toHaveLength(levels(outcome.state) - levels(before));
  expect(report.populationBefore).toBe(castleOf(before).population);
  expect(report.populationAfter).toBe(castleOf(outcome.state).population);
});

test.each([1, 2, 3, 4])("bilans zgadza się także z burzeniem, seed %i", (seed) => {
  const config = testConfig();
  const before = demolishAll(advance(queued(config, seed, 80), 20 * DAY, config).state, config);
  const { demolitions } = castleOf(before);
  expect(demolitions.length).toBeGreaterThan(0);
  const outcome = advance(before, before.time + 7 * DAY, config);
  const report = createReport(before, outcome, config);
  for (const r of RESOURCES) {
    expect(outcome.state.resources[r] - before.resources[r]).toBe(report.gained[r] - report.spent[r]);
  }
  const summary = (d: { place: unknown; type: string; level: number }) => `${d.place} ${d.type} ${d.level}`;
  expect(report.demolished.map(summary).sort()).toEqual(demolitions.map(summary).sort());
});

test("magazyny zapełnione przez zburzenie magazynu trafiają do raportu", () => {
  const config = testConfig((c) => {
    c.start.buildings.push({ place: 4, type: "storehouse", level: 1 });
    c.start.resources = { wood: 1500, stone: 100, food: 100, gold: 100 };
  });
  const before = demolishAll(createGame(config), config);
  const { storageFull } = createReport(before, advance(before, HOUR, config), config);
  expect(storageFull).toEqual([{ resource: "wood", time: HOUR / 10 }]);
});

test("przyrost to dokładnie produkcja, gdy nic się nie dzieje", () => {
  const config = testConfig();
  const before = createGame(config);
  const { gained, spent } = createReport(before, advance(before, 5 * HOUR, config), config);
  expect(gained).toEqual({ wood: toUnits(50), stone: toUnits(50), food: toUnits(50), gold: toUnits(50) });
  expect(spent).toEqual({ wood: 0, stone: 0, food: 0, gold: 0 });
});

test("zapełnienie magazynu: jedna, pierwsza chwila na surowiec", () => {
  const config = testConfig();
  const before = createGame(config);
  const { storageFull } = createReport(before, advance(before, 7 * DAY, config), config);
  expect(storageFull.map((e) => e.resource).sort()).toEqual([...RESOURCES].sort());
  expect(storageFull[0]!.time).toBe(90 * HOUR);
});

test("czas głodu liczy się od początku, z trwającego głodu i po jego zakończeniu", () => {
  // 10 osób, farma karmi 4: głód po 100/6 h, potem ubywa osoba na godzinę przez 6 h.
  const config = testConfig((c) => (c.production.farm = linear(4)));
  const before = createGame(config);
  const start = Math.ceil(toUnits(100) / 6);
  const during = advance(before, start + 2 * HOUR, config);
  expect(createReport(before, during, config).hungerTime).toBe(2 * HOUR);
  expect(createReport(during.state, advance(during.state, 7 * DAY, config), config).hungerTime).toBe(4 * HOUR);
  expect(createReport(before, advance(before, 7 * DAY, config), config).hungerTime).toBe(6 * HOUR);
});

test("magazyn pełny już przed wyjściem też trafia do raportu", () => {
  const config = testConfig();
  const before = advance(createGame(config), 14 * DAY, config).state;
  const { storageFull, gained } = createReport(before, advance(before, 21 * DAY, config), config);
  expect(storageFull).toContainEqual({ resource: "wood", time: before.time });
  expect(gained.wood).toBe(0);
});
