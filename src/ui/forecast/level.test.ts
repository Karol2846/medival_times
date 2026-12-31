import { expect, test } from "vitest";
import { DAY, HOUR } from "../../game/units";
import type { GameView } from "../../app/types";
import { createGame } from "../../game/engine";
import { testConfig } from "../../game/testing";
import { forecastText, hungerLevel } from "./level";

const config = testConfig();

test("stopień zagrożenia zależy od czasu do głodu", () => {
  const now = 100 * DAY;
  expect(hungerLevel(config.forecast, null, now, false)).toBe("calm");
  expect(hungerLevel(config.forecast, now + 7 * DAY, now, false)).toBe("far");
  expect(hungerLevel(config.forecast, now + 7 * DAY - 1, now, false)).toBe("near");
  expect(hungerLevel(config.forecast, now + DAY, now, false)).toBe("near");
  expect(hungerLevel(config.forecast, now + 23 * HOUR, now, false)).toBe("urgent");
  expect(hungerLevel(config.forecast, now, now, false)).toBe("hungry");
  expect(hungerLevel(config.forecast, now, now, true)).toBe("hungry");
});

test("tekst ma jedną kropkę i radzi przesunąć farmę tylko wtedy, gdy ma dokąd", () => {
  const state = createGame(config);
  const view: GameView = {
    config, state, castleId: 1, hungerAt: 5 * DAY + 3 * HOUR, plan: new Map(), report: null, problem: null,
  };
  expect(forecastText(view)).toMatchObject({ title: "Uwaga, głód za 5 d 3 godz.", advice: "Postaw albo ulepsz farmę." });
  const { queue } = state.castles[0]!;
  queue.push({ id: 9, place: 4, type: "farm" });
  expect(forecastText(view).advice).toBe("Postaw albo ulepsz farmę.");
  queue.unshift({ id: 8, place: "keep", type: "keep" });
  expect(forecastText(view).advice).toBe("Przesuń farmę wyżej w kolejce.");
  // Drugi poziom farmy czeka na Zamek przed nim, więc wyżej nie wejdzie. Zamiana dwóch farm nic nie daje.
  queue[1] = { id: 9, place: 2, type: "farm" };
  expect(forecastText(view).advice).toBe("Postaw albo ulepsz farmę.");
  state.castles[0]!.buildings.push({ place: 4, type: "farm", level: 1 });
  queue.push({ id: 10, place: 4, type: "farm" });
  expect(forecastText(view).advice).toBe("Postaw albo ulepsz farmę.");
});
