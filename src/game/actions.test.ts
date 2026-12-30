import { describe, expect, test } from "vitest";
import { cancel, enqueue, reorderQueue, type ActionResult } from "./actions";
import type { GameConfig } from "./config";
import { advance, createGame } from "./engine";
import { levelAt, parallelBuilds, plotCount, storageCapacity } from "./rules";
import { castleOf, deepFreeze, moveInQueue, pick, prng, randomTarget, setLevel, testConfig, unwrap } from "./testing";
import type { BuildingType, GameState, Place } from "./types";
import { DAY, HOUR, toUnits } from "./units";

const config = testConfig();

function build(state: GameState, c: GameConfig, ...items: [Place, BuildingType][]): GameState {
  for (const [place, type] of items) ({ state } = unwrap(enqueue(state, 1, place, type, c)));
  return state;
}
const queueTypes = (state: GameState) => castleOf(state).queue.map((q) => q.type);
const errorOf = (result: ActionResult) => (result.ok ? null : result.error);

describe("dodawanie do kolejki", () => {
  test("poziom budynku nie może przekroczyć poziomu Zamku", () => {
    const state = createGame(config);
    expect(errorOf(enqueue(state, 1, 2, "farm", config))).toBe("keepTooLow");
    const planned = build(state, config, ["keep", "keep"], [2, "farm"]);
    expect(errorOf(enqueue(planned, 1, 2, "farm", config))).toBe("keepTooLow");
  });

  test("mury odblokowują parcele, także te dopiero zaplanowane", () => {
    const state = createGame(config);
    expect(errorOf(enqueue(state, 1, 5, "farm", config))).toBe("plotLocked");
    const planned = build(state, config, ["keep", "keep"], ["walls", "walls"], [6, "farm"]);
    expect(errorOf(enqueue(planned, 1, 7, "farm", config))).toBe("plotLocked");
  });

  test("odrzuca złe miejsce, zajętą parcelę, limit poziomu i nieznany zamek", () => {
    const state = createGame(config);
    const cases: [Place, BuildingType, string][] = [
      [4, "keep", "wrongPlace"],
      [4, "walls", "wrongPlace"],
      ["keep", "farm", "wrongPlace"],
      [-1, "farm", "wrongPlace"],
      [1.5, "farm", "wrongPlace"],
      [2, "house", "plotOccupied"],
    ];
    for (const [place, type, error] of cases) expect(errorOf(enqueue(state, 1, place, type, config))).toBe(error);
    expect(errorOf(enqueue(build(state, config, [4, "farm"]), 1, 4, "house", config))).toBe("plotOccupied");
    expect(errorOf(enqueue(state, 9, 4, "farm", config))).toBe("unknownCastle");

    const capped = testConfig((c) => {
      setLevel(c, "keep", 5);
      setLevel(c, "walls", 3);
    });
    expect(errorOf(enqueue(createGame(capped), 1, "walls", "walls", capped))).toBe("maxLevel");
  });
});

describe("przerywanie i anulowanie", () => {
  test("przerwana budowa zwraca 100%, a kolejka dalej może ruszyć", () => {
    const start = createGame(config);
    const building = build(start, config, [4, "farm"]);
    expect(building.resources.wood).toBe(toUnits(90));
    const { state } = advance(building, HOUR - 1, config);
    const { id } = castleOf(state).constructions[0]!;
    const result = unwrap(cancel(state, 1, id, config));
    expect(result.state.resources.wood).toBe(state.resources.wood + toUnits(10));
    expect(result.state.resources.stone).toBe(state.resources.stone + toUnits(10));
    expect(castleOf(result.state).constructions).toEqual([]);
    expect(levelAt(castleOf(advance(result.state, DAY, config).state), 4)).toBe(0);
  });

  test("zwrot ponad pojemność nie przepada, a produkcja stoi do czasu wydania nadwyżki", () => {
    const full = testConfig((c) => {
      c.start.resources = { wood: 1000, stone: 1000, food: 100, gold: 100 };
      c.buildings.farm.duration.base = 10 * DAY;
    });
    const { state } = advance(build(createGame(full), full, [4, "farm"]), 5 * DAY, full);
    expect(state.resources.wood).toBe(storageCapacity(full, state));
    const refunded = unwrap(cancel(state, 1, castleOf(state).constructions[0]!.id, full)).state;
    expect(refunded.resources.wood).toBe(toUnits(1010));
    const later = advance(refunded, 6 * DAY, full).state;
    expect(later.resources.wood).toBe(toUnits(1010));
    expect(build(later, full, [4, "house"]).resources.wood).toBe(toUnits(1000));
  });

  test("zwraca zapłacony koszt mimo zmiany balansu w trakcie budowy", () => {
    const state = build(createGame(config), config, [4, "farm"]);
    const expensive = testConfig((c) => (c.buildings.farm.cost = { wood: { base: 500, exponent: 1 } }));
    const { resources } = unwrap(cancel(state, 1, castleOf(state).constructions[0]!.id, expensive)).state;
    expect(resources).toEqual(createGame(config).resources);
  });

  test("przerwanie rozbudowy Zamku usuwa pozycje, które od niej zależały", () => {
    const state = build(
      createGame(config), config,
      ["keep", "keep"], [2, "farm"], [4, "storehouse"], ["walls", "walls"], [5, "house"],
    );
    const keep = castleOf(state).constructions[0]!;
    const result = unwrap(cancel(state, 1, keep.id, config));
    expect(result.dropped.map((q) => q.type)).toEqual(["farm", "walls", "house"]);
    expect(castleOf(result.state).constructions.map((c) => c.type)).toEqual(["storehouse"]);
    expect(castleOf(result.state).queue).toEqual([]);
  });

  test("usunięcie pozycji z kolejki nic nie zwraca i nie rusza trwającej budowy", () => {
    const state = build(createGame(config), config, ["keep", "keep"], [2, "farm"], [4, "house"]);
    const result = unwrap(cancel(state, 1, castleOf(state).queue[0]!.id, config));
    expect(result.dropped).toEqual([]);
    expect(queueTypes(result.state)).toEqual(["house"]);
    expect(result.state.resources).toEqual(state.resources);
    expect(castleOf(result.state).constructions).toEqual(castleOf(state).constructions);
  });

  test("nieznana pozycja", () => {
    const state = createGame(config);
    expect(errorOf(cancel(state, 1, 99, config))).toBe("unknownItem");
    expect(errorOf(moveInQueue(state, 1, 99, 0, config))).toBe("unknownItem");
  });
});

describe("przestawianie", () => {
  const state = build(
    createGame(config), config,
    [4, "house"], ["keep", "keep"], [2, "farm"], [4, "house"],
  );
  const [keep, farm, house] = castleOf(state).queue.map((q) => q.id) as [number, number, number];

  test("wykonalne zmienia kolejność, indeks jest przycinany", () => {
    const moved = unwrap(moveInQueue(state, 1, house, 1, config)).state;
    expect(queueTypes(moved)).toEqual(["keep", "house", "farm"]);
    expect(unwrap(moveInQueue(state, 1, farm, 99, config)).state).toEqual(moved);
  });

  test("odmawia ruchu, po którym pozycja nie mogłaby powstać", () => {
    expect(errorOf(moveInQueue(state, 1, farm, 0, config))).toBe("keepTooLow");
    expect(errorOf(moveInQueue(state, 1, keep, 2, config))).toBe("keepTooLow");
    expect(errorOf(moveInQueue(state, 1, farm, -5, config))).toBe("keepTooLow");
  });

  test("odmawia listy, która nie zawiera dokładnie całej kolejki", () => {
    for (const ids of [[keep, farm], [keep, farm, farm], [keep, farm, house, house], [keep, farm, 99]]) {
      expect(errorOf(reorderQueue(state, 1, ids, config))).toBe("unknownItem");
    }
  });

  test("przestawiona na początek tania pozycja rusza od razu", () => {
    const poor = testConfig((c) => {
      c.start.resources.gold = 0;
      c.population.goldPerHour = 0;
    });
    const waiting = build(createGame(poor), poor, ["keep", "keep"], [4, "farm"]);
    expect(castleOf(waiting).constructions).toEqual([]);
    const moved = unwrap(moveInQueue(waiting, 1, castleOf(waiting).queue[1]!.id, 0, poor)).state;
    expect(castleOf(moved).constructions.map((c) => c.type)).toEqual(["farm"]);
  });
});

function checkInvariants(state: GameState): void {
  const castle = castleOf(state);
  const keep = levelAt(castle, "keep");
  for (const amount of Object.values(state.resources)) {
    expect(Number.isSafeInteger(amount) && amount >= 0).toBe(true);
  }
  expect(Number.isSafeInteger(castle.population) && castle.population > 0).toBe(true);
  expect(castle.constructions.length).toBeLessThanOrEqual(parallelBuilds(config, castle));
  const ids = [...castle.queue, ...castle.constructions].map((q) => q.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(castle.constructions.map((c) => c.place)).size).toBe(castle.constructions.length);
  expect(new Set(castle.buildings.map((b) => b.place)).size).toBe(castle.buildings.length);
  for (const b of [...castle.buildings, ...castle.constructions]) {
    if (b.type !== "keep") expect(b.level).toBeLessThanOrEqual(keep);
    if (typeof b.place === "number") expect(b.place).toBeLessThan(plotCount(config, levelAt(castle, "walls")));
  }
}

test.each(Array.from({ length: 40 }, (_, i) => i + 1))("losowe akcje zachowują niezmienniki, seed %i", (seed) => {
  const random = prng(seed);
  let state = createGame(config);
  let sliced = state;
  let refused = 0;
  for (let i = 0; i < 80; i++) {
    deepFreeze(state);
    const castle = castleOf(state);
    const ids = [...castle.queue, ...castle.constructions].map((q) => q.id);
    const roll = random();
    let run: (s: GameState) => ActionResult;
    if (roll < 0.25) {
      const to = state.time + Math.ceil((2 * DAY) ** random());
      const middle = state.time + Math.floor(random() * (to - state.time));
      state = advance(state, to, config).state;
      sliced = advance(advance(sliced, middle, config).state, to, config).state;
      checkInvariants(state);
      expect(sliced).toEqual(state);
      continue;
    } else if (roll < 0.75 || ids.length === 0) {
      const { place, type } = randomTarget(random);
      run = (s) => enqueue(s, 1, place, type, config);
    } else if (roll < 0.9) {
      const [id, to] = [pick(random, ids), Math.floor(random() * 10) - 1];
      run = (s) => moveInQueue(s, 1, id, to, config);
    } else {
      const id = pick(random, ids);
      run = (s) => cancel(s, 1, id, config);
    }
    const result = run(state);
    expect(run(sliced)).toEqual(result);
    if (result.ok) state = sliced = result.state;
    else refused += 1;
    checkInvariants(state);
  }
  expect(refused).toBeLessThan(80);

  // Kolejka musi się kiedyś opróżnić i zbudować dokładnie to, co obiecała.
  const levels = (s: GameState) => castleOf(s).buildings.reduce((sum, b) => sum + b.level, 0);
  const waiting = castleOf(state).queue.length + castleOf(state).constructions.length;
  const end = advance(state, state.time + 3 * 365 * DAY, config).state;
  expect(castleOf(end).queue).toEqual([]);
  expect(castleOf(end).constructions).toEqual([]);
  expect(levels(end)).toBe(levels(state) + waiting);
});
