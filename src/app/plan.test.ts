import { expect, test } from "vitest";
import { cancel, enqueue } from "../game/actions";
import { defaultConfig, type GameConfig } from "../game/config";
import { advance, createGame } from "../game/engine";
import { castleOf, deepFreeze, demolishAll, fillQueue, linear, prng, queued, testConfig, unwrap } from "../game/testing";
import type { GameState } from "../game/types";
import { DAY, MINUTE } from "../game/units";
import { planBuilds } from "./plan";

const parallel = testConfig((c) => (c.parallelBuilds = [{ keepLevel: 1, builds: 2 }]));

/** Faktyczny przebieg po id: krok co minutę i podgląd stanu, bez korzystania ze zdarzeń. */
function observe(state: GameState, until: number, config: GameConfig) {
  const seen = new Map<number, { level: number; startsAt: number; endsAt: number }>();
  while (state.time < until) {
    for (const c of state.castles.flatMap((castle) => castle.constructions)) {
      seen.set(c.id, { level: c.level, startsAt: c.startedAt, endsAt: c.endsAt });
    }
    state = advance(state, state.time + MINUTE, config).state;
  }
  return seen;
}

test.each([1, 2, 3])("plan zgadza się z faktycznym przebiegiem, seed %i", (seed) => {
  const state = deepFreeze(advance(queued(parallel, seed, 60), 90 * MINUTE, parallel).state);
  const { constructions, queue } = castleOf(state);
  const plan = planBuilds(state, 1, parallel);
  expect([...plan.keys()]).toEqual([...constructions, ...queue].map((item) => item.id));
  expect(plan.size).toBeGreaterThan(5);
  const actual = observe(state, 30 * DAY, parallel);
  for (const [id, build] of plan) {
    if (build.startsAt !== null && build.startsAt < 29 * DAY) expect(build).toEqual(actual.get(id));
    else expect(actual.has(id)).toBe(false);
  }
});

test.each([1, 2, 3])("plan zgadza się z przebiegiem także po burzeniu, seed %i", (seed) => {
  const grown = demolishAll(advance(queued(parallel, seed, 60), 20 * DAY, parallel).state, parallel);
  const state = deepFreeze(fillQueue(grown, parallel, prng(seed), 60));
  const razed = castleOf(state).demolitions.map((d) => d.place);
  const rebuilt = castleOf(state).queue.filter((q) => razed.includes(q.place));
  expect(rebuilt.length).toBeGreaterThan(0);
  const plan = planBuilds(state, 1, parallel);
  expect(plan.get(rebuilt[0]!.id)!.level).toBe(1);
  const until = state.time + 30 * DAY;
  const actual = observe(state, until, parallel);
  for (const [id, build] of plan) {
    if (build.startsAt !== null && build.startsAt < until - DAY) expect(build).toEqual(actual.get(id));
  }
});

test("budowa, na którą nigdy nie starczy, nie ma terminu, a trwająca przed nią ma", () => {
  const config = testConfig((c) => (c.buildings.farm.cost.gold = linear(1_000_000)));
  let state = unwrap(enqueue(createGame(config), 1, "keep", "keep", config)).state;
  state = unwrap(enqueue(state, 1, 0, "woodcutter", config)).state;
  state = unwrap(enqueue(state, 1, 4, "farm", config)).state;
  const [running, wood, farm] = [...planBuilds(state, 1, config).values()];
  expect(running).toMatchObject({ level: 2, startsAt: 0 });
  expect(wood!.endsAt).not.toBeNull();
  expect(farm).toEqual({ level: 1, startsAt: null, endsAt: null });
});

test("po anulowaniu nie ma śladu po pozycji, a obcy zamek daje pusty plan", () => {
  const state = queued(parallel, 1, 30);
  const { id } = castleOf(state).queue.at(-1)!;
  expect(planBuilds(unwrap(cancel(state, 1, [id], parallel)).state, 1, parallel).has(id)).toBe(false);
  expect(planBuilds(state, 99, parallel).size).toBe(0);
});

test("kolejki dwóch zamków się nie mieszają", () => {
  const state = createGame(parallel);
  state.castles.push({ ...structuredClone(castleOf(state)), id: 2 });
  state.nextId = 3;
  const both = fillQueue(state, parallel, prng(4), 40);
  const actual = observe(both, 20 * DAY, parallel);
  for (const castleId of [1, 2]) {
    const plan = planBuilds(both, castleId, parallel);
    expect(plan.size).toBeGreaterThan(3);
    for (const [id, build] of plan) {
      if (build.startsAt !== null && build.startsAt < 19 * DAY) expect(build).toEqual(actual.get(id));
    }
  }
});

test("długa kolejka na prawdziwym balansie liczy się szybko", () => {
  const state = fillQueue(createGame(defaultConfig), defaultConfig, prng(3), 400);
  expect(castleOf(state).queue.length).toBeGreaterThan(60);
  const start = performance.now();
  planBuilds(state, 1, defaultConfig);
  const took = performance.now() - start;
  // Z dużym zapasem na wolną maszynę: chodzi o wykrycie liczenia w sekundach.
  expect(took).toBeLessThan(1000);
});
