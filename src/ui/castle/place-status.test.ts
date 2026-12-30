import { describe, expect, it } from "vitest";
import { enqueue } from "../../game/actions";
import { createGame } from "../../game/engine";
import { castleOf, testConfig, unwrap } from "../../game/testing";
import { HOUR } from "../../game/units";
import { buildProgress, placeLabel, placeStatus, shortDuration } from "./place-status";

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
});

it("skraca czas do największej jednostki", () => {
  expect(shortDuration(3 * HOUR + 600_000)).toBe("3 godz.");
  expect(shortDuration(15_000)).toBe("15 s");
});
