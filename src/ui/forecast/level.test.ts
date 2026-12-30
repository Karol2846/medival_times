import { expect, test } from "vitest";
import { DAY, HOUR } from "../../game/units";
import type { GameView } from "../../app/types";
import { defaultConfig } from "../../game/config";
import { createGame } from "../../game/engine";
import { forecastText, hungerLevel } from "./level";

test("stopień zagrożenia zależy od czasu do głodu", () => {
  const now = 100 * DAY;
  expect(hungerLevel(null, now, false)).toBe("calm");
  expect(hungerLevel(now + 7 * DAY, now, false)).toBe("far");
  expect(hungerLevel(now + 7 * DAY - 1, now, false)).toBe("near");
  expect(hungerLevel(now + DAY, now, false)).toBe("near");
  expect(hungerLevel(now + 23 * HOUR, now, false)).toBe("urgent");
  expect(hungerLevel(now, now, false)).toBe("hungry");
  expect(hungerLevel(now, now, true)).toBe("hungry");
});

test("tekst ma jedną kropkę i radzi przesunąć farmę, która już jest w kolejce", () => {
  const state = createGame();
  const view: GameView = {
    config: defaultConfig, state, castleId: 1, hungerAt: 5 * DAY + 3 * HOUR, plan: new Map(), report: null, problem: null,
  };
  expect(forecastText(view)).toMatchObject({ title: "Uwaga, głód za 5 d 3 godz.", advice: "Postaw albo ulepsz farmę." });
  state.castles[0]!.queue.push({ id: 9, place: 2, type: "farm" });
  expect(forecastText(view).advice).toBe("Przesuń farmę wyżej w kolejce.");
});
