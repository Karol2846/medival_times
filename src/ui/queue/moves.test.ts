import { describe, expect, test } from "vitest";
import { cancel, enqueue, queueProblem, reorderQueue } from "../../game/actions";
import type { GameConfig } from "../../game/config";
import { createGame } from "../../game/engine";
import { castleOf, pick, prng, queued, setLevel, testConfig, unwrap } from "../../game/testing";
import type { BuildingType, GameState, Place } from "../../game/types";
import { groupQueue } from "./groups";
import { affectedItems, moveTarget, planMove, planRemoval, type Direction } from "./moves";

const poor = testConfig((c) => {
  setLevel(c, "keep", 5);
  c.start.resources = { wood: 0, stone: 0, food: 100, gold: 0 };
});
const rich = testConfig((c) => {
  setLevel(c, "keep", 5);
  c.start.resources = { wood: 45, stone: 45, food: 100, gold: 0 };
});

function game(config: GameConfig, ...targets: [Place, BuildingType][]): GameState {
  return targets.reduce((s, [place, type]) => unwrap(enqueue(s, 1, place, type, config)).state, createGame(config));
}
const places = (state: GameState) => castleOf(state).queue.map((q) => q.place);
const idsAt = (state: GameState, place: Place) => castleOf(state).queue.filter((q) => q.place === place).map((q) => q.id);

function run(state: GameState, ids: number[], beforeId: number | null, config: GameConfig): GameState {
  const plan = planMove(castleOf(state), ids, beforeId, config);
  if (!plan.ok) throw new Error(plan.error);
  return unwrap(reorderQueue(state, 1, plan.order, config)).state;
}

describe("planMove", () => {
  const state = game(poor, [0, "woodcutter"], [1, "quarry"], [2, "farm"], [2, "farm"], [2, "farm"], [3, "house"]);

  test("przenosi grupę w górę, w dół i na początek z zachowaną kolejnością", () => {
    const farms = idsAt(state, 2);
    const up = run(state, farms, idsAt(state, 1)[0]!, poor);
    expect(places(up)).toEqual([0, 2, 2, 2, 1, 3]);
    expect(idsAt(up, 2)).toEqual(farms);
    const down = run(state, farms, null, poor);
    expect(places(down)).toEqual([0, 1, 3, 2, 2, 2]);
    expect(idsAt(down, 2)).toEqual(farms);
    const top = run(state, farms, idsAt(state, 0)[0]!, poor);
    expect(places(top)).toEqual([2, 2, 2, 0, 1, 3]);
    expect(idsAt(top, 2)).toEqual(farms);
  });

  test("ruch grupy na początek startuje budowę dopiero po ułożeniu całości", () => {
    // Zamek 6 jest za drogi, a na farmę 2 surowców wystarczy.
    const waiting = game(rich, ["keep", "keep"], [2, "farm"], [2, "farm"], [2, "farm"]);
    expect(castleOf(waiting).constructions).toHaveLength(0);
    const [first, ...rest] = idsAt(waiting, 2);
    const moved = run(waiting, [first!, ...rest], idsAt(waiting, "keep")[0]!, rich);
    expect(castleOf(moved).constructions.map((c) => c.id)).toEqual([first]);
    expect(places(moved)).toEqual([2, 2, "keep"]);
    expect(idsAt(moved, 2)).toEqual(rest);
  });

  describe("gdy cały blok się nie zmieści", () => {
    const config = testConfig((c) => {
      c.start.resources = { wood: 0, stone: 0, food: 100, gold: 0 };
    });
    // Zamek 2-4, farma 2-4: każdy poziom farmy potrzebuje takiego samego poziomu Zamku.
    const blocked = game(config, ...Array(3).fill(["keep", "keep"]), ...Array(3).fill([2, "farm"]));
    const [keeps, farms] = [idsAt(blocked, "keep"), idsAt(blocked, 2)];
    const woven = ["keep", 2, "keep", 2, "keep", 2];

    test("w górę: każdy poziom staje najwcześniej, jak się da", () => {
      expect(places(run(blocked, farms, keeps[0]!, config))).toEqual(woven);
      expect(places(run(blocked, farms.slice(0, 1), keeps[0]!, config))).toEqual(["keep", 2, "keep", "keep", 2, 2]);
    });

    test("w dół: każdy poziom staje najpóźniej, jak się da", () => {
      expect(places(run(blocked, keeps, null, config))).toEqual(woven);
    });

    test("odmawia, gdy nic nie może się ruszyć", () => {
      const done = run(blocked, farms, keeps[0]!, config);
      expect(planMove(castleOf(done), farms.slice(0, 1), keeps[0]!, config)).toEqual({ ok: false, error: "keepTooLow" });
      expect(planMove(castleOf(blocked), [999], null, config)).toEqual({ ok: false, error: "unknownItem" });
    });
  });

  test("losowe kolejki: plan jest wykonalny, niczego nie gubi i przesuwa we właściwą stronę", () => {
    const random = prng(7);
    const config = testConfig((c) => {
      setLevel(c, "keep", 2);
      c.start.resources = { wood: 0, stone: 0, food: 100, gold: 0 };
    });
    let moved = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const castle = castleOf(queued(config, seed, 40));
      const groups = groupQueue(castle.queue);
      const index = Math.floor(random() * groups.length);
      const direction = pick<Direction>(random, ["up", "down", "top"]);
      const beforeId = moveTarget(groups, index, direction);
      if (beforeId === undefined) continue;
      const item = pick(random, groups[index]!.items);
      const ids = affectedItems(groups[index]!, direction, random() < 0.5 ? item.id : undefined);
      const plan = planMove(castle, ids, beforeId, config);
      if (!plan.ok) continue;
      const before = castle.queue.map((q) => q.id);
      expect([...plan.order].sort()).toEqual([...before].sort());
      expect(plan.order.filter((id) => !ids.includes(id))).toEqual(before.filter((id) => !ids.includes(id)));
      expect(plan.order.filter((id) => ids.includes(id))).toEqual(ids);
      expect(queueProblem(config, castle, plan.order.map((id) => castle.queue.find((q) => q.id === id)!))).toBeNull();
      for (const id of ids) {
        const shift = plan.order.indexOf(id) - before.indexOf(id);
        expect(direction === "down" ? shift : -shift).toBeGreaterThanOrEqual(0);
      }
      moved++;
    }
    expect(moved).toBeGreaterThan(15);
  });
});

test("pojedynczy poziom idzie w górę z wcześniejszymi, a w dół i do usunięcia z późniejszymi", () => {
  const [group] = groupQueue(castleOf(game(poor, [2, "farm"], [2, "farm"], [2, "farm"])).queue);
  const [a, b, c] = group!.items.map((i) => i.id);
  expect(affectedItems(group!, "up", b)).toEqual([a, b]);
  expect(affectedItems(group!, "top", b)).toEqual([a, b]);
  expect(affectedItems(group!, "down", b)).toEqual([b, c]);
  expect(affectedItems(group!, "remove", b)).toEqual([b, c]);
  expect(affectedItems(group!, "remove")).toEqual([a, b, c]);
});

test("cel ruchu: brak na końcach listy, null za ostatnią grupą", () => {
  const groups = groupQueue(castleOf(game(poor, [0, "woodcutter"], [1, "quarry"], [2, "farm"])).queue);
  const ids = groups.map((g) => g.items[0]!.id);
  expect(moveTarget(groups, 0, "up")).toBeUndefined();
  expect(moveTarget(groups, 0, "top")).toBeUndefined();
  expect(moveTarget(groups, 2, "down")).toBeUndefined();
  expect(moveTarget(groups, 0, "down")).toBe(ids[2]);
  expect(moveTarget(groups, 1, "down")).toBeNull();
  expect(moveTarget(groups, 2, "up")).toBe(ids[1]);
  expect(moveTarget(groups, 2, "top")).toBe(ids[0]);
});

test("usuwanie idzie od końca i zapowiada pozycje, które wypadną", () => {
  const config = testConfig((c) => {
    c.start.resources = { wood: 0, stone: 0, food: 100, gold: 0 };
  });
  const state = game(config, ["keep", "keep"], ["keep", "keep"], [2, "farm"], [2, "farm"], [4, "farm"]);
  const keeps = idsAt(state, "keep");
  const farms = idsAt(state, 2);
  const { order, dropped } = planRemoval(state, 1, keeps, config);
  expect(order).toEqual([...keeps].reverse());
  expect(dropped.map((d) => d.id).sort()).toEqual([...farms].sort());
  const end = order.reduce((s, id) => unwrap(cancel(s, 1, id, config)).state, state);
  expect(places(end)).toEqual([4]);
});

test("przerwanie budowy zapowiada, co ruszy na jej miejscu", () => {
  const state = game(rich, [2, "farm"], [2, "farm"]);
  const [running] = castleOf(state).constructions;
  const [next] = castleOf(state).queue;
  const { started, dropped } = planRemoval(state, 1, [running!.id], rich);
  expect(started.map((c) => [c.id, c.level])).toEqual([[next!.id, 2]]);
  expect(dropped).toEqual([]);
});
