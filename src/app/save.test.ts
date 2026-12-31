import { expect, test } from "vitest";
import { advance } from "../game/engine";
import { createReport } from "../game/report";
import { demolishAll, queued, testConfig } from "../game/testing";
import { DAY, HOUR } from "../game/units";
import { decodeSave, encodeSave, type Save } from "./save";

const config = testConfig();
const start = queued(config, 1, 60);
const outcome = advance(start, 6 * HOUR, config);
const save: Save = {
  startedAt: 1_800_000_000_000,
  revision: 3,
  decisions: 2,
  decidedAt: 1_800_000_000_000,
  session: { wallTime: 1_800_000_000_000, state: outcome.state },
  report: createReport(start, advance(start, 6 * HOUR, config), config),
};

const change = (edit: (raw: any) => void): string => {
  const raw = JSON.parse(encodeSave(save));
  edit(raw);
  return JSON.stringify(raw);
};

test("zapis wraca bez zmian, także z losowych stanów", () => {
  expect(outcome.state.castles[0]!.constructions.length).toBeGreaterThan(0);
  expect(save.report!.finished.length).toBeGreaterThan(0);
  expect(decodeSave(encodeSave(save))).toEqual({ kind: "ok", save });
  for (let seed = 1; seed < 20; seed++) {
    const { state } = advance(queued(config, seed, 60), seed * 7 * HOUR + DAY, config);
    const other = { ...save, session: { wallTime: 5, state } };
    expect(decodeSave(encodeSave(other))).toEqual({ kind: "ok", save: other });
  }
});

test.each<[string, (raw: any) => void]>([
  ["brak formatu", (r) => delete r.format],
  ["wallTime NaN", (r) => (r.session.wallTime = NaN)],
  ["wallTime jako tekst", (r) => (r.session.wallTime = "5")],
  ["time NaN", (r) => (r.session.state.time = NaN)],
  ["time ujemny", (r) => (r.session.state.time = -1)],
  ["brak wersji stanu", (r) => delete r.session.state.version],
  ["stara wersja bez migracji", (r) => (r.session.state.version = 0)],
  ["brak surowca", (r) => delete r.session.state.resources.gold],
  ["surowiec null", (r) => (r.session.state.resources.wood = null)],
  ["brak zamków", (r) => (r.session.state.castles = [])],
  ["nieznany budynek", (r) => (r.session.state.castles[0].buildings[2].type = "sawmill")],
  ["Zamek na parceli", (r) => (r.session.state.castles[0].buildings[0].place = 7)],
  ["dwa budynki na parceli", (r) => (r.session.state.castles[0].buildings[2].place = 1)],
  ["poziom zerowy", (r) => (r.session.state.castles[0].buildings[0].level = 0)],
  ["budowa bez końca", (r) => delete r.session.state.castles[0].constructions[0].endsAt],
  ["budowa bez zapłaty", (r) => delete r.session.state.castles[0].constructions[0].paid.wood],
  ["powtórzone id", (r) => (r.session.state.castles[0].queue[0].id = r.session.state.castles[0].queue[1].id)],
  ["id z przyszłości", (r) => (r.session.state.nextId = 2)],
  ["populationChange bez chwili", (r) => (r.session.state.castles[0].populationChange = { trend: "growing" })],
])("odrzuca zapis: %s", (_name, edit) => {
  const text = change(edit);
  expect(decodeSave(text)).toEqual({ kind: "corrupted", text });
});

test("zapis sprzed liczenia decyzji bierze ich liczbę z rewizji", () => {
  expect(decodeSave(change((r) => delete r.decisions))).toEqual({ kind: "ok", save: { ...save, decisions: 3 } });
});

test.each(["", "{", "null", "[]", "5"])("odrzuca tekst %j", (text) => {
  expect(decodeSave(text).kind).toBe("corrupted");
});

test("nowszą wersję rozpoznaje, nawet gdy reszta ma nieznany kształt", () => {
  expect(decodeSave('{"format":2}').kind).toBe("newerVersion");
  expect(decodeSave(change((r) => (r.session.state = { version: 3, realms: [] }))).kind).toBe("newerVersion");
});

const demolishing = () => {
  const { state } = advance(queued(config, 2, 80), 20 * DAY, config);
  const started = demolishAll(state, config);
  expect(started.castles[0]!.demolitions.length).toBeGreaterThan(1);
  return { ...save, session: { wallTime: 5, state: started }, report: createReport(started, advance(started, started.time + DAY, config), config) };
};

test("trwające burzenie i zburzone budynki w raporcie wracają bez zmian", () => {
  const other = demolishing();
  expect(other.report.demolished.length).toBeGreaterThan(1);
  expect(decodeSave(encodeSave(other))).toEqual({ kind: "ok", save: other });
});

test.each<[string, (castle: any) => void]>([
  ["brak listy", (c) => delete c.demolitions],
  ["brak zwrotu", (c) => delete c.demolitions[0].refund],
  ["brak końca", (c) => delete c.demolitions[0].endsAt],
  ["inny poziom niż budynek", (c) => (c.demolitions[0].level += 1)],
  ["pusta parcela", (c) => (c.buildings = c.buildings.filter((b: any) => b.place !== c.demolitions[0].place))],
  ["Zamek", (c) => Object.assign(c.demolitions[0], c.buildings[0])],
  ["dwa razy to samo miejsce", (c) => c.demolitions.push({ ...c.demolitions[0], id: 1_000 })],
])("odrzuca zepsute burzenie: %s", (_name, edit) => {
  const raw = JSON.parse(encodeSave(demolishing()));
  raw.session.state.nextId = 2_000;
  edit(raw.session.state.castles[0]);
  expect(decodeSave(JSON.stringify(raw)).kind).toBe("corrupted");
});

test("zapis w wersji 1 wczytuje się bez straty, razem z niezamkniętym raportem", () => {
  const amounts = { wood: 36_000_000, stone: 36_000_000, food: 0, gold: 0 };
  const castle = {
    id: 1,
    buildings: [
      { place: "keep", type: "keep", level: 1 },
      { place: "walls", type: "walls", level: 1 },
      { place: 2, type: "farm", level: 1 },
    ],
    constructions: [{ id: 2, place: 4, type: "house", level: 1, startedAt: 10, endsAt: 9_000_000, paid: amounts }],
    queue: [{ id: 3, place: "keep", type: "keep" }],
    population: 10,
    populationChange: { trend: "growing", at: 60_000 },
  };
  const state = { version: 1, time: 20, nextId: 4, resources: amounts, hungry: false, castles: [castle] };
  const report = {
    elapsed: 20,
    gained: amounts,
    spent: amounts,
    populationBefore: 9,
    populationAfter: 10,
    finished: [{ kind: "buildFinished", time: 5, castleId: 1, type: "farm", place: 2, level: 1 }],
    storageFull: [{ resource: "wood", time: 3 }],
    hungerTime: 0,
  };
  const old = { format: 1, startedAt: 7, revision: 3, session: { wallTime: 9, state }, report };
  expect(decodeSave(JSON.stringify(old))).toEqual({
    kind: "ok",
    save: {
      startedAt: 7,
      revision: 3,
      decisions: 3,
      decidedAt: 0,
      session: { wallTime: 9, state: { ...state, version: 2, castles: [{ ...castle, demolitions: [] }] } },
      report: { ...report, demolished: [] },
    },
  });
  for (const castles of [undefined, null, "x", [null]]) {
    const broken = { ...old, session: { wallTime: 9, state: { ...state, castles } } };
    expect(decodeSave(JSON.stringify(broken)).kind).toBe("corrupted");
  }
});

test("zepsuty raport nie odbiera graczowi gry", () => {
  const loaded = decodeSave(change((r) => (r.report.gained.wood = null)));
  expect(loaded).toEqual({ kind: "ok", save: { ...save, report: null } });
});
