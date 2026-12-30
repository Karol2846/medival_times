import { expect, it } from "vitest";
import { createGame } from "../../game/engine";
import { storageCapacity } from "../../game/rules";
import { testConfig } from "../../game/testing";
import { resourceStatuses } from "./resources";

it("pokazuje pełny magazyn, a przy ujemnej żywności jej spadek", () => {
  const config = testConfig((c) => (c.start.population = 50));
  const state = createGame(config);
  const capacity = storageCapacity(config, state);
  state.resources.wood = capacity * 1.5; // zwrot ponad pojemność
  state.resources.food = capacity;
  const [wood, stone, food] = resourceStatuses(config, state);
  expect(wood).toMatchObject({ full: true, fill: 1, amount: 1500 });
  expect(stone).toMatchObject({ full: false, fill: 0.1, rate: 10 });
  expect(food).toMatchObject({ full: false, rate: -30 });
});
