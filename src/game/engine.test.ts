import { describe, expect, test } from "vitest";
import { enqueue } from "./actions";
import { defaultConfig, type Curve, type GameConfig } from "./config";
import { advance, createGame } from "./engine";
import { storageCapacity } from "./rules";
import {
  advanceInSteps,
  castleOf,
  deepFreeze,
  demolishAll,
  fillQueue,
  linear,
  prng,
  queued,
  setLevel,
  testConfig,
  unwrap,
} from "./testing";
import { RESOURCES, type Amounts, type BuildingType, type GameEvent, type GameState, type Outcome } from "./types";
import { DAY, HOUR, MINUTE, toItems, toUnits } from "./units";

const WEEK = 7 * DAY;
const kinds = (events: GameEvent[]) => new Set(events.map((e) => e.kind));

interface Scenario {
  name: string;
  config: GameConfig;
  state: GameState;
  /** Pilnuje, żeby scenariusz naprawdę zawierał sytuację z nazwy. */
  check: (outcome: Outcome, start: GameState) => void;
}

const crowded = testConfig((c) => {
  setLevel(c, "keep", 5);
  setLevel(c, 3, 5);
  c.start.resources.food = 900;
});
const expensive = testConfig((c) => {
  for (const { cost } of Object.values(c.buildings)) cost.wood = cost.stone = linear(60);
});
const parallel = testConfig((c) => {
  setLevel(c, "keep", 3);
  c.start.resources = { wood: 900, stone: 900, food: 900, gold: 900 };
});

function twoCastles(config: GameConfig): GameState {
  const state = createGame(config);
  state.castles.push({ ...structuredClone(castleOf(state)), id: 2, population: 3 });
  state.nextId = 3;
  return fillQueue(state, config, prng(5), 60);
}

const plain = testConfig();
const crowdedPlots = testConfig((c) => {
  setLevel(c, "keep", 3);
  c.start.population = 40;
  c.start.buildings.push(
    { place: 4, type: "house", level: 3 },
    { place: 5, type: "farm", level: 3 },
    { place: 6, type: "storehouse", level: 2 },
  );
  c.plots.initial = 8;
});
const scenarios: Scenario[] = [
  {
    name: "długa kolejka czekająca na surowce",
    config: expensive,
    state: queued(expensive, 1, 200),
    check: ({ state, events }, start) => {
      expect(castleOf(start).queue.length).toBeGreaterThan(20);
      expect(castleOf(state).queue.length).toBeGreaterThan(0);
      expect(events.filter((e) => e.kind === "buildFinished").length).toBeGreaterThan(5);
    },
  },
  {
    name: "pełny magazyn",
    config: plain,
    state: createGame(plain),
    check: ({ state, events }) => {
      expect(kinds(events)).toContain("storageFull");
      expect(state.resources.wood).toBe(storageCapacity(plain, state));
    },
  },
  {
    name: "głód po przeludnieniu",
    config: crowded,
    state: createGame(crowded),
    check: ({ events }) => expect(kinds(events)).toEqual(new Set(["hungerStarted", "hungerEnded"])),
  },
  {
    name: "wzrost ludności dzięki nowym domom",
    config: plain,
    state: ["keep", "house", "farm"].reduce(
      (s, type) =>
        unwrap(
          enqueue(s, 1, type === "keep" ? "keep" : type === "house" ? 3 : 2, type as BuildingType, plain),
        ).state,
      createGame(plain),
    ),
    check: ({ state }) => expect(castleOf(state).population).toBe(20),
  },
  {
    name: "równoległe budowy",
    config: parallel,
    state: fillQueue(
      unwrap(enqueue(unwrap(enqueue(createGame(parallel), 1, 2, "farm", parallel)).state, 1, 0, "woodcutter", parallel))
        .state,
      parallel,
      prng(3),
      200,
    ),
    check: (_, start) => expect(castleOf(start).constructions).toHaveLength(2),
  },
  {
    name: "dwa zamki ze wspólnym magazynem",
    config: plain,
    state: twoCastles(plain),
    check: ({ events }) =>
      expect(new Set(events.flatMap((e) => (e.kind === "buildFinished" ? [e.castleId] : [])))).toEqual(
        new Set([1, 2]),
      ),
  },
  {
    name: "burzenie z odbudową na tych samych parcelach",
    config: crowdedPlots,
    state: fillQueue(demolishAll(createGame(crowdedPlots), crowdedPlots), crowdedPlots, prng(8), 60),
    check: ({ state, events }, start) => {
      expect(castleOf(start).demolitions.length).toBe(3);
      expect(events.filter((e) => e.kind === "demolished")).toHaveLength(3);
      const rebuilt = castleOf(start).demolitions.filter(({ place }) => castleOf(state).buildings.some((b) => b.place === place));
      expect(rebuilt.length).toBeGreaterThan(0);
    },
  },
  {
    name: "prawdziwy config gry",
    config: defaultConfig,
    state: queued(defaultConfig, 7, 200),
    check: ({ events }) => expect(kinds(events)).toContain("buildFinished"),
  },
];

describe.each(scenarios)("tydzień offline = tydzień z otwartą grą: $name", ({ config, state, check }) => {
  const start = deepFreeze(state);
  const offline = advance(start, WEEK, config);

  test("scenariusz zawiera opisaną sytuację", () => check(offline, start));

  test("stałe kroki po 7 minut", () => {
    expect(advanceInSteps(start, WEEK, config, () => 7 * MINUTE)).toEqual(offline);
  });

  test.each([1, 2, 3, 4, 5])("losowe kroki, seed %i", (seed) => {
    const random = prng(seed);
    // Rozkład od pojedynczych ms do wielu godzin.
    const step = () => Math.ceil((12 * HOUR) ** random());
    expect(advanceInSteps(start, WEEK, config, step)).toEqual(offline);
  });

  test("cięcie tuż przed, w chwili i tuż po każdym zdarzeniu", () => {
    const cuts = [...new Set(offline.events.flatMap((e) => [e.time - 1, e.time, e.time + 1]))]
      .filter((t) => t > start.time && t < WEEK)
      .sort((a, b) => a - b);
    const whole: Outcome = { state: start, events: [] };
    for (const t of [...cuts, WEEK]) {
      const part = advance(whole.state, t, config);
      whole.state = part.state;
      whole.events.push(...part.events);
    }
    expect(whole).toEqual(offline);
  });

  test("zdarzenia są chronologiczne i mieszczą się w przedziale", () => {
    const times = offline.events.map((e) => e.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.every((t) => t >= start.time && t <= WEEK)).toBe(true);
  });
});

/**
 * Niezależna symulacja co 1 ms, napisana z zasad gry: dolicz surowce, zakończ budowy, zmień ludność,
 * rozpocznij budowy, sprawdź głód. Bez szukania „następnego zdarzenia”, tylko jeden zamek.
 */
function naive(config: GameConfig, start: GameState, until: number): Outcome {
  const state = structuredClone(start);
  const castle = castleOf(state);
  const events: GameEvent[] = [];
  const pop = config.population;
  const curve = (c: Curve | undefined, level: number) => (c ? Math.round(c.base * level ** c.exponent) : 0);
  const total = (type: BuildingType, c: Curve) => {
    let sum = 0;
    for (const b of castle.buildings) if (b.type === type) sum += curve(c, b.level);
    return sum;
  };
  const level = (place: unknown) => castle.buildings.find((b) => b.place === place)?.level ?? 0;
  const interval = (trend: "growing" | "shrinking") => pop.change[trend].interval;

  let trend = castle.populationChange?.trend ?? null;
  let since = castle.populationChange ? castle.populationChange.at - interval(castle.populationChange.trend) : 0;

  const goal = () => {
    const limit = total("house", config.housing);
    const farms = total("farm", config.production.farm);
    const fed = Math.floor(farms / pop.foodPerHour);
    const eaten = castle.population * pop.foodPerHour;
    if (state.resources.food === 0 && eaten > farms) return Math.max(fed, Math.ceil(limit * pop.minShare));
    return state.resources.food >= eaten * pop.reserveHours * HOUR ? limit : Math.min(limit, fed);
  };
  const direction = () => {
    const eaten = castle.population * pop.foodPerHour;
    const hungry = state.resources.food === 0 && eaten > total("farm", config.production.farm);
    if (hungry) return castle.population > goal() ? "shrinking" : null;
    return castle.population < goal() ? "growing" : null;
  };

  for (let t = start.time + 1; t <= until; t++) {
    const capacity = toUnits(total("keep", config.storage.keep) + total("storehouse", config.storage.storehouse));
    const rates: Amounts = {
      wood: total("woodcutter", config.production.woodcutter),
      stone: total("quarry", config.production.quarry),
      food: total("farm", config.production.farm) - castle.population * pop.foodPerHour,
      gold: castle.population * pop.goldPerHour,
    };
    for (const r of RESOURCES) {
      const have = state.resources[r];
      if (rates[r] > 0 && have >= capacity) continue;
      state.resources[r] = Math.max(0, Math.min(rates[r] > 0 ? capacity : Infinity, have + rates[r]));
      if (rates[r] > 0 && state.resources[r] === capacity) events.push({ kind: "storageFull", time: t, resource: r });
    }

    for (const c of castle.constructions.filter((x) => x.endsAt === t).sort((a, b) => a.id - b.id)) {
      const existing = castle.buildings.find((b) => b.place === c.place);
      if (existing) existing.level = c.level;
      else castle.buildings.push({ place: c.place, type: c.type, level: c.level });
      castle.constructions = castle.constructions.filter((x) => x !== c);
      events.push({ kind: "buildFinished", time: t, castleId: 1, type: c.type, place: c.place, level: c.level });
    }

    const razed = castle.demolitions.filter((x) => x.endsAt === t).sort((a, b) => a.id - b.id);
    if (razed.length > 0) {
      const room = () => toUnits(total("keep", config.storage.keep) + total("storehouse", config.storage.storehouse));
      const notFull = RESOURCES.filter((r) => state.resources[r] < room());
      for (const d of razed) {
        castle.buildings = castle.buildings.filter((b) => b.place !== d.place);
        castle.demolitions = castle.demolitions.filter((x) => x !== d);
        for (const r of RESOURCES) state.resources[r] += d.refund[r];
        castle.population = Math.min(castle.population, Math.max(total("house", config.housing), d.type === "house" ? 0 : Infinity));
        events.push({ kind: "demolished", time: t, castleId: 1, type: d.type, place: d.place, level: d.level, refund: d.refund });
      }
      for (const r of notFull) {
        const produces = {
          wood: total("woodcutter", config.production.woodcutter) > 0,
          stone: total("quarry", config.production.quarry) > 0,
          food: total("farm", config.production.farm) > castle.population * pop.foodPerHour,
          gold: castle.population > 0,
        }[r];
        if (produces && state.resources[r] >= room()) events.push({ kind: "storageFull", time: t, resource: r });
      }
    }

    if (trend && t === since + interval(trend)) {
      if (direction() === trend) {
        const limit = total("house", config.housing);
        const share = pop.change[trend].share;
        const step = Math.max(1, Math.ceil(limit * share));
        const gap = Math.abs(goal() - castle.population);
        castle.population += (trend === "growing" ? 1 : -1) * Math.min(step, gap);
      }
      trend = null;
    }

    for (let item = castle.queue[0]; item; item = castle.queue[0]) {
      const place = item.place;
      const keep = level("keep");
      const slots = Math.max(...config.parallelBuilds.filter((p) => p.keepLevel <= keep).map((p) => p.builds));
      const next = level(place) + 1;
      const plots = Math.min(
        config.plots.max,
        config.plots.initial + (level("walls") - 1) * config.plots.perWallLevel,
      );
      if (castle.constructions.length >= slots) break;
      if (castle.constructions.some((c) => c.place === place)) break;
      if (castle.demolitions.some((d) => d.place === place)) break;
      if (item.type !== "keep" && next > keep) break;
      if (typeof place === "number" && place >= plots) break;
      const { cost, duration } = config.buildings[item.type];
      const paid: Amounts = {
        wood: toUnits(curve(cost.wood, next)),
        stone: toUnits(curve(cost.stone, next)),
        food: 0,
        gold: toUnits(curve(cost.gold, next)),
      };
      if (RESOURCES.some((r) => state.resources[r] < paid[r])) break;
      for (const r of RESOURCES) state.resources[r] -= paid[r];
      castle.queue.shift();
      castle.constructions.push({ ...item, level: next, startedAt: t, endsAt: t + curve(duration, next), paid });
      events.push({ kind: "buildStarted", time: t, castleId: 1, type: item.type, place, level: next, paid });
    }

    const hungry =
      state.resources.food === 0 &&
      castle.population * pop.foodPerHour > total("farm", config.production.farm);
    if (hungry !== state.hungry) events.push({ kind: hungry ? "hungerStarted" : "hungerEnded", time: t });
    state.hungry = hungry;

    const now = direction();
    if (now !== trend) since = t;
    trend = now;
  }
  state.time = until;
  castle.populationChange = trend && { trend, at: since + interval(trend) };
  return { state, events };
}

/** Wszystko dzieje się w setkach ms, a tempo jest losowe i niepodzielne, żeby trafiać w zaokrąglenia. */
function fastConfig(seed: number): GameConfig {
  const random = prng(seed);
  const between = (min: number, max: number) => Math.floor(min + random() * (max - min));
  return testConfig((c) => {
    for (const type of Object.keys(c.buildings) as BuildingType[]) {
      c.buildings[type] = {
        cost: { wood: linear(1), stone: linear(1), ...(type === "house" ? { gold: linear(1) } : {}) },
        duration: { base: between(20, 200), exponent: 1.3 },
        maxLevel: type === "walls" ? 3 : 6,
      };
    }
    c.production = {
      woodcutter: linear(between(9_000, 30_000)),
      quarry: linear(between(9_000, 30_000)),
      farm: linear(between(2_500, 5_000)),
    };
    c.storage = { keep: linear(8), storehouse: linear(5) };
    c.housing = { base: 7, exponent: 1.3 };
    c.population = {
      foodPerHour: 800,
      goldPerHour: between(700, 1500),
      change: {
        growing: { interval: between(30, 150), share: 0.15 },
        shrinking: { interval: between(30, 150), share: 0.35 },
      },
      minShare: 0.3,
      reserveHours: 1 / 1024,
    };
    c.start.resources = { wood: 5, stone: 5, food: between(0, 8), gold: 3 };
    c.start.population = 7;
  });
}

describe("zgodność z naiwną symulacją co 1 ms", () => {
  const seen = new Set<string>();
  let evicted = 0;
  test.each(Array.from({ length: 24 }, (_, i) => i + 1))("losowa gra %i", (seed) => {
    const config = fastConfig(seed);
    const start = queued(config, seed, 12 * (seed % 6));
    if (seed % 4 === 0) start.resources.wood = 3 * storageCapacity(config, start);
    const expected = naive(config, start, 8_000);
    expect(advance(start, 8_000, config)).toEqual(expected);
    for (const until of [500, 1_500, 3_000]) {
      expect(advance(start, until, config)).toEqual(naive(config, start, until));
    }
    expected.events.forEach((e) => seen.add(e.kind));
  });

  test.each(Array.from({ length: 24 }, (_, i) => i + 1))("losowa gra z burzeniem %i", (seed) => {
    const config = fastConfig(seed);
    const grown = advance(queued(config, seed, 80), 4_000 + 150 * seed, config).state;
    const start = fillQueue(demolishAll(grown, config), config, prng(seed), 40);
    for (const later of [10, 60, 500, 4_000]) {
      const expected = naive(config, start, start.time + later);
      expect(advance(start, start.time + later, config)).toEqual(expected);
      expected.events.forEach((e) => seen.add(e.kind));
      if (later === 10 && castleOf(expected.state).population < castleOf(start).population) evicted += 1;
    }
  });

  // Bez tego porównanie mogłoby po cichu omijać np. głód.
  test("losowe gry objęły wszystkie rodzaje zdarzeń", () => {
    expect([...seen].sort()).toEqual(["buildFinished", "buildStarted", "demolished", "hungerEnded", "hungerStarted", "storageFull"]);
    expect(evicted).toBeGreaterThan(0);
  });
});

describe("kolejka i surowce", () => {
  const poor = testConfig((c) => {
    c.start.resources = { wood: 0, stone: 30, food: 100, gold: 100 };
  });

  test("koszt schodzi przy starcie budowy, a nie przy dodaniu do kolejki", () => {
    const { state } = unwrap(enqueue(createGame(poor), 1, 4, "farm", poor));
    expect(state.resources.stone).toBe(toUnits(30));
    expect(castleOf(state).queue).toHaveLength(1);

    const before = advance(state, HOUR - 1, poor);
    expect(before.events).toEqual([]);
    const { state: after, events } = advance(state, HOUR, poor);
    expect(events.map((e) => [e.kind, e.time])).toEqual([["buildStarted", HOUR]]);
    expect(after.resources).toMatchObject({ wood: 0, stone: toUnits(30) });
    expect(castleOf(after).constructions[0]).toMatchObject({ startedAt: HOUR, endsAt: 2 * HOUR, level: 1 });
  });

  test("tańsza pozycja nie przeskakuje czekającej, mimo wolnego miejsca na budowę", () => {
    const config = testConfig((c) => {
      setLevel(c, "keep", 3);
      c.buildings.storehouse.cost = { wood: linear(100) };
      c.buildings.farm.cost = { stone: linear(1) };
      c.start.resources.wood = 0;
    });
    let { state } = unwrap(enqueue(createGame(config), 1, 4, "storehouse", config));
    ({ state } = unwrap(enqueue(state, 1, 2, "farm", config)));
    const waiting = advance(state, 10 * HOUR - 1, config);
    expect(waiting.events).toEqual([]);
    const { events } = advance(state, 10 * HOUR, config);
    expect(events.map((e) => e.kind === "buildStarted" && e.type)).toEqual(["storehouse", "farm"]);
  });

  test("dwa poziomy tego samego budynku nie budują się równolegle", () => {
    let state = createGame(parallel);
    for (let i = 0; i < 2; i++) ({ state } = unwrap(enqueue(state, 1, 2, "farm", parallel)));
    expect(castleOf(state).constructions).toHaveLength(1);
    const { events } = advance(state, 5 * HOUR, parallel);
    const builds = events.filter((e) => e.kind !== "storageFull");
    expect(builds.map((e) => [e.kind, e.time / HOUR])).toEqual([
      ["buildFinished", 2],
      ["buildStarted", 2],
      ["buildFinished", 5],
    ]);
  });

  test("ukończony Zamek od razu pozwala na drugą równoległą budowę", () => {
    const config = testConfig((c) => {
      setLevel(c, "keep", 2);
      c.start.resources = { wood: 900, stone: 900, food: 900, gold: 900 };
    });
    let state = createGame(config);
    ({ state } = unwrap(enqueue(state, 1, "keep", "keep", config)));
    ({ state } = unwrap(enqueue(state, 1, 2, "farm", config)));
    ({ state } = unwrap(enqueue(state, 1, 3, "house", config)));
    expect(castleOf(state).constructions).toHaveLength(1);
    expect(castleOf(advance(state, 3 * HOUR, config).state).constructions.map((c) => c.type)).toEqual([
      "farm",
      "house",
    ]);
  });

  test("magazyn zatrzymuje się na pojemności i zgłasza to raz", () => {
    const { state, events } = advance(createGame(plain), WEEK, plain);
    expect(toItems(state.resources.wood)).toBe(1000);
    expect(events.filter((e) => e.kind === "storageFull" && e.resource === "wood")).toEqual([
      { kind: "storageFull", resource: "wood", time: 90 * HOUR },
    ]);
  });

  test("cel w przeszłości nic nie zmienia", () => {
    const { state } = advance(createGame(plain), DAY, plain);
    for (const to of [DAY, 0, -DAY]) expect(advance(state, to, plain)).toEqual({ state, events: [] });
  });
});

describe("ludność i głód", () => {
  const starving = (minShare: number) =>
    testConfig((c) => {
      setLevel(c, "keep", 2);
      c.production.farm = linear(4);
      c.population.minShare = minShare;
      c.start.resources.food = 0;
    });

  test("ubywa po kroku na interwał, aż farmy wykarmią resztę", () => {
    const config = starving(0.2);
    const state = createGame(config);
    expect(state.hungry).toBe(true);
    expect(castleOf(advance(state, HOUR - 1, config).state).population).toBe(10);
    expect(castleOf(advance(state, HOUR, config).state).population).toBe(9);
    const { state: after, events } = advance(state, WEEK, config);
    expect(castleOf(after).population).toBe(4);
    expect(events).toContainEqual({ kind: "hungerEnded", time: 6 * HOUR });
  });

  test("nigdy nie spada poniżej minimum, nawet gdy głód trwa", () => {
    const config = starving(0.7);
    const { state } = advance(createGame(config), 10 * WEEK, config);
    expect(castleOf(state).population).toBe(7);
    expect(state.hungry).toBe(true);
    expect(state.resources.food).toBe(0);
  });

  test("po powrocie żywności ludność rośnie do limitu domów", () => {
    const config = starving(0.2);
    const { state } = advance(createGame(config), WEEK, config);
    const fed = { ...config, production: { ...config.production, farm: linear(30) } };
    expect(castleOf(advance(state, 2 * WEEK, fed).state).population).toBe(10);
  });

  test("duży krok głodu nie zabiera ludzi, których farmy wykarmią", () => {
    const config = starving(0.2);
    config.population.change.shrinking.share = 1;
    const { state } = advance(createGame(config), HOUR, config);
    expect(castleOf(state).population).toBe(4);
    expect(state.hungry).toBe(false);
  });

  test("wzrost ponad możliwości farm ustaje dokładnie, gdy zapas spada poniżej progu", () => {
    // Zapas 101 przy progu 100 i ubytku 5/h: próg mija po 12 minutach.
    const config = testConfig((c) => {
      setLevel(c, 3, 5);
      c.production.farm = linear(5);
      c.start.resources.food = 101;
    });
    const at = (time: number) => castleOf(advance(createGame(config), time, config).state);
    expect(at(12 * MINUTE).populationChange?.trend).toBe("growing");
    expect(at(12 * MINUTE + 1).populationChange).toBeNull();
    expect(at(2 * HOUR).population).toBe(10);
  });

  test("ludzie zaczynają przybywać dokładnie, gdy zapas dojdzie do progu", () => {
    // Farma karmi równo 10 osób z nadwyżką 1/h, próg to 300, więc zapas 290 dochodzi do niego po 10 h.
    const config = testConfig((c) => {
      setLevel(c, 3, 5);
      c.production.farm = linear(31);
      c.population.foodPerHour = 3;
      c.start.resources.food = 290;
    });
    const { state } = advance(createGame(config), 10 * HOUR + 30 * MINUTE, config);
    expect(castleOf(state).populationChange).toEqual({ trend: "growing", at: 11 * HOUR });
  });

  test("mniej ludzi daje mniej złota", () => {
    const config = starving(0.2);
    const { state } = advance(createGame(config), WEEK, config);
    const later = advance(state, WEEK + HOUR, config).state;
    expect(toItems(later.resources.gold - state.resources.gold)).toBe(4);
  });
});
