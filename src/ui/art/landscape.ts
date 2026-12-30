import { closed, dark, ellipse, fill, light, num, plain, stroke } from "./geometry";
import { SCENE, keepAt, wallCorners as at } from "./layout";
import { bush, palette, tree } from "./props";
import type { Point } from "./types";

const mirror = (p: Point): Point => ({ x: SCENE.width - p.x, y: p.y });

const cloud = (x: number, y: number, s: number): string =>
  plain(
    `M${num(x)} ${num(y)}a${num(14 * s)} ${num(14 * s)} 0 0 1 ${num(6 * s)} ${num(-26 * s)}a${num(24 * s)} ${num(24 * s)} 0 0 1 ${num(44 * s)} ${num(-8 * s)}a${num(18 * s)} ${num(18 * s)} 0 0 1 ${num(30 * s)} ${num(10 * s)}a${num(13 * s)} ${num(13 * s)} 0 0 1 ${num(4 * s)} ${num(24 * s)}Z`,
    "#fffaf0",
    0.92,
  );

/** Las w tle jako jedna ścieżka, żeby nie mnożyć węzłów. */
function forest(from: number, to: number, y: (x: number) => number, h: number): string {
  let d = "";
  let i = 0;
  for (let x = from; x <= to; x += h * 0.55, i++) {
    const tall = h * (0.78 + ((i * 7) % 5) * 0.09);
    const base = y(x) + ((i * 5) % 3) * 4;
    d += `M${num(x - h * 0.34)} ${num(base)}L${num(x)} ${num(base - tall)}L${num(x + h * 0.34)} ${num(base)}Z`;
  }
  return d;
}

export function landscape(): string {
  const { width: w, height: h } = SCENE;
  const yard = closed([at.top, mirror(at.top), mirror(at.high), mirror(at.low), mirror(at.bottom), at.bottom, at.low, at.high]);
  const sky =
    `<rect width="${w}" height="${h}" fill="#a9dbe8"/>` +
    ellipse(500, 190, 760, 130, "#cdebe6") +
    ellipse(620, 200, 560, 90, "#fdeec4") +
    `<circle cx="800" cy="66" r="58" fill="#fff3c2" opacity=".6"/><circle cx="800" cy="66" r="38" fill="#ffdf7e"/>` +
    cloud(90, 78, 1.25) + cloud(330, 48, 0.85) + cloud(585, 88, 1);
  const hills =
    plain(`M0 168Q90 92 210 140Q300 84 420 138Q540 98 640 142Q760 88 860 134Q940 104 1000 140V320H0Z`, "#a5cdb0") +
    plain(`M0 200Q130 138 280 184Q430 140 560 182Q720 136 860 184Q940 158 1000 178V340H0Z`, "#8fc487") +
    plain(forest(20, 300, (x) => 186 + Math.sin(x / 60) * 10, 34) + forest(700, 990, (x) => 184 + Math.sin(x / 50) * 9, 34), "#5e9c74") +
    plain(`M0 226Q200 186 500 206Q800 186 1000 222V${h}H0Z`, "#8cc05f");
  const outside =
    plain(forest(4, 130, (x) => 268 - x * 0.2, 46) + forest(872, 1000, (x) => 242 + (x - 872) * 0.2, 46), "#3f8455") +
    plain(`M0 ${h}V1010Q60 1075 150 1088H850Q940 1075 1000 1010V${h}Z`, "#79b153");

  const road = "M500 1104C486 1010 516 930 500 850S508 660 500 560";
  const lanes = "M500 646C420 648 330 652 176 660M500 646C580 648 670 652 824 660M176 392C168 520 182 640 176 800S180 900 200 930M824 392C832 520 818 640 824 800S820 900 800 930M500 800C420 792 300 800 176 794M500 800C580 792 700 800 824 794M500 934C420 926 320 936 200 930M500 934C580 926 680 936 800 930M176 392C250 396 330 394 372 440M824 392C750 396 670 394 628 440";
  const edge = dark(palette.sand, 0.16);
  const paths =
    stroke(lanes, edge, 30) +
    stroke(road, edge, 66) +
    ellipse(keepAt.x, keepAt.y + 6, 188, 104, edge) +
    ellipse(500, 958, 92, 34, edge) +
    stroke(lanes, palette.sand, 24) +
    stroke(road, palette.sand, 59) +
    ellipse(keepAt.x, keepAt.y + 4, 184, 99, palette.sand) +
    ellipse(500, 957, 88, 30, palette.sand);

  // Stałe rozsianie: grafika musi być taka sama przy każdym rysowaniu.
  let tufts = "";
  let petals = "";
  let pebbles = "";
  for (let i = 0; i < 90; i++) {
    const x = 60 + ((i * 367) % 880);
    const y = 290 + ((i * 211) % 740);
    if (i % 3 === 0) petals += `M${x} ${y}h.1`;
    else tufts += `M${x - 4} ${y - 6}l3 6l2 -8l2 8l4 -6`;
    if (i % 5 === 0) pebbles += `M${480 + ((i * 13) % 42)} ${600 + ((i * 71) % 480)}h4`;
  }
  const yardArt =
    fill(yard, "#a5d06c", 0) +
    ellipse(330, 420, 210, 90, "#b3da79") +
    ellipse(700, 760, 230, 120, "#b3da79") +
    ellipse(220, 900, 170, 80, "#9bc963") +
    stroke(tufts, "#7fb24e", 2.4) +
    paths +
    stroke(petals, "#fff6d8", 6) +
    stroke(pebbles, "#cfae74", 5);

  const well =
    ellipse(500, 966, 25, 12, dark(palette.sand, 0.25)) +
    fill("M478 950v12a22 10 0 0 0 44 0v-12a22 10 0 0 1 -44 0Z", "#b9b4b5") +
    `<ellipse cx="500" cy="950" rx="22" ry="10" fill="#5aa7c4" stroke="#8b8794" stroke-width="4"/>` +
    stroke("M480 950V914M520 950V914", palette.timber, 4) +
    fill("M470 918L500 896L530 918Z", palette.roofHouse) +
    stroke("M500 916v20", "#5b4a44", 2);
  const greenery =
    tree(364, 1002, 62) + bush(402, 1010, 14) + tree(636, 1004, 58, "#86ad3e") + bush(598, 1012, 13) +
    tree(368, 322, 60, "#86ad3e") + tree(634, 318, 64) + bush(394, 332, 13) + bush(608, 330, 12) +
    tree(72, 366, 50) + tree(930, 366, 52, "#86ad3e") + bush(66, 926, 14) + bush(934, 926, 14, light(palette.leaf, 0.12));
  return sky + hills + outside + yardArt + well + greenery;
}
