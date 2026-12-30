import { expect, test } from "vitest";
import { DAY, HOUR, MINUTE } from "../game/units";
import { formatDuration, formatShort, plural } from "./format";

test.each([
  [0, "0 s"],
  [1, "1 s"],
  [59_001, "1 min"],
  [4 * MINUTE + 20_000, "4 min 20 s"],
  [3 * HOUR + 10 * MINUTE, "3 godz. 10 min"],
  [DAY - 1, "1 d"],
  [2 * DAY + 5 * HOUR, "2 d 5 godz."],
])("czas %i ms to „%s”", (ms, text) => expect(formatDuration(ms)).toBe(text));

test("skrót zaokrągla w dół", () => {
  expect(formatShort(12_399)).toBe("12,3 tys.");
  expect(formatShort(999_999)).toBe("999,9 tys.");
  expect(formatShort(1_250_000)).toBe("1,2 mln");
});

test.each([
  [1, "poziom"],
  [3, "poziomy"],
  [5, "poziomów"],
  [12, "poziomów"],
  [22, "poziomy"],
  [21, "poziomów"],
])("odmiana dla %i", (n, word) => expect(plural(n, "poziom", "poziomy", "poziomów")).toBe(word));
