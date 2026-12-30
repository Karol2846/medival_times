import "./art.css";
import { plotBuilding } from "./buildings";
import { resourceIcon } from "./icons";
import { keepArt } from "./keep";
import { landscape } from "./landscape";
import { SCENE, keepAt, plots, wallsAt } from "./layout";
import { emptyPlot, lockedPlot, scaffold } from "./plots";
import type { SceneArt } from "./types";
import { wallsBack, wallsFront } from "./walls";

export const sceneArt: SceneArt = {
  ...SCENE,
  building: (type, level) => (type === "keep" ? keepArt(level) : plotBuilding(type, level)),
  plots,
  keep: keepAt,
  walls: wallsAt,
  landscape,
  wallsBack,
  wallsFront,
  emptyPlot,
  lockedPlot,
  scaffold,
  resourceIcon,
};
