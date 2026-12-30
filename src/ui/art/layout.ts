import type { Point } from "./types";

export const SCENE = { width: 1000, height: 1100 } as const;

export const keepAt: Point = { x: 500, y: 490 };
export const wallsAt: Point = { x: 500, y: 1040 };

/**
 * Kolejność = kolejność odblokowania: najpierw podwórze wokół Zamku, potem coraz dalej.
 * Środkowe kolumny stoją szerzej, żeby od bramy do Zamku biegła droga.
 */
export const plots: readonly Point[] = [
  { x: 408, y: 722 },
  { x: 592, y: 722 },
  { x: 747, y: 598 },
  { x: 253, y: 598 },
  { x: 253, y: 466 },
  { x: 747, y: 466 },
  { x: 253, y: 732 },
  { x: 747, y: 732 },
  { x: 408, y: 856 },
  { x: 592, y: 856 },
  { x: 253, y: 866 },
  { x: 747, y: 866 },
  { x: 98, y: 582 },
  { x: 902, y: 582 },
  { x: 98, y: 714 },
  { x: 902, y: 714 },
  { x: 98, y: 450 },
  { x: 902, y: 450 },
  { x: 253, y: 334 },
  { x: 747, y: 334 },
  { x: 98, y: 846 },
  { x: 902, y: 846 },
  { x: 253, y: 998 },
  { x: 747, y: 998 },
];

/** Załamania murów, od bramy w lewo; prawa strona jest lustrzana. */
export const wallCorners = {
  gate: { x: 442, y: 1078 },
  bottom: { x: 158, y: 1078 },
  low: { x: 24, y: 950 },
  high: { x: 24, y: 330 },
  top: { x: 170, y: 246 },
} as const;
