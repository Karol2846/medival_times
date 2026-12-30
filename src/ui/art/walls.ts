import { closed, cone, crown, cylinder, dark, fill, light, line, num, plain, stroke } from "./geometry";
import { stageOf } from "./buildings";
import { SCENE, wallCorners as at } from "./layout";
import { flag, palette } from "./props";
import type { Point } from "./types";

export const WALL_STAGES = [1, 4, 8, 12, 16] as const;

const mirror = (p: Point): Point => ({ x: SCENE.width - p.x, y: p.y });
const up = (p: Point, by: number): Point => ({ x: p.x, y: p.y - by });
const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

interface Look {
  stage: number;
  height: number;
  color: string;
}

function lookOf(level: number): Look {
  const stage = stageOf(level, WALL_STAGES);
  const height = Math.min(34 + level * 1.5, 60);
  const color = ["#b57a43", "#c9b08b", "#cdbfa9", "#d3c8b6", "#e3d6bd"][stage] ?? palette.stone;
  return { stage, height, color };
}

/** Ostrokół z pierwszych poziomów. */
function palisade(a: Point, b: Point, h: number, color: string): string {
  const count = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 13);
  let stakes = "";
  for (let i = 0; i <= count; i++) {
    const p = between(a, b, i / count);
    const tall = h + (i % 3 === 0 ? 4 : 0);
    stakes += `M${num(p.x - 6)} ${num(p.y)}V${num(p.y - tall + 8)}L${num(p.x)} ${num(p.y - tall)}L${num(p.x + 6)} ${num(p.y - tall + 8)}V${num(p.y)}Z`;
  }
  const rail = (t: number): string => line([up(a, h * t), up(b, h * t)]);
  return fill(stakes, color, 1.8) + stroke(rail(0.3) + rail(0.68), dark(color, 0.35), 5) + stroke(rail(0.31) + rail(0.69), light(color, 0.25), 2.4);
}

function merlons(a: Point, b: Point, h: number, color: string): string {
  const count = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 27));
  let teeth = "";
  for (let i = 0; i < count; i++) {
    const [p, q] = [between(a, b, (i + 0.22) / count), between(a, b, (i + 0.78) / count)];
    teeth += closed([up(p, h - 1), up(q, h - 1), up(q, h + 10), up(p, h + 10)]);
  }
  return fill(teeth, light(color, 0.2), 1.6);
}

function stones(a: Point, b: Point, h: number, color: string): string {
  const count = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 34);
  let marks = "";
  for (let i = 0; i < count; i++) {
    const t = (i + 0.3 + (i % 3) * 0.18) / count;
    const height = h * ([0.24, 0.62, 0.42][i % 3] ?? 0.4);
    marks += line([up(between(a, b, t), height), up(between(a, b, t + 0.36 / count), height)]);
  }
  return stroke(marks, dark(color, 0.32), 3, 'opacity=".5"');
}

/** Odcinek muru od `a` do `b`. Z tyłu widać chodnik na murze, z przodu tylko lico. */
function run(a: Point, b: Point, look: Look, back: boolean): string {
  const { height: h, stage } = look;
  if (stage === 0) return palisade(a, b, h, look.color);
  const slanted = Math.abs(a.y - b.y) > 5;
  const color = slanted ? dark(look.color, a.x + b.x < SCENE.width ? 0.05 : 0.18) : look.color;
  const face = fill(closed([a, b, up(b, h), up(a, h)]), color);
  const base = plain(closed([a, b, up(b, 8), up(a, 8)]), dark(color, 0.22));
  const trim = stage === 4 ? stroke(line([up(a, h - 7), up(b, h - 7)]), palette.gold, 4) : stage >= 2 ? stroke(line([up(a, h - 7), up(b, h - 7)]), dark(color, 0.2), 3) : "";
  if (!back) return merlons(a, b, h, color) + face + base + stones(a, b, h, color) + trim;
  const walk = fill(closed([up(a, h), up(b, h), up(b, h + 10), up(a, h + 10)]), light(color, 0.35), 1.2);
  return merlons(a, b, h + 9, dark(color, 0.1)) + walk + face + base + stones(a, b, h, color) + trim;
}

/** Bok sceny patrzymy wzdłuż muru, więc widać głównie jego wierzch. */
function side(a: Point, b: Point, look: Look): string {
  const { height: h, stage, color } = look;
  if (stage === 0) return palisade(a, b, h, color);
  const half = 11;
  const left = a.x < SCENE.width / 2;
  const [outer, inner] = left ? [-half, half] : [half, -half];
  let teeth = "";
  for (let y = a.y - h + 12; y < b.y - h; y += 27) {
    teeth += `M${num(a.x + outer - 4)} ${num(y)}h8v13h-8Z`;
  }
  return (
    fill(`M${num(a.x + outer)} ${num(a.y - h)}H${num(a.x + inner)}V${num(b.y)}H${num(a.x + outer)}Z`, light(color, 0.3)) +
    plain(`M${num(a.x + inner * 0.55)} ${num(a.y - h)}H${num(a.x + inner)}V${num(b.y)}H${num(a.x + inner * 0.55)}Z`, dark(color, left ? 0.24 : 0.1)) +
    fill(teeth, light(color, 0.1), 1.4)
  );
}

function wallTower(p: Point, look: Look, tall: number, r = 23): string {
  const { stage, color } = look;
  const h = look.height + tall;
  const { x, y } = p;
  if (stage === 0) {
    return cylinder(x, y, r - 6, h - 6, color) + stroke(`M${num(x - 5)} ${num(y - h + 24)}v9M${num(x + 6)} ${num(y - h + 24)}v9`, "#5d3626", 4) + cone(x, y - h + 6, r + 1, 26, palette.roofHouse);
  }
  const roof = stage >= 2 ? cone(x, y - h - 5, r - 1, 22 + stage * 4, stage >= 3 ? palette.roofKeep : palette.roofHouse) : "";
  const tip = y - h - 5 - (22 + stage * 4);
  return (
    cylinder(x, y, r, h, color) +
    stroke(`M${num(x - r * 0.4)} ${num(y - h * 0.62)}v12`, "#5b4656", 5) +
    crown(x, y - h, r + 3, color) +
    roof +
    (stage === 4 ? flag(x, tip + 2, 13, palette.gold, 0.75) : "")
  );
}

export function wallsBack(level: number): string {
  const look = lookOf(level);
  const { high, top, low } = at;
  // Wieże tuż przy dolnych parcelach są niskie, tylne mogą rosnąć swobodnie.
  const tall = look.stage === 0 ? 10 : 14 + look.stage * 7;
  const middle = { x: high.x, y: 640 };
  return (
    run(top, mirror(top), look, true) +
    run(high, top, look, true) +
    run(mirror(top), mirror(high), look, true) +
    wallTower(top, look, tall) +
    wallTower(mirror(top), look, tall) +
    side(high, low, look) +
    side(mirror(high), mirror(low), look) +
    wallTower(high, look, tall, 21) +
    wallTower(mirror(high), look, tall, 21) +
    (look.stage >= 2 ? wallTower(middle, look, 8, 19) + wallTower(mirror(middle), look, 8, 19) : "")
  );
}

function gatehouse(look: Look): string {
  const { stage, color, height } = look;
  const { gate } = at;
  const [left, right] = [gate.x, SCENE.width - gate.x];
  const wood = "#7b4a32";
  const h = height + 16 + stage * 3;
  const y = gate.y;
  const arch = `M466 ${y + 4}V${num(y - h + 44)}a34 26 0 0 1 68 0V${y + 4}Z`;
  const body =
    stage === 0
      ? fill(`M${left} ${num(y - h + 6)}H${right}v16H${left}Z`, color) + fill(`M452 ${num(y - h + 6)}L500 ${num(y - h - 24)}L548 ${num(y - h + 6)}Z`, palette.roofHouse)
      : merlons({ x: left, y }, { x: right, y }, h, color) + fill(`M${left} ${y}V${num(y - h)}H${right}V${y}Z`, color);
  // Skrzydła bramy są otwarte na boki, więc przez środek widać drogę.
  const opening =
    stage === 0
      ? ""
      : fill(arch, dark(color, 0.55), 3) + plain(`M472 ${y + 4}V${y - 14}Q500 ${y - 24} 528 ${y - 14}V${y + 4}Z`, "#dcc087");
  const leafTop = y - h + (stage === 0 ? 24 : 42);
  const leaves =
    fill(`M466 ${y + 4}V${num(leafTop)}L483 ${num(leafTop - 8)}V${y - 6}Z`, wood) +
    fill(`M534 ${y + 4}V${num(leafTop)}L517 ${num(leafTop - 8)}V${y - 6}Z`, dark(wood, 0.2)) +
    stroke(`M470 ${y - 16}L481 ${y - 22}M530 ${y - 16}L519 ${y - 22}`, palette.gold, 2.6);
  const crest =
    stage >= 1
      ? fill(`M488 ${num(y - h + 1)}h24v9q-1 9 -12 13q-11 -4 -12 -13Z`, palette.flag) + stroke(`M500 ${num(y - h + 6)}l3.5 5l-3.5 5l-3.5 -5Z`, palette.gold, 2.6)
      : "";
  const towerTall = 34 + stage * 5;
  return (
    body +
    opening +
    leaves +
    crest +
    wallTower({ x: left, y: y + 2 }, look, towerTall, 26) +
    wallTower({ x: right, y: y + 2 }, look, towerTall, 26) +
    (stage < 4 ? flag(left, y - height - towerTall - (stage === 0 ? 18 : stage === 1 ? 4 : 24 + stage * 4), 15) + flag(right, y - height - towerTall - (stage === 0 ? 18 : stage === 1 ? 4 : 24 + stage * 4), 15) : "")
  );
}

export function wallsFront(level: number): string {
  // Przód jest niższy niż tył, żeby nie zasłaniał dolnych parcel.
  const full = lookOf(level);
  const look = { ...full, height: Math.min(full.height, 44) };
  const { gate, bottom, low } = at;
  const tall = look.stage === 0 ? 6 : 8;
  return (
    run(low, bottom, look, false) +
    run(mirror(bottom), mirror(low), look, false) +
    wallTower(low, look, tall, 20) +
    wallTower(mirror(low), look, tall, 20) +
    run(bottom, gate, look, false) +
    run(mirror(gate), mirror(bottom), look, false) +
    wallTower(bottom, look, tall + 8) +
    wallTower(mirror(bottom), look, tall + 8) +
    gatehouse(look)
  );
}
