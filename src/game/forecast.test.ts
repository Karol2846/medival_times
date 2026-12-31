import { expect, test } from "vitest";
import { demolish, enqueue } from "./actions";
import { advance, createGame } from "./engine";
import { timeToHunger } from "./forecast";
import { deepFreeze, linear, testConfig, unwrap } from "./testing";
import { DAY, HOUR } from "./units";

// 10 osób je 10/h, farma daje 10/h: równowaga, dopóki nie przybędzie domów.
const balanced = testConfig((c) => {
  c.production.farm = linear(10);
  c.start.resources.food = 200;
});

test("brak zagrożenia przy zrównoważonej żywności", () => {
  expect(timeToHunger(createGame(balanced), balanced, 30 * DAY)).toBeNull();
});

test("ostrzega przed głodem wywołanym domem, który dopiero czeka w kolejce", () => {
  const { state } = unwrap(enqueue(createGame(balanced), 1, 4, "house", balanced));
  const wait = timeToHunger(deepFreeze(state), balanced, 30 * DAY)!;
  expect(wait).toBeGreaterThan(HOUR);
  expect(advance(state, wait - 1, balanced).state.hungry).toBe(false);
  expect(advance(state, wait, balanced).state.hungry).toBe(true);
});

test("dodatkowa farma z kolejki usuwa zagrożenie", () => {
  let { state } = unwrap(enqueue(createGame(balanced), 1, 4, "farm", balanced));
  ({ state } = unwrap(enqueue(state, 1, "keep", "keep", balanced)));
  ({ state } = unwrap(enqueue(state, 1, 3, "house", balanced)));
  expect(timeToHunger(state, balanced, 30 * DAY)).toBeNull();
});

test("widzi głód, który przyniesie trwające burzenie farmy", () => {
  const config = testConfig((c) => {
    c.production.farm = linear(5);
    c.start.buildings.push({ place: 4, type: "farm", level: 1 });
  });
  const start = createGame(config);
  expect(timeToHunger(start, config, 30 * DAY)).toBeNull();
  const { state } = unwrap(demolish(start, 1, 4, config));
  // Zapas 100, po zburzeniu (6 min) ubywa 5 na godzinę.
  expect(timeToHunger(state, config, 30 * DAY)).toBe(20 * HOUR + HOUR / 10);
});

test("liczy od bieżącej chwili gry i respektuje horyzont", () => {
  const config = testConfig((c) => (c.production.farm = linear(5)));
  const { state } = advance(createGame(config), 5 * HOUR, config);
  expect(timeToHunger(state, config, DAY)).toBe(15 * HOUR);
  expect(timeToHunger(state, config, 15 * HOUR)).toBe(15 * HOUR);
  expect(timeToHunger(state, config, 15 * HOUR - 1)).toBeNull();
});

test("zero, gdy głód już trwa", () => {
  const config = testConfig((c) => {
    c.production.farm = linear(1);
    c.start.resources.food = 0;
  });
  expect(timeToHunger(createGame(config), config, DAY)).toBe(0);
});
