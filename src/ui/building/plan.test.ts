import { describe, expect, it } from "vitest";
import { demolish, enqueue } from "../../game/actions";
import { defaultConfig } from "../../game/config";
import { createGame } from "../../game/engine";
import { buildCost, buildDuration, plannedCastle, storageCapacity, typeAt } from "../../game/rules";
import { castleOf, queued, setLevel, testConfig, unwrap } from "../../game/testing";
import { BUILDING_TYPES, mapAmounts, type BuildingType, type GameState, type Place } from "../../game/types";
import { HOUR, toUnits } from "../../game/units";
import { benefits, missingResources, offers, ownedText, unlockingWallLevel, upgrades } from "./plan";

const keepAt = (level: number) => testConfig((c) => setLevel(c, "keep", level));
const add = (state: GameState, config: ReturnType<typeof testConfig>, place: Place, type: BuildingType, times: number) => {
  for (let i = 0; i < times; i++) state = unwrap(enqueue(state, 1, place, type, config)).state;
  return state;
};

describe("upgrades", () => {
  it("sumuje koszt i czas kolejnych poziomów aż do poziomu Zamku", () => {
    const config = keepAt(4);
    const { batches, limit } = upgrades(config, castleOf(createGame(config)), { place: 2, type: "farm" });
    expect(batches.map((b) => b.toLevel)).toEqual([2, 3, 4]);
    expect(batches[2]!.cost).toEqual({ wood: toUnits(90), stone: toUnits(90), food: 0, gold: 0 });
    expect(batches[2]!.duration).toBe(9 * HOUR);
    expect(limit).toBe("keepTooLow");
  });

  it("liczy od stanu po trwających budowach i kolejce", () => {
    const config = keepAt(4);
    const state = add(createGame(config), config, 2, "farm", 2);
    expect(castleOf(state).constructions).toHaveLength(1);
    expect(upgrades(config, castleOf(state), { place: 2, type: "farm" }).batches.map((b) => b.toLevel)).toEqual([4]);
  });

  it("uwzględnia zaplanowany Zamek", () => {
    const config = testConfig();
    const state = add(createGame(config), config, "keep", "keep", 2);
    expect(upgrades(config, castleOf(state), { place: 2, type: "farm" }).batches).toHaveLength(2);
  });

  it("podaje powód, gdy nie wejdzie nic", () => {
    const config = testConfig((c) => {
      setLevel(c, "keep", 5);
      setLevel(c, "walls", 3);
    });
    const castle = castleOf(createGame(config));
    expect(upgrades(config, castle, { place: "walls", type: "walls" })).toEqual({ batches: [], limit: "maxLevel", blocked: null });
    expect(upgrades(config, castle, { place: 2, type: "house" }).limit).toBe("plotOccupied");
  });

  it("pokazuje koszt poziomu, na który Zamek jest za niski", () => {
    const config = testConfig();
    const { batches, blocked } = upgrades(config, castleOf(createGame(config)), { place: 2, type: "farm" });
    expect(batches).toEqual([]);
    expect(blocked).toMatchObject({ count: 1, toLevel: 2, duration: 2 * HOUR });
  });

  it("obiecuje dokładnie tyle poziomów, ile przyjmie silnik", () => {
    const config = testConfig();
    for (let seed = 0; seed < 20; seed++) {
      let state = queued(config, seed, 30);
      for (const { place, type } of plannedCastle(castleOf(state)).buildings) {
        const { batches } = upgrades(config, castleOf(state), { place, type });
        state = add(state, config, place, type, batches.length);
        expect(enqueue(state, 1, place, type, config).ok).toBe(false);
      }
    }
  });
});

describe("offers", () => {
  const castle = (level: number) => {
    const config = keepAt(level);
    return upgrades(config, castleOf(createGame(config)), { place: 2, type: "farm" }).batches;
  };
  it("daje +1, +5 i maksimum bez powtórek", () => {
    expect(offers("farm", castle(9)).map((b) => b.count)).toEqual([1, 5, 8]);
    expect(offers("farm", castle(6)).map((b) => b.count)).toEqual([1, 5]);
    expect(offers("farm", castle(4)).map((b) => b.count)).toEqual([1, 3]);
    expect(offers("farm", castle(2)).map((b) => b.count)).toEqual([1]);
    expect(offers("farm", castle(1))).toEqual([]);
  });
  it("nie proponuje maksimum dla Zamku", () => {
    const config = testConfig();
    const { batches } = upgrades(config, castleOf(createGame(config)), { place: "keep", type: "keep" });
    expect(offers("keep", batches).map((b) => b.count)).toEqual([1, 5]);
  });
});

it("wskazuje brakujące surowce", () => {
  const have = mapAmounts(() => 10);
  expect(missingResources(have, { wood: 10, stone: 11, food: 0, gold: 12 })).toEqual(["stone", "gold"]);
});

it("znajduje poziom murów dla parceli", () => {
  const config = testConfig(); // 5 na start, +2 za poziom, najwyżej 8
  expect([0, 4, 5, 6, 7, 8].map((plot) => unlockingWallLevel(config, plot))).toEqual([1, 1, 2, 2, 3, null]);
});

it("rozpoznaje budynek, który dopiero czeka w kolejce", () => {
  const config = testConfig();
  const state = add(createGame(config), config, 4, "house", 1);
  expect(typeAt(plannedCastle(castleOf(state)), 4)).toBe("house");
  expect(typeAt(castleOf(state), 4)).toBeNull();
});

describe("ownedText", () => {
  const config = testConfig((c) => c.start.buildings.push({ place: 4, type: "farm", level: 1 }));
  const text = (state: GameState, type: BuildingType) => ownedText(castleOf(state), type);

  it("oddziela budynki, które stoją, od nowych z budowy i kolejki", () => {
    const open = testConfig((c) => {
      setLevel(c, "walls", 3);
      c.start.buildings.push({ place: 4, type: "farm", level: 1 });
    });
    let state = add(createGame(open), open, 5, "farm", 1);
    expect(castleOf(state).constructions).toHaveLength(1);
    expect(text(state, "farm")).toBe("Masz już 2, w planie 1.");
    state = add(state, open, 6, "farm", 1);
    expect(castleOf(state).queue).toHaveLength(1);
    expect(text(state, "farm")).toBe("Masz już 2, w planie 2.");
  });

  it("podaje tylko to, co jest", () => {
    const empty = testConfig();
    const state = add(createGame(empty), empty, 4, "storehouse", 1);
    expect(text(state, "farm")).toBe("Masz już 1.");
    expect(text(state, "storehouse")).toBe("W planie 1.");
    expect(text(createGame(empty), "storehouse")).toBe("");
  });

  it("nie liczy ulepszeń ani kolejnych poziomów nowego budynku", () => {
    const high = keepAt(4);
    let state = add(createGame(high), high, 2, "farm", 2);
    state = add(state, high, 4, "storehouse", 2);
    expect(text(state, "farm")).toBe("Masz już 1.");
    expect(text(state, "storehouse")).toBe("W planie 1.");
  });

  it("nie liczy burzonego budynku, a nowy na jego parceli jest w planie", () => {
    let { state } = unwrap(demolish(createGame(config), 1, 4, config));
    expect(text(state, "farm")).toBe("Masz już 1.");
    state = add(state, config, 4, "farm", 1);
    expect(text(state, "farm")).toBe("Masz już 1, w planie 1.");
  });
});

describe("benefits", () => {
  it("opisuje każdy budynek, a wyższy poziom nigdy nie daje mniej", () => {
    for (const type of BUILDING_TYPES) {
      const [low, high] = [benefits(defaultConfig, type, 1), benefits(defaultConfig, type, 2)];
      expect(low.length).toBeGreaterThan(0);
      low.forEach((b, i) => expect(high[i]!.value).toBeGreaterThanOrEqual(b.value));
    }
  });
  it("zgadza się z pojemnością liczoną przez silnik", () => {
    const state = createGame();
    expect(toUnits(benefits(defaultConfig, "keep", 1)[0]!.value)).toBe(storageCapacity(defaultConfig, state));
  });
  it("koszt pierwszego poziomu nowego budynku pochodzi z zasad", () => {
    const first = upgrades(defaultConfig, castleOf(createGame()), { place: 4, type: "house" }).batches[0]!;
    expect(first.cost).toEqual(buildCost(defaultConfig, "house", 1));
    expect(first.duration).toBe(buildDuration(defaultConfig, "house", 1));
  });
});
