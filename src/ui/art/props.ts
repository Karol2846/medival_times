import { closed3, cylinder, dark, ellipse, fill, light, num, plain, project, stroke, line3, type Vec } from "./geometry";

export const palette = {
  stone: "#cdbfa9",
  stoneCool: "#a3a5ad",
  wood: "#a8693a",
  plank: "#c98f4e",
  plaster: "#f6e6c4",
  timber: "#7a4a30",
  gold: "#f2b632",
  flag: "#d8452f",
  leaf: "#6aa544",
  pine: "#3f8455",
  sand: "#e9cf98",
  roofHouse: "#e0683a",
  roofWood: "#5f9a48",
  roofQuarry: "#6d7687",
  roofFarm: "#e8b23c",
  roofStore: "#2f9c98",
  roofKeep: "#4a62b5",
} as const;

export const ground = (w: number, d: number, color: string = palette.sand): string => {
  const [a, b] = [w / 2, d / 2];
  return `<path d="${closed3([-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0])}" fill="${color}" stroke="${color}" stroke-width="9" stroke-linejoin="round"/>`;
};

export const pine = (x: number, y: number, h: number): string => {
  const w = h * 0.3;
  const tier = (base: number, top: number, half: number): string =>
    `M${num(x - half)} ${num(y - h * base)}Q${num(x)} ${num(y - h * base + h * 0.1)} ${num(x + half)} ${num(y - h * base)}L${num(x)} ${num(y - h * top)}Z`;
  const side = (base: number, top: number, half: number): string =>
    `M${num(x)} ${num(y - h * base + h * 0.05)}L${num(x + half)} ${num(y - h * base)}L${num(x)} ${num(y - h * top)}Z`;
  return (
    stroke(`M${num(x)} ${num(y)}V${num(y - h * 0.2)}`, "#7a4a30", h * 0.09) +
    fill(tier(0.14, 0.6, w) + tier(0.38, 0.82, w * 0.8) + tier(0.62, 1, w * 0.58), palette.pine) +
    plain(side(0.14, 0.6, w) + side(0.38, 0.82, w * 0.8) + side(0.62, 1, w * 0.58), "#2b5b4a", 0.55)
  );
};

export const bush = (x: number, y: number, r: number, color: string = palette.leaf): string =>
  fill(
    `M${num(x - r)} ${num(y)}a${num(r * 0.55)} ${num(r * 0.55)} 0 0 1 ${num(r * 0.35)} ${num(-r * 0.75)}a${num(r * 0.65)} ${num(r * 0.65)} 0 0 1 ${num(r * 1.25)} 0a${num(r * 0.55)} ${num(r * 0.55)} 0 0 1 ${num(r * 0.4)} ${num(r * 0.75)}Q${num(x)} ${num(y + r * 0.35)} ${num(x - r)} ${num(y)}Z`,
    color,
  ) + ellipse(x - r * 0.25, y - r * 0.68, r * 0.36, r * 0.24, light(color, 0.35));

export const tree = (x: number, y: number, h: number, color: string = palette.leaf): string => {
  const r = h * 0.32;
  return (
    stroke(`M${num(x)} ${num(y)}V${num(y - h * 0.45)}`, "#7a4a30", h * 0.11) +
    `<circle cx="${num(x)}" cy="${num(y - h * 0.65)}" r="${num(r)}" fill="${color}" stroke="${dark(color, 0.34)}" stroke-width="1.6"/>` +
    ellipse(x - r * 0.3, y - h * 0.74, r * 0.5, r * 0.4, light(color, 0.35))
  );
};

/** Pień leżący między dwoma punktami, z jasnym przekrojem na końcu. */
export const log = (from: Vec, to: Vec, r: number, color: string = palette.wood): string => {
  const end = project(to);
  const d = line3(from, to);
  return (
    stroke(d, dark(color, 0.35), r * 2 + 2) +
    stroke(d, color, r * 2) +
    `<circle cx="${num(end.x)}" cy="${num(end.y)}" r="${num(r)}" fill="#f5d59a" stroke="${dark(color, 0.3)}" stroke-width="1.4"/>` +
    `<circle cx="${num(end.x)}" cy="${num(end.y)}" r="${num(r * 0.4)}" fill="#d9a565"/>`
  );
};

export const barrel = (x: number, y: number, r: number, h: number): string => {
  const hoop = (t: number): string => `M${num(x - r)} ${num(y - h * t)}A${num(r)} ${num(r / 2)} 0 0 0 ${num(x + r)} ${num(y - h * t)}`;
  return cylinder(x, y, r, h, "#b9713c", "#e2ab68") + stroke(hoop(0.25) + hoop(0.75), "#5d5566", 2);
};

export const rock = (x: number, y: number, w: number, h: number, color: string = palette.stoneCool): string => {
  const p = (u: number, v: number): string => `${num(x + u * w)} ${num(y - v * h)}`;
  return (
    fill(`M${p(-0.5, 0)}L${p(-0.4, 0.55)}L${p(-0.08, 1)}L${p(0.26, 0.82)}L${p(0.5, 0.3)}L${p(0.42, -0.06)}L${p(-0.05, -0.14)}Z`, color) +
    plain(`M${p(-0.05, -0.14)}L${p(0.05, 0.5)}L${p(0.26, 0.82)}L${p(0.5, 0.3)}L${p(0.42, -0.06)}Z`, dark(color, 0.25)) +
    plain(`M${p(-0.4, 0.55)}L${p(-0.08, 1)}L${p(0.26, 0.82)}L${p(0.05, 0.5)}Z`, light(color, 0.38))
  );
};

export const flag = (x: number, y: number, pole: number, color: string = palette.flag, size = 1): string =>
  stroke(`M${num(x)} ${num(y)}v${num(-pole)}`, "#6b4030", 2.4) +
  `<path class="art-flag" d="M${num(x + 1)} ${num(y - pole)}q${num(7 * size)} ${num(-4 * size)} ${num(12 * size)} 0t${num(12 * size)} 0l${num(-5 * size)} ${num(6 * size)}l${num(5 * size)} ${num(6 * size)}q${num(-7 * size)} ${num(3 * size)} ${num(-12 * size)} 0t${num(-12 * size)} 0Z" fill="${color}" stroke="${dark(color, 0.34)}" stroke-width="1.3" stroke-linejoin="round"/>`;

export const smoke = (x: number, y: number): string =>
  [0, 1, 2]
    .map((i) => `<circle class="art-smoke art-smoke-${i}" cx="${num(x + i * 2)}" cy="${num(y - 4 - i * 7)}" r="${num(4 + i)}" fill="#fffaf0" opacity="${num(0.8 - i * 0.2)}"/>`)
    .join("");
