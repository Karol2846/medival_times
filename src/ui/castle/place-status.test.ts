import { describe, expect, it } from "vitest";
import { demolish, enqueue } from "../../game/actions";
import { createGame } from "../../game/engine";
import { castleOf, testConfig, unwrap } from "../../game/testing";
import { DAY, HOUR, MINUTE } from "../../game/units";
import { buildProgress } from "../format";
import { placeLabel, placeStatus, shortDuration } from "./place-status";

const config = testConfig();
const start = createGame(config);

describe("placeStatus", () => {
  it("odróżnia budynek, pustą i zamkniętą parcelę", () => {
    const at = (place: number) => placeStatus(config, castleOf(start), place);
    expect(at(0)).toMatchObject({ type: "woodcutter", level: 1, locked: false });
    expect(at(4)).toMatchObject({ type: null, level: 0, locked: false });
    expect(at(5)).toMatchObject({ type: null, locked: true });
    expect(placeLabel(at(0), 0)).toBe("Chata drwala, poziom 1, parcela 1");
    expect(placeLabel(at(4), 0)).toBe("Pusta parcela 5");
    expect(placeLabel(at(5), 0)).toBe("Zamknięta parcela 6");
  });

  it("opisuje budowę i to, co czeka w kolejce", () => {
    let state = unwrap(enqueue(start, 1, "keep", "keep", config)).state;
    state = unwrap(enqueue(state, 1, 4, "farm", config)).state;
    state = unwrap(enqueue(state, 1, 4, "farm", config)).state;
    const keep = placeStatus(config, castleOf(state), "keep");
    expect(placeLabel(keep, 0)).toBe("Zamek, poziom 1, trwa budowa poziomu 2, zostało 2 godz.");
    expect(buildProgress(keep.construction!, HOUR)).toBe(0.5);
    expect(placeLabel(placeStatus(config, castleOf(state), 4), 0)).toBe("Pusta parcela 5, w kolejce: Farma, 2 poziomy");
  });

  it("podaje czytnikowi ekranu czas budowy i burzenia w dwóch jednostkach", () => {
    const { state } = unwrap(enqueue(start, 1, "keep", "keep", config));
    expect(placeLabel(placeStatus(config, castleOf(state), "keep"), MINUTE)).toBe(
      "Zamek, poziom 1, trwa budowa poziomu 2, zostało 1 godz. 59 min",
    );
    const twoFarms = testConfig((c) => c.start.buildings.push({ place: 4, type: "farm", level: 1 }));
    const demolished = unwrap(demolish(createGame(twoFarms), 1, 4, twoFarms)).state;
    expect(placeLabel(placeStatus(twoFarms, castleOf(demolished), 4), 30_000)).toBe(
      "Farma, poziom 1, parcela 5, trwa burzenie, zostało 6 min",
    );
  });

  it.each([
    [1, "1 s"],
    [59_000, "59 s"],
    [MINUTE, "1 min"],
    [MINUTE + 1, "2 min"],
    [5 * MINUTE + 30_000, "6 min"],
    [59 * MINUTE, "59 min"],
    [59 * MINUTE + 30_000, "1 godz."],
    [HOUR, "1 godz."],
    [HOUR + 59 * MINUTE, "1 godz. 59 min"],
  ])("gdy zostało %i ms, czytnik ekranu mówi „%s” przy budowie i burzeniu", (left, text) => {
    const building = placeStatus(config, castleOf(unwrap(enqueue(start, 1, "keep", "keep", config)).state), "keep");
    const construction = { ...building.construction!, endsAt: left };
    expect(placeLabel({ ...building, construction }, 0)).toBe(
      `Zamek, poziom 1, trwa budowa poziomu 2, zostało ${text}`,
    );
    const twoFarms = testConfig((c) => c.start.buildings.push({ place: 4, type: "farm", level: 1 }));
    const demolished = unwrap(demolish(createGame(twoFarms), 1, 4, twoFarms)).state;
    const razed = placeStatus(twoFarms, castleOf(demolished), 4);
    const demolition = { ...razed.demolition!, endsAt: left };
    expect(placeLabel({ ...razed, demolition }, 0)).toBe(
      `Farma, poziom 1, parcela 5, trwa burzenie, zostało ${text}`,
    );
  });

  it("opisuje burzenie i inny budynek zaplanowany na tej samej parceli", () => {
    const twoFarms = testConfig((c) => c.start.buildings.push({ place: 4, type: "farm", level: 1 }));
    let { state } = unwrap(demolish(createGame(twoFarms), 1, 4, twoFarms));
    ({ state } = unwrap(enqueue(state, 1, 4, "house", twoFarms)));
    const status = placeStatus(twoFarms, castleOf(state), 4);
    expect(status).toMatchObject({ type: "farm", queuedType: "house", queued: 1 });
    expect(placeLabel(status, 0)).toBe("Farma, poziom 1, parcela 5, trwa burzenie, zostało 6 min, w kolejce: Dom, 1 poziom");
  });
});

it("skraca czas do największej jednostki", () => {
  expect(shortDuration(3 * HOUR + 600_000)).toBe("4 godz.");
  expect(shortDuration(15_000)).toBe("15 s");
});

it.each([
  [0, "0 s"],
  [59_001, "1 min"],
  [4 * MINUTE + 20_000, "5 min"],
  [59 * MINUTE, "59 min"],
  [59 * MINUTE + 30_000, "1 godz."],
  [HOUR + 59 * MINUTE, "2 godz."],
  [3 * HOUR, "3 godz."],
  [23 * HOUR, "23 godz."],
  [23 * HOUR + 30 * MINUTE, "1 d"],
  [DAY, "1 d"],
  [DAY + 1, "2 d"],
])("plakietka zaokrągla %i ms w górę do „%s”", (ms, text) => expect(shortDuration(ms)).toBe(text));
