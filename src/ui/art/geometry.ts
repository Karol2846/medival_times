import type { Point } from "./types";

/**
 * Mały zestaw brył w rzucie z góry pod kątem. Oś x biegnie w prawo i w dół ekranu,
 * oś y w lewo i w dół, z w górę. Światło pada z lewej, więc lewe ściany są jasne.
 */
export type Vec = readonly [x: number, y: number, z: number];
/** „L” to ściana widoczna po lewej (stałe y), „R” po prawej (stałe x). */
export type Face = "L" | "R";

const KX = 0.86;
const KY = 0.43;

export const num = (value: number): string => String(Math.round(value * 10) / 10);
export const project = ([x, y, z]: Vec): Point => ({ x: (x - y) * KX, y: (x + y) * KY - z });

const channels = (color: string): number[] =>
  [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));

export function mix(from: string, to: string, share: number): string {
  const target = channels(to);
  const mixed = channels(from).map((value, i) =>
    Math.round(value + ((target[i] ?? 0) - value) * share)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("")}`;
}
/** Cienie idą w śliwkę, a światła w krem, dzięki temu cała scena ma jedną paletę. */
export const dark = (color: string, share: number): string => mix(color, "#43264f", share);
export const light = (color: string, share: number): string => mix(color, "#fff4d2", share);

const at = (p: Point): string => `${num(p.x)} ${num(p.y)}`;
export const line = (points: readonly Point[]): string => `M${points.map(at).join("L")}`;
export const closed = (points: readonly Point[]): string => `${line(points)}Z`;
export const line3 = (...points: Vec[]): string => line(points.map(project));
export const closed3 = (...points: Vec[]): string => closed(points.map(project));

/** Wypełniony kształt z miękkim, ciemniejszym konturem. */
export const fill = (d: string, color: string, outline = 1.6): string =>
  `<path d="${d}" fill="${color}" stroke="${dark(color, 0.34)}" stroke-width="${outline}" stroke-linejoin="round"/>`;
export const plain = (d: string, color: string, opacity = 1): string =>
  `<path d="${d}" fill="${color}"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;
export const stroke = (d: string, color: string, width: number, extra = ""): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const ellipse = (x: number, y: number, rx: number, ry: number, color: string, extra = ""): string =>
  `<ellipse cx="${num(x)}" cy="${num(y)}" rx="${num(rx)}" ry="${num(ry)}" fill="${color}" ${extra}/>`;

/** Punkt na ścianie: u wzdłuż ściany, z w górę. */
const onFace = (face: Face, plane: number, u: number, z: number): Vec =>
  face === "L" ? [u, plane, z] : [plane, u, z];

export const faceRect = (face: Face, plane: number, u: number, z: number, w: number, h: number): string =>
  closed3(
    onFace(face, plane, u - w / 2, z),
    onFace(face, plane, u + w / 2, z),
    onFace(face, plane, u + w / 2, z + h),
    onFace(face, plane, u - w / 2, z + h),
  );

export function faceArch(face: Face, plane: number, u: number, z: number, w: number, h: number): string {
  const points: Vec[] = [onFace(face, plane, u - w / 2, z)];
  for (let i = 0; i <= 6; i++) {
    const angle = Math.PI - (Math.PI * i) / 6;
    points.push(onFace(face, plane, u + (Math.cos(angle) * w) / 2, z + h - w / 2 + (Math.sin(angle) * w) / 2));
  }
  points.push(onFace(face, plane, u + w / 2, z));
  return closed3(...points);
}

export const faceLine = (face: Face, plane: number, ...points: [u: number, z: number][]): string =>
  line3(...points.map(([u, z]) => onFace(face, plane, u, z)));

export const windows = (d: string, frame = "#6b4030"): string =>
  `<path d="${d}" fill="#ffd66e" stroke="${frame}" stroke-width="2.2" stroke-linejoin="round"/>`;

export interface Solid {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
}

export function box({ x, y, z = 0, w, d, h }: Solid, color: string, top = light(color, 0.3)): string {
  const [x0, x1, y0, y1, z1] = [x - w / 2, x + w / 2, y - d / 2, y + d / 2, z + h];
  return (
    fill(closed3([x0, y1, z], [x1, y1, z], [x1, y1, z1], [x0, y1, z1]), color) +
    fill(closed3([x1, y1, z], [x1, y0, z], [x1, y0, z1], [x1, y1, z1]), dark(color, 0.24)) +
    fill(closed3([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]), top)
  );
}

export interface RoofOptions {
  /** Ściana, na której widać szczyt dachu. */
  gable?: Face;
  over?: number;
  /** Długość „dachówek”, 0 wyłącza fakturę. */
  tiles?: number;
}

/** Dach dwuspadowy na bryle o podstawie `z`; `h` to wysokość samego dachu. */
export function gableRoof(
  { x, y, z = 0, w, d, h }: Solid,
  color: string,
  wall: string,
  { gable = "L", over = 5, tiles = 8 }: RoofOptions = {},
): string {
  const left = gable === "L";
  // Liczone jak dla szczytu po lewej; dla prawego zamieniają się osie.
  const [c, half, back, front] = left
    ? [x, w / 2, y - d / 2 - over, y + d / 2 + over]
    : [y, d / 2, x - w / 2 - over, x + w / 2 + over];
  const v = (u: number, depth: number, height: number): Vec => (left ? [u, depth, height] : [depth, u, height]);
  const top = z + h;
  const eave = z - (over * h) / half;
  const slope = left ? dark(color, 0.1) : light(color, 0.06);
  const rows: string[] = [];
  if (tiles > 0) {
    for (const t of [0.26, 0.5, 0.74]) {
      const u = c + (half + over) * t;
      const height = top - (top - eave) * t;
      rows.push(line3(v(u, back + 3, height), v(u, front - 3, height)));
    }
  }
  const verge = line3(v(c - half - over, front, eave), v(c, front, top), v(c + half + over, front, eave));
  return (
    fill(closed3(v(c - half, front - over, z), v(c + half, front - over, z), v(c, front - over, top)), left ? wall : dark(wall, 0.24)) +
    fill(closed3(v(c, back, top), v(c, front, top), v(c + half + over, front, eave), v(c + half + over, back, eave)), slope) +
    (tiles > 0 ? stroke(rows.join(""), dark(color, 0.42), 1.7, `stroke-dasharray="${tiles} 4" opacity=".7"`) : "") +
    stroke(verge, dark(color, 0.4), 7) +
    stroke(verge, light(color, 0.24), 4)
  );
}

export function hipRoof({ x, y, z = 0, w, d, h }: Solid, color: string, over = 6): string {
  const [x0, x1, y0, y1] = [x - w / 2 - over, x + w / 2 + over, y - d / 2 - over, y + d / 2 + over];
  const apex: Vec = [x, y, z + h];
  const rows: string[] = [];
  for (const t of [0.35, 0.58, 0.8]) {
    const height = z + h * (1 - t);
    const [a, b] = [x + (x1 - x) * t, y + (y1 - y) * t];
    rows.push(line3([x + (x0 - x) * t, b, height], [a, b, height], [a, y + (y0 - y) * t, height]));
  }
  return (
    fill(closed3([x0, y1, z], [x1, y1, z], apex), light(color, 0.14)) +
    fill(closed3([x1, y1, z], [x1, y0, z], apex), dark(color, 0.2)) +
    stroke(rows.join(""), dark(color, 0.4), 1.8, 'stroke-dasharray="9 5" opacity=".55"')
  );
}

/** Dach beczkowy ze szczytem po lewej. */
export function vault({ x, y, z = 0, w, d, h }: Solid, color: string, wall: string, over = 4): string {
  const [back, front] = [y - d / 2 - over, y + d / 2 + over];
  const half = w / 2 + over;
  const arc = (angle: number, depth: number, r = half, rise = h): Vec => [
    x + Math.cos(angle) * r,
    depth,
    z + Math.sin(angle) * rise,
  ];
  const strips = 5;
  const reach = Math.PI * 0.68;
  let out = "";
  for (let i = 0; i < strips; i++) {
    const [a, b] = [(reach * i) / strips, (reach * (i + 1)) / strips];
    const tone = i < 3 ? dark(color, 0.3 - i * 0.12) : light(color, 0.05 + (i - 3) * 0.12);
    out += fill(closed3(arc(a, back), arc(b, back), arc(b, front), arc(a, front)), tone, 1);
  }
  const face: Vec[] = [];
  const edge: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    face.push(arc((Math.PI * i) / 12, front - over, w / 2, h - 3));
    edge.push(arc((Math.PI * i) / 12, front));
  }
  return (
    out + fill(closed3(...face), wall) + stroke(line3(...edge), dark(color, 0.4), 7.5) + stroke(line3(...edge), light(color, 0.28), 4.5)
  );
}

// Walce i stożki liczą się już w układzie ekranu: (x, y) to środek podstawy.

const tube = (x: number, top: number, bottom: number, r: number): string => {
  const arc = `A${num(r)} ${num(r / 2)} 0 0`;
  return `M${num(x - r)} ${num(top)}L${num(x - r)} ${num(bottom)}${arc} 0 ${num(x + r)} ${num(bottom)}L${num(x + r)} ${num(top)}${arc} 1 ${num(x - r)} ${num(top)}Z`;
};
const tubeShade = (x: number, top: number, bottom: number, r: number): string => {
  const arc = `A${num(r)} ${num(r / 2)} 0 0`;
  const [inner, drop] = [x + r * 0.25, r * 0.484];
  return `M${num(inner)} ${num(top + drop)}L${num(inner)} ${num(bottom + drop)}${arc} 0 ${num(x + r)} ${num(bottom)}L${num(x + r)} ${num(top)}${arc} 1 ${num(inner)} ${num(top + drop)}Z`;
};

export const cylinder = (x: number, y: number, r: number, h: number, color: string, top = light(color, 0.3)): string =>
  fill(tube(x, y - h, y, r), color) +
  plain(tubeShade(x, y - h, y, r), dark(color, 0.24)) +
  `<ellipse cx="${num(x)}" cy="${num(y - h)}" rx="${num(r)}" ry="${num(r / 2)}" fill="${top}" stroke="${dark(color, 0.34)}" stroke-width="1.4"/>`;

export function cone(x: number, y: number, r: number, h: number, color: string): string {
  const arc = `A${num(r)} ${num(r / 2)} 0 0 0`;
  const right = `Q${num(x + r * 0.42)} ${num(y - h * 0.42)} ${num(x)} ${num(y - h)}`;
  return (
    fill(`M${num(x - r)} ${num(y)}${arc} ${num(x + r)} ${num(y)}${right}Q${num(x - r * 0.42)} ${num(y - h * 0.42)} ${num(x - r)} ${num(y)}Z`, light(color, 0.12)) +
    plain(`M${num(x + r * 0.2)} ${num(y + r * 0.49)}${arc} ${num(x + r)} ${num(y)}${right}Z`, dark(color, 0.22))
  );
}

/** Korona z blankami na szczycie okrągłej wieży. */
export function crown(x: number, y: number, r: number, color: string): string {
  let teeth = "";
  for (const t of [-0.8, -0.3, 0.3, 0.8]) {
    const cx = x + r * t;
    const base = y - 6 + (r / 2) * Math.sqrt(1 - t * t);
    const half = r * 0.17;
    teeth += `M${num(cx - half)} ${num(base)}v-9h${num(half * 2)}v9Z`;
  }
  return cylinder(x, y, r, 7, color, dark(color, 0.3)) + fill(teeth, light(color, 0.14), 1.2);
}
