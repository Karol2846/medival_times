import { expect, test } from "vitest";
import { DAY, HOUR, MINUTE } from "../game/units";
import { formatCost, formatDuration, formatNumber, formatShort, plural } from "./format";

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
  [0, "0"],
  [9_999, formatNumber(9_999)],
  [10_000, "10 tys."],
  [10_001, "10,1 tys."],
  [12_300, "12,3 tys."],
  [12_399, "12,4 tys."],
  [999_900, "999,9 tys."],
  [999_901, "1 mln"],
  [999_999, "1 mln"],
  [1_000_000, "1 mln"],
  [1_000_001, "1,1 mln"],
])("koszt %i zaokrągla się w górę do „%s”", (items, text) => expect(formatCost(items)).toBe(text));

test("koszt, który mieści się w skrócie bez reszty, zostaje taki sam", () => {
  const wrong: number[] = [];
  const check = (items: number, value: number, unit: string) => {
    if (formatCost(items) !== `${String(value).replace(".", ",")} ${unit}`) wrong.push(items);
  };
  for (let n = 100; n < 10_000; n++) check(n * 100, n / 10, "tys.");
  for (let n = 10; n < 10_000; n++) check(n * 100_000, n / 10, "mln");
  expect(wrong).toEqual([]);
});

test.each([
  [1, "poziom"],
  [3, "poziomy"],
  [5, "poziomów"],
  [12, "poziomów"],
  [22, "poziomy"],
  [21, "poziomów"],
])("odmiana dla %i", (n, word) => expect(plural(n, "poziom", "poziomy", "poziomów")).toBe(word));
