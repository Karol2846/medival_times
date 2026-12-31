import { expect, test } from "vitest";
import type { GameView } from "../../app/types";
import { demolish, enqueue } from "../../game/actions";
import type { GameConfig } from "../../game/config";
import { createGame } from "../../game/engine";
import { castleOf, setLevel, testConfig, unwrap } from "../../game/testing";
import type { GameState } from "../../game/types";
import { demolishQuestion, demolishWarning, interruptQuestion } from "./demolition";

const config = testConfig((c) => {
  setLevel(c, "keep", 5);
  c.start.population = 15;
  c.start.buildings.push({ place: 4, type: "farm", level: 3 }, { place: 5, type: "house", level: 1 });
  c.plots.initial = 7;
});
const viewOf = (state: GameState, c: GameConfig = config): GameView => ({
  config: c, state, castleId: 1, hungerAt: null, plan: new Map(), report: null, problem: null,
});
const start = createGame(config);

test("mówi o czasie, zwrocie i usuwanych pozycjach", () => {
  expect(demolishQuestion(viewOf(start), 4)).toBe(
    "Zburzyć cały budynek: Farma, poziom 3? Burzenie potrwa 18 min. Potem wróci 50% kosztu wszystkich poziomów: drewno 30, kamień 30.",
  );
  const withUpgrades = (c: GameConfig) => {
    let state = unwrap(enqueue(start, 1, "keep", "keep", c)).state;
    for (let i = 0; i < 2; i++) state = unwrap(enqueue(state, 1, 4, "farm", c)).state;
    return viewOf(state, c);
  };
  const single = { ...config, parallelBuilds: [{ keepLevel: 1, builds: 1 }] };
  expect(demolishQuestion(withUpgrades(single), 4)).toMatch(/Z kolejki wypadną też 2 pozycje\.$/);
  // Przy dwóch równoległych budowach farma już się ulepsza, więc burzyć nie wolno.
  expect(demolishQuestion(withUpgrades(config), 4)).toBeNull();
});

test("przy domu uprzedza o mieszkańcach, także gdy dziś wszyscy by się zmieścili", () => {
  const empty = structuredClone(start);
  castleOf(empty).population = 0;
  expect(demolishQuestion(viewOf(empty), 5)).toContain("odejdą");
  expect(demolishQuestion(viewOf(empty), 4)).not.toContain("odejdą");
});

test("przed zburzeniem ostatniej farmy albo domu gra ostrzega, a przy przedostatnich nie", () => {
  const warnings = (state: GameState, ...places: number[]) => places.map((p) => demolishWarning(viewOf(state), p));
  expect(warnings(start, 2, 3, 4, 5)).toEqual([null, null, null, null]);
  // Budynki, które już się burzą, nie liczą się jako pozostałe.
  const farmGoes = unwrap(demolish(start, 1, 4, config)).state;
  expect(warnings(farmGoes, 2, 3)).toEqual(["To ostatnia farma. Gdy skończy się żywność, zacznie się głód.", null]);
  const bothGo = unwrap(demolish(farmGoes, 1, 5, config)).state;
  expect(warnings(bothGo, 3)).toEqual(["To ostatni dom. Bez mieszkańców nie będzie złota."]);
});

test("o przerwanie burzenia pyta tylko, gdy coś wypadnie z kolejki", () => {
  const { state } = unwrap(demolish(start, 1, 4, config));
  const [demolition] = castleOf(state).demolitions;
  expect(interruptQuestion(viewOf(state), demolition!)).toBeNull();
  const planned = unwrap(enqueue(state, 1, 4, "storehouse", config)).state;
  expect(interruptQuestion(viewOf(planned), demolition!)).toMatch(/Z kolejki wypadnie też 1 pozycja\.$/);
  const sameType = unwrap(enqueue(state, 1, 4, "farm", config)).state;
  expect(interruptQuestion(viewOf(sameType), demolition!)).toMatch(/Z kolejki wypadnie też 1 pozycja\.$/);
});
