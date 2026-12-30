import { expect, test } from "vitest";
import { advance } from "../game/engine";
import { createReport } from "../game/report";
import { queued, testConfig } from "../game/testing";
import { DAY, HOUR } from "../game/units";
import { decodeSave, encodeSave, type Save } from "./save";

const config = testConfig();
const start = queued(config, 1, 60);
const outcome = advance(start, 6 * HOUR, config);
const save: Save = {
  startedAt: 1_800_000_000_000,
  revision: 3,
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

test.each(["", "{", "null", "[]", "5"])("odrzuca tekst %j", (text) => {
  expect(decodeSave(text).kind).toBe("corrupted");
});

test("nowszą wersję rozpoznaje, nawet gdy reszta ma nieznany kształt", () => {
  expect(decodeSave('{"format":2}').kind).toBe("newerVersion");
  expect(decodeSave(change((r) => (r.session.state = { version: 2, realms: [] }))).kind).toBe("newerVersion");
});

test("zepsuty raport nie odbiera graczowi gry", () => {
  const loaded = decodeSave(change((r) => (r.report.gained.wood = null)));
  expect(loaded).toEqual({ kind: "ok", save: { ...save, report: null } });
});
