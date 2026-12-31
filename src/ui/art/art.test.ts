import { describe, expect, it } from "vitest";
import { defaultConfig } from "../../game/config";
import { RESOURCES } from "../../game/types";
import { sceneArt } from "./index";
import { keepAt, plots, wallCorners, wallsAt, SCENE } from "./layout";
import type { Point } from "./types";

interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
const around = (p: Point, half: number, up: number, down: number): Area => ({
  left: p.x - half,
  right: p.x + half,
  top: p.y - up,
  bottom: p.y + down,
});
const overlap = (a: Area, b: Area): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const plotAreas = plots.map((p) => around(p, 75, 135, 35));

describe("układ sceny", () => {
  it("ma parcelę dla każdego numeru z configu", () => {
    expect(plots.length).toBeGreaterThanOrEqual(defaultConfig.plots.max);
  });

  it("zostawia między parcelami miejsce na cel dotyku 44 px przy scenie szerokiej na 360 px", () => {
    plots.forEach((a, i) => {
      for (const b of plots.slice(i + 1)) {
        expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(130);
      }
    });
  });

  it("mieści wszystkie parcele i Zamek w scenie i między murami", () => {
    for (const area of [...plotAreas, around(keepAt, 150, 300, 60)]) {
      expect(area.left).toBeGreaterThanOrEqual(0);
      expect(area.right).toBeLessThanOrEqual(SCENE.width);
      expect(area.top).toBeGreaterThanOrEqual(0);
      expect(area.bottom).toBeLessThan(wallCorners.bottom.y);
    }
    // Podstawa budynku leży wewnątrz wielokąta murów, także przy ściętych rogach.
    const { high, top, low, bottom } = wallCorners;
    const edge = (a: Point, b: Point, x: number): number => a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    for (const p of plots) {
      const x = Math.min(p.x, SCENE.width - p.x);
      expect(p.y - 35).toBeGreaterThan(x < top.x ? edge(high, top, x) : top.y);
      expect(p.y + 35).toBeLessThan(x < bottom.x ? edge(low, bottom, x) : bottom.y);
    }
  });

  it("nie zasłania Zamku ani bramy", () => {
    const keep = around(keepAt, 150, 300, 60);
    const gate = around(wallsAt, 90, 110, 60);
    for (const area of plotAreas) {
      expect(overlap(area, keep)).toBe(false);
      expect(overlap(area, gate)).toBe(false);
    }
  });
});

describe("grafika", () => {
  const { buildings } = defaultConfig;

  it("rysuje każdy poziom, a wyższe etapy wyglądają inaczej", () => {
    for (const type of ["keep", "woodcutter", "quarry", "farm", "house", "storehouse"] as const) {
      const looks = new Set<string>();
      for (let level = 1; level <= buildings[type].maxLevel; level++) looks.add(sceneArt.building(type, level));
      expect(looks.size).toBeGreaterThanOrEqual(4);
      for (const look of looks) expect(look).not.toMatch(/NaN|undefined|Infinity/);
    }
    for (let level = 1; level <= buildings.walls.maxLevel; level++) {
      expect(sceneArt.wallsBack(level) + sceneArt.wallsFront(level)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it("nie używa id ani filtrów, bo te same znaczniki trafiają na stronę wiele razy", () => {
    const all = [
      sceneArt.landscape(),
      sceneArt.wallsBack(17),
      sceneArt.wallsFront(17),
      sceneArt.emptyPlot(),
      sceneArt.lockedPlot(),
      sceneArt.scaffold(),
      sceneArt.building("keep", 30),
      ...RESOURCES.map((r) => sceneArt.resourceIcon(r)),
    ].join("");
    expect(all).not.toMatch(/\sid=|<filter|url\(/);
  });
});
