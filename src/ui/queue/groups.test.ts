import { expect, test } from "vitest";
import type { Place, QueueItem } from "../../game/types";
import { groupQueue, lastEnd } from "./groups";
import { groupByBuilding, levelsLabel, listBuilds } from "./labels";

const item = (id: number, place: Place): QueueItem => ({
  id,
  place,
  type: place === "keep" || place === "walls" ? place : "farm",
});
const shape = (groups: ReturnType<typeof groupQueue>) => groups.map((g) => [g.key, g.items.map((i) => i.id)]);

test("łączy tylko sąsiednie pozycje tego samego miejsca", () => {
  expect(shape(groupQueue([item(1, 2), item(2, 2), item(3, "keep"), item(4, 2), item(5, 6)]))).toEqual([
    [1, [1, 2]],
    [3, [3]],
    [4, [4]],
    [5, [5]],
  ]);
});

test("klucz grupy przeżywa start pierwszej pozycji i dodanie następnej", () => {
  const before = groupQueue([item(1, 2), item(2, 2)]);
  expect(shape(groupQueue([item(2, 2), item(3, 2)], before))).toEqual([[1, [2, 3]]]);
});

test("po rozcięciu grupy klucze są różne", () => {
  const before = groupQueue([item(1, 2), item(2, 2), item(3, "keep")]);
  expect(shape(groupQueue([item(1, 2), item(3, "keep"), item(2, 2)], before))).toEqual([
    [1, [1]],
    [3, [3]],
    [2, [2]],
  ]);
});

test("koniec kolejki jest nieznany, gdy któraś pozycja wykracza poza prognozę", () => {
  const plan = new Map([
    [1, { level: 2, startsAt: 0, endsAt: 50 }],
    [2, { level: 3, startsAt: 0, endsAt: 20 }],
    [3, { level: 4, startsAt: 60, endsAt: null }],
  ]);
  expect(lastEnd([1, 2], plan)).toBe(50);
  expect(lastEnd([1, 2, 3], plan)).toBeNull();
});

test("opisuje poziomy zakresami", () => {
  expect(levelsLabel([4])).toBe("poziom 4");
  expect(levelsLabel([5, 3, 4])).toBe("poziomy 3-5");
  expect(levelsLabel([2, 5, 6])).toBe("poziomy 2, 5-6");
});

test("grupuje ukończone budowy według miejsca, Zamek i mury na początku", () => {
  const farm = (place: number, level: number) => ({ type: "farm" as const, place, level });
  expect(
    groupByBuilding([farm(4, 2), farm(2, 2), { type: "walls", place: "walls", level: 2 }, farm(4, 3), { type: "keep", place: "keep", level: 3 }]),
  ).toEqual([
    { type: "keep", place: "keep", levels: [3] },
    { type: "walls", place: "walls", levels: [2] },
    { type: "farm", place: 2, levels: [2] },
    { type: "farm", place: 4, levels: [2, 3] },
  ]);
});

test("skraca długą listę budynków", () => {
  const builds = [0, 1, 2, 3, 4, 5].map((place) => ({ type: "farm" as const, place, level: 2 }));
  expect(listBuilds(builds.slice(0, 1))).toBe("Farma (parcela 1), poziom 2");
  expect(listBuilds(builds)).toMatch(/parcela 3\), poziom 2 i jeszcze 3 budynki$/);
});
