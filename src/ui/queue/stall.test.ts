import { expect, test } from "vitest";
import { enqueue } from "../../game/actions";
import { createGame } from "../../game/engine";
import { castleOf, setLevel, testConfig, unwrap } from "../../game/testing";
import type { BuildingType, Place } from "../../game/types";
import { stallReason } from "./stall";

function reason(config: ReturnType<typeof testConfig>, ...targets: [Place, BuildingType][]) {
  const state = targets.reduce((s, [place, type]) => unwrap(enqueue(s, 1, place, type, config)).state, createGame(config));
  return stallReason(config, state, castleOf(state));
}

test("pusta kolejka na nic nie czeka", () => {
  expect(reason(testConfig())).toBeNull();
});

test("podaje brakujące surowce w pełnych sztukach w górę", () => {
  const config = testConfig((c) => {
    c.start.resources = { wood: 100, stone: 12.5, food: 0, gold: 3 };
  });
  expect(reason(config, ["keep", "keep"])).toEqual({
    kind: "resources",
    missing: [
      { resource: "stone", items: 8 },
      { resource: "gold", items: 7 },
    ],
  });
});

test("rozpoznaje zajęte miejsca na budowy", () => {
  expect(reason(testConfig(), ["keep", "keep"], [2, "farm"])).toEqual({ kind: "parallelBuilds" });
});

test("rozpoznaje ulepszany budynek i niespełniony warunek mimo wolnego miejsca", () => {
  const config = testConfig((c) => {
    setLevel(c, "keep", 3);
    c.start.resources = { wood: 900, stone: 900, food: 100, gold: 900 };
  });
  expect(reason(config, [2, "farm"], [2, "farm"])).toEqual({ kind: "samePlace" });
  setLevel(config, 2, 3);
  expect(reason(config, ["keep", "keep"], [2, "farm"])).toEqual({ kind: "requirement", problem: "keepTooLow" });
});
