import { expect, test } from "vitest";
import { catchUp, type Session } from "./clock";
import { advance } from "./engine";
import { deepFreeze, prng, queued, testConfig } from "./testing";
import { DAY, HOUR } from "./units";

const config = testConfig();
const NOW = 1_800_000_000_000;
const session: Session = deepFreeze({ wallTime: NOW, state: queued(config, 2, 60) });

test("dolicza dokładnie tyle, ile minęło na zegarze", () => {
  const result = catchUp(session, NOW + DAY, config);
  expect(result.session.wallTime).toBe(NOW + DAY);
  expect({ state: result.session.state, events: result.events }).toEqual(advance(session.state, DAY, config));
});

test("zegar cofnięty o ponad dobę niczego nie psuje, a gra liczy dalej od nowego wskazania", () => {
  const back = catchUp(session, NOW - 30 * DAY, config);
  expect(back).toEqual({ session: { wallTime: NOW - 30 * DAY, state: session.state }, events: [] });
  const later = catchUp(back.session, NOW - 30 * DAY + HOUR, config);
  expect(later.session.state).toEqual(advance(session.state, HOUR, config).state);
});

test("częste odświeżanie z ułamkami ms nie gubi czasu", () => {
  const random = prng(9);
  let current = session;
  let now = NOW;
  while (now < NOW + HOUR) {
    now += random() * 5_000;
    current = catchUp(current, now, config).session;
  }
  expect(current).toEqual(catchUp(session, now, config).session);
});

test("przełączanie między urządzeniami z różnymi zegarami nie daje darmowego czasu", () => {
  let current = session;
  for (let i = 0; i < 10; i++) {
    current = catchUp(current, NOW + HOUR + i, config).session;
    current = catchUp(current, NOW + i, config).session;
  }
  expect(current.state.time).toBe(HOUR + 9);
});
