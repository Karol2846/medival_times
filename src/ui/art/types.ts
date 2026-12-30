import type { BuildingType, Resource } from "../../game/types";

export interface Point {
  x: number;
  y: number;
}

/**
 * Grafika sceny. Każda funkcja zwraca znaczniki SVG do włożenia w `<g>` (bez `<svg>`).
 * Scena ma 1000 x 1100 jednostek. Punkt zaczepienia budynku (0,0) to środek jego podstawy,
 * budynek rośnie w górę (ujemne y).
 */
export interface SceneArt {
  width: 1000;
  height: 1100;
  /** Budynek na parceli mieści się w x od -75 do 75 i y od -135 do 35; Zamek w x od -150 do 150 i y od -300 do 60. */
  building(type: Exclude<BuildingType, "walls">, level: number): string;
  /** Środek podstawy parceli 0-23. Kolejne numery odblokowują się po kolei. */
  plots: readonly Point[];
  keep: Point;
  /** Miejsce dotknięcia i plakietki murów (brama). */
  walls: Point;
  /** Tło: niebo, wzgórza, trawa, ścieżki. */
  landscape(): string;
  /** Mury w układzie całej sceny: tył rysuje się pod budynkami, przód nad nimi. */
  wallsBack(level: number): string;
  wallsFront(level: number): string;
  /** W układzie parceli, jak budynek. */
  emptyPlot(): string;
  lockedPlot(): string;
  /** Rusztowanie nakładane na budynek albo pustą parcelę w trakcie budowy. */
  scaffold(): string;
  /** Ikona surowca, rysowana w polu 0 0 24 24. */
  resourceIcon(resource: Resource): string;
}
