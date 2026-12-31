import { describe, expect, test } from "vitest";
import { cancel, demolish, enqueue, reorderQueue, type ActionResult } from "./actions";
import type { GameConfig } from "./config";
import { advance, createGame } from "./engine";
import { demolishProblem, levelAt, parallelBuilds, plotCount, populationLimit, storageCapacity } from "./rules";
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
    const result = unwrap(cancel(state, 1, [id], config));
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
    const refunded = unwrap(cancel(state, 1, [castleOf(state).constructions[0]!.id], full)).state;
    expect(refunded.resources.wood).toBe(toUnits(1010));
    const later = advance(refunded, 6 * DAY, full).state;
    expect(later.resources.wood).toBe(toUnits(1010));
    expect(build(later, full, [4, "house"]).resources.wood).toBe(toUnits(1000));
  });

  test("zwraca zapłacony koszt mimo zmiany balansu w trakcie budowy", () => {
    const state = build(createGame(config), config, [4, "farm"]);
    const expensive = testConfig((c) => (c.buildings.farm.cost = { wood: { base: 500, exponent: 1 } }));
    const { resources } = unwrap(cancel(state, 1, [castleOf(state).constructions[0]!.id], expensive)).state;
    expect(resources).toEqual(createGame(config).resources);
  });

  test("przerwanie rozbudowy Zamku usuwa pozycje, które od niej zależały", () => {
    const state = build(
      createGame(config), config,
      ["keep", "keep"], [2, "farm"], [4, "storehouse"], ["walls", "walls"], [5, "house"],
    );
    const keep = castleOf(state).constructions[0]!;
    const result = unwrap(cancel(state, 1, [keep.id], config));
    expect(result.dropped.map((q) => q.type)).toEqual(["farm", "walls", "house"]);
    expect(castleOf(result.state).constructions.map((c) => c.type)).toEqual(["storehouse"]);
    expect(castleOf(result.state).queue).toEqual([]);
  });

  test("usunięcie pozycji z kolejki nic nie zwraca i nie rusza trwającej budowy", () => {
    const state = build(createGame(config), config, ["keep", "keep"], [2, "farm"], [4, "house"]);
    const result = unwrap(cancel(state, 1, [castleOf(state).queue[0]!.id], config));
    expect(result.dropped).toEqual([]);
    expect(queueTypes(result.state)).toEqual(["house"]);
    expect(result.state.resources).toEqual(state.resources);
    expect(castleOf(result.state).constructions).toEqual(castleOf(state).constructions);
  });

  test("część kosztu, która wraca, pochodzi z configu", () => {
    const half = testConfig((c) => (c.cancelRefundShare = 0.5));
    const state = build(createGame(half), half, [4, "farm"]);
    const { resources } = unwrap(cancel(state, 1, [castleOf(state).constructions[0]!.id], half)).state;
    expect(resources.wood).toBe(toUnits(95));
  });

  test("usuwa kilka pozycji naraz, a w dropped podaje tylko te, o które nikt nie prosił", () => {
    const state = build(createGame(config), config, ["keep", "keep"], [2, "farm"], ["walls", "walls"], [4, "house"]);
    const [keep] = castleOf(state).constructions;
    const [farm, walls] = castleOf(state).queue;
    const result = unwrap(cancel(state, 1, [keep!.id, farm!.id, 999], config));
    // Mury potrzebują Zamku 2, a dom może stanąć i bez niego.
    expect(result.dropped).toEqual([walls]);
    expect(castleOf(result.state).constructions.map((c) => c.type)).toEqual(["house"]);
  });

  test("nieznana pozycja", () => {
    const state = createGame(config);
    expect(errorOf(cancel(state, 1, [99], config))).toBe("unknownItem");
    expect(errorOf(moveInQueue(state, 1, 99, 0, config))).toBe("unknownItem");
  });
});

describe("burzenie", () => {
  /** Druga farma na poziomie 3 i drugi dom na wolnych parcelach. */
  const rich = testConfig((c) => {
    setLevel(c, "keep", 5);
    c.start.resources = { wood: 900, stone: 900, food: 500, gold: 500 };
    c.start.population = 15;
    c.start.buildings.push({ place: 4, type: "farm", level: 3 }, { place: 5, type: "house", level: 1 });
    c.plots.initial = 7;
  });
  const start = deepFreeze(createGame(rich));
  const DURATION = 0.3 * HOUR; // 10% z 3 h

  test("rusza od razu, a zwrot i wolna parcela przychodzą dopiero na końcu", () => {
    const { state, dropped } = unwrap(demolish(start, 1, 4, rich));
    expect(dropped).toEqual([]);
    expect(state.resources).toEqual(start.resources);
    // Poziomy 1-3 kosztowały po 10 + 20 + 30.
    const refund = { wood: toUnits(30), stone: toUnits(30), food: 0, gold: 0 };
    expect(castleOf(state).demolitions).toEqual([
      { id: start.nextId, place: 4, type: "farm", level: 3, startedAt: 0, endsAt: DURATION, refund },
    ]);
    const before = advance(state, DURATION - 1, rich).state;
    expect(before.resources).toEqual(advance(start, DURATION - 1, rich).state.resources);
    expect(levelAt(castleOf(before), 4)).toBe(3);

    const after = advance(state, DURATION, rich);
    expect(after.events).toEqual([
      { kind: "demolished", time: DURATION, castleId: 1, type: "farm", place: 4, level: 3, refund },
    ]);
    expect(castleOf(after.state)).toMatchObject({ demolitions: [] });
    expect(levelAt(castleOf(after.state), 4)).toBe(0);
    const undisturbed = advance(start, DURATION, rich).state.resources;
    expect(after.state.resources).toEqual({ ...undisturbed, wood: undisturbed.wood + refund.wood, stone: undisturbed.stone + refund.stone });
  });

  test("zmiana balansu nie rusza zwrotu ani czasu", () => {
    const { state } = unwrap(demolish(start, 1, 4, rich));
    const changed = { ...rich, demolition: { refundShare: 0.9, durationShare: 0.9 } };
    expect(advance(state, HOUR, changed).state.resources).toEqual(advance(state, HOUR, rich).state.resources);
  });

  test("zwrot ponad pojemność nie przepada", () => {
    const full = testConfig((c) => {
      c.start.resources.wood = 1000;
      c.start.buildings.push({ place: 4, type: "farm", level: 1 });
    });
    const { state } = unwrap(demolish(createGame(full), 1, 4, full));
    expect(advance(state, DAY, full).state.resources.wood).toBe(toUnits(1005));
  });

  test("nie zajmuje miejsca wśród równoległych budów", () => {
    const single = { ...rich, parallelBuilds: [{ keepLevel: 1, builds: 1 }] };
    const { state } = unwrap(demolish(createGame(single), 1, 4, single));
    const next = build(state, single, [2, "farm"]);
    expect(castleOf(next).constructions).toHaveLength(1);
    expect(castleOf(next).demolitions).toHaveLength(1);
  });

  test("blokady: stałe budynki, puste miejsce, ulepszany i już burzony", () => {
    const errors = (state: GameState, ...places: Place[]) => places.map((p) => errorOf(demolish(state, 1, p, rich)));
    expect(errors(start, "keep", "walls", 6)).toEqual(["permanent", "permanent", "nothingToDemolish"]);
    expect(errorOf(demolish(start, 9, 4, rich))).toBe("unknownCastle");
    expect(errors(build(start, rich, [4, "farm"]), 4)).toEqual(["beingUpgraded"]);

    expect(errors(unwrap(demolish(start, 1, 4, rich)).state, 4)).toEqual(["alreadyDemolishing"]);
  });

  test("ostatniej chaty drwala i ostatniego kamieniarza nie można zburzyć", () => {
    const errors = (state: GameState, ...places: Place[]) => places.map((p) => errorOf(demolish(state, 1, p, rich)));
    expect(errors(start, 0, 1)).toEqual(["lastOfType", "lastOfType"]);
    // Druga chata dopiero w budowie jeszcze niczego nie daje.
    const second = build(start, rich, [6, "woodcutter"]);
    expect(errors(second, 0)).toEqual(["lastOfType"]);
    const ready = advance(second, DAY, rich).state;
    expect(errors(ready, 0)).toEqual([null]);
    // Burzona jeszcze stoi, ale już się nie liczy.
    expect(errors(unwrap(demolish(ready, 1, 6, rich)).state, 0)).toEqual(["lastOfType"]);
  });

  test("ostatnią farmę i ostatni dom można zburzyć", () => {
    let state = start as GameState;
    for (const place of [2, 3, 4, 5]) ({ state } = unwrap(demolish(state, 1, place, rich)));
    const empty = advance(state, DAY, rich).state;
    expect(castleOf(empty).buildings.map((b) => b.type)).toEqual(["keep", "walls", "woodcutter", "quarry"]);
    expect(castleOf(empty)).toMatchObject({ population: 0, populationChange: null });
    expect(empty.hungry).toBe(false);
    // Nowy dom i farma znów przyciągają ludzi.
    const rebuilt = advance(build(empty, rich, [2, "farm"], [3, "house"]), 3 * DAY, rich).state;
    expect(castleOf(rebuilt).population).toBe(10);
  });

  test("ostatni magazyn wolno zburzyć", () => {
    const c = testConfig((x) => x.start.buildings.push({ place: 4, type: "storehouse", level: 1 }));
    expect(demolish(createGame(c), 1, 4, c).ok).toBe(true);
  });

  test("usuwa z kolejki dalsze poziomy tego budynku, a resztę zostawia", () => {
    const state = build(start, rich, ["keep", "keep"], [2, "farm"], [4, "farm"], [3, "house"], [4, "farm"]);
    const [first, , second] = castleOf(state).queue;
    const result = unwrap(demolish(state, 1, 4, rich));
    expect(result.dropped).toEqual([first, second]);
    expect(queueTypes(result.state)).toEqual(["house"]);
  });

  test("nowy budynek na burzonej parceli czeka w kolejce, także gdy jest tego samego rodzaju", () => {
    for (const type of ["storehouse", "farm"] as const) {
      const state = build(unwrap(demolish(start, 1, 4, rich)).state, rich, [4, type]);
      expect(castleOf(state).constructions).toEqual([]);
      expect(castleOf(advance(state, DURATION - 1, rich).state).queue).toHaveLength(1);
      const { constructions } = castleOf(advance(state, DURATION, rich).state);
      expect(constructions).toMatchObject([{ place: 4, type, level: 1, startedAt: DURATION }]);
    }
  });

  test("przerwanie niczego nie zwraca i usuwa to, co miało stanąć w tym miejscu", () => {
    const state = build(unwrap(demolish(start, 1, 4, rich)).state, rich, [4, "storehouse"], [2, "farm"]);
    const result = unwrap(cancel(state, 1, [castleOf(state).demolitions[0]!.id], rich));
    expect(result.dropped.map((q) => q.type)).toEqual(["storehouse"]);
    expect(castleOf(result.state).demolitions).toEqual([]);
    // Zablokowana farma rusza od razu, więc ubywa tylko jej koszt.
    expect(result.state.resources.wood).toBe(state.resources.wood - toUnits(20));
    expect(levelAt(castleOf(advance(result.state, DAY, rich).state), 4)).toBe(3);
  });

  test("przerwanie burzenia usuwa z kolejki nowy budynek tego samego typu, a stary zostaje na swoim poziomie", () => {
    const state = build(unwrap(demolish(start, 1, 4, rich)).state, rich, [4, "farm"], [4, "farm"]);
    const planned = castleOf(state).queue;
    expect(planned).toHaveLength(2);
    const result = unwrap(cancel(state, 1, [castleOf(state).demolitions[0]!.id], rich));
    expect(result.dropped).toEqual(planned);
    expect(castleOf(result.state)).toMatchObject({ queue: [], constructions: [], demolitions: [] });
    expect(levelAt(castleOf(advance(result.state, DAY, rich).state), 4)).toBe(3);
  });

  test("przerwanie burzenia nie rusza kolejki innych parceli", () => {
    // Bez surowców nic nie rusza, więc cała reszta zostaje w kolejce.
    const poor = structuredClone(start) as GameState;
    for (const r of ["wood", "stone", "gold"] as const) poor.resources[r] = 0;
    const razing = unwrap(demolish(poor, 1, 4, rich)).state;
    const both = unwrap(demolish(razing, 1, 5, rich)).state;
    const state = build(both, rich, [2, "farm"], [4, "farm"], [5, "house"], [3, "house"]);
    const [farm, dropped, onOtherDemolition, house] = castleOf(state).queue;
    const result = unwrap(cancel(state, 1, [castleOf(state).demolitions[0]!.id], rich));
    expect(result.dropped).toEqual([dropped]);
    expect(castleOf(result.state).queue).toEqual([farm, onOtherDemolition, house]);
    expect(castleOf(result.state).demolitions).toMatchObject([{ place: 5 }]);
  });

  test("po zburzeniu domu mieszkańcy ponad limit odchodzą od razu", () => {
    const { state } = unwrap(demolish(start, 1, 5, rich));
    const end = castleOf(state).demolitions[0]!.endsAt;
    expect(castleOf(advance(state, end - 1, rich).state).population).toBe(15);
    expect(castleOf(advance(state, end, rich).state)).toMatchObject({ population: 10, populationChange: null });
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
  expect(Number.isSafeInteger(castle.population) && castle.population >= 0).toBe(true);
  expect(castle.constructions.length).toBeLessThanOrEqual(parallelBuilds(config, levelAt(castle, "keep")));
  const ids = [...castle.queue, ...castle.constructions, ...castle.demolitions].map((q) => q.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(castle.constructions.map((c) => c.place)).size).toBe(castle.constructions.length);
  expect(castle.population).toBeLessThanOrEqual(populationLimit(config, castle));
  for (const { place } of castle.demolitions) expect(demolishProblem(castle, place)).toBe("alreadyDemolishing");
  for (const type of ["woodcutter", "quarry"]) {
    const staying = castle.buildings.filter((b) => b.type === type && !castle.demolitions.some((d) => d.place === b.place));
    expect(staying.length).toBeGreaterThan(0);
  }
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
    const ids = [...castle.queue, ...castle.constructions, ...castle.demolitions].map((q) => q.id);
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
    } else if (roll < 0.7 || ids.length === 0) {
      const { place, type } = randomTarget(random);
      run = (s) => enqueue(s, 1, place, type, config);
    } else if (roll < 0.8) {
      const { place } = pick(random, castle.buildings);
      run = (s) => demolish(s, 1, place, config);
    } else if (roll < 0.9) {
      const [id, to] = [pick(random, ids), Math.floor(random() * 10) - 1];
      run = (s) => moveInQueue(s, 1, id, to, config);
    } else {
      const id = pick(random, ids);
      run = (s) => cancel(s, 1, [id], config);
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
  const demolished = castleOf(state).demolitions.reduce((sum, d) => sum + d.level, 0);
  expect(castleOf(end).demolitions).toEqual([]);
  expect(levels(end)).toBe(levels(state) + waiting - demolished);
});
