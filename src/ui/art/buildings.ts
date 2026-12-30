import type { BuildingType } from "../../game/types";
import {
  box,
  closed3,
  cone,
  cylinder,
  dark,
  ellipse,
  faceArch,
  faceLine,
  faceRect,
  fill,
  gableRoof,
  hipRoof,
  light,
  line3,
  num,
  project,
  stroke,
  vault,
  windows,
  type Face,
  type Solid,
  type Vec,
} from "./geometry";
import { barrel, bush, flag, ground, log, palette, pine, rock, smoke, tree } from "./props";

export type PlotBuilding = Exclude<BuildingType, "keep" | "walls">;

/** Od tych poziomów budynek wygląda okazalej. To wygląd, nie balans. */
export const BUILDING_STAGES = [1, 5, 10, 20] as const;

/** Numer etapu wyglądu od 0. */
export const stageOf = (level: number, stages: readonly number[]): number =>
  Math.max(0, stages.filter((from) => level >= from).length - 1);

type Stage = 0 | 1 | 2 | 3;

const door = (face: Face, plane: number, u: number, w: number, h: number, color = "#8a4b2e"): string =>
  fill(faceArch(face, plane, u, 0, w, h), face === "L" ? color : dark(color, 0.2), 2.2);

const beams = (d: string, color: string = palette.timber): string => stroke(d, color, 2.8);

function house(stage: Stage): string {
  const main: Solid = [
    { x: -2, y: -2, w: 56, d: 54, h: 30 },
    { x: 4, y: 0, w: 56, d: 58, h: 34 },
    { x: 4, y: 0, w: 58, d: 60, h: 56 },
    { x: 8, y: 0, w: 54, d: 60, h: 58 },
  ][stage] as Solid;
  const { x, y, w, d, h } = main;
  const front = y + d / 2;
  const right = x + w / 2;
  const roofHeight = [38, 40, 42, 40][stage] ?? 38;
  let out = ground(80, 80, "#dcd48a") + bush(-52, -6, 9);

  if (stage >= 1) {
    // Przybudówka po lewej stronie.
    const wing: Solid = { x: -24, y: 10, w: 30, d: 44, h: stage >= 2 ? 36 : 22 };
    const wingFront = wing.y + wing.d / 2;
    out += box(wing, palette.plaster);
    out += beams(faceLine("L", wingFront, [-38, 0], [-38, wing.h], [-10, wing.h]));
    out += windows(faceRect("L", wingFront, -26, wing.h * 0.4, 9, 11));
    out += gableRoof({ ...wing, z: wing.h, h: stage === 3 ? 34 : 24 }, dark(palette.roofHouse, 0.1), palette.plaster, { over: 4 });
  }

  out += stage >= 2 ? box({ ...main, h: 24 }, "#d9c3a0") : "";
  const base = stage >= 2 ? 24 : 0;
  const grow = stage >= 2 ? 3 : 0;
  const upper: Solid = { x: x + grow / 2, y: y + grow / 2, z: base, w: w + grow, d: d + grow, h: h - base };
  const [uf, ur] = [front + grow, right + grow];
  out += box(upper, palette.plaster);
  out += beams(
    faceLine("L", uf, [x - w / 2, h], [x - w / 2, base], [ur, base], [ur, h], [x - w / 2, h]) +
      faceLine("R", ur, [uf, base], [y - d / 2, base], [y - d / 2, h]) +
      faceLine("R", ur, [y, base], [y, h]) +
      (stage >= 2 ? faceLine("L", uf, [x, base], [x, h]) + faceLine("R", ur, [uf, base], [y, h], [y - d / 2, base]) : ""),
  );
  out += door("L", front, x + (stage >= 2 ? 10 : -10), 16, 21, "#4f7f8c");
  if (stage < 2) {
    out += windows(faceRect("L", front, x + 13, 10, 12, 12) + faceRect("R", right, y + 13, 10, 11, 12) + faceRect("R", right, y - 13, 10, 11, 12));
  } else {
    out += windows(
      faceRect("L", uf, x - 14, 34, 11, 13) + faceRect("L", uf, x + 15, 34, 11, 13) + faceRect("R", ur, y + 15, 34, 11, 13) + faceRect("R", ur, y - 14, 34, 11, 13),
    );
    out += windows(faceRect("R", right, y + 14, 7, 10, 10) + faceRect("R", right, y - 12, 7, 10, 10));
  }
  out += gableRoof({ ...upper, z: h, h: roofHeight }, palette.roofHouse, palette.plaster, { over: 7 });
  const gableTop = project([upper.x, uf, h + roofHeight * 0.36]);
  out += `<circle cx="${num(gableTop.x)}" cy="${num(gableTop.y)}" r="5" fill="#ffd66e" stroke="#6b4030" stroke-width="2.2"/>`;
  if (stage >= 1) {
    // Lukarna na połaci.
    const dormer: Solid = { x: ur - 10, y: y + 2, z: h + 2, w: 16, d: 18, h: 13 };
    out += box(dormer, palette.plaster) + windows(faceRect("R", ur - 2, y + 2, h + 5, 9, 8));
    out += gableRoof({ ...dormer, z: h + 15, h: 11 }, palette.roofHouse, palette.plaster, { gable: "R", over: 3, tiles: 0 });
  }
  out += box({ x: x + 13, y: y - d / 2 + 10, z: h + roofHeight * 0.45, w: 10, d: 10, h: roofHeight * 0.55 + 4 }, "#b0705a");
  const top = project([x + 13, y - d / 2 + 10, h + roofHeight + 4]);
  out += smoke(top.x, top.y + 4);
  if (stage === 3) {
    out += cylinder(-54, 4, 13, 62, palette.plaster) + windows(`M-59 -34h8v11h-8Z`) + cone(-54, -56, 18, 36, palette.roofHouse) + flag(-54, -90, 12, palette.gold, 0.6);
  }
  out += bush(50, 14, 9) + ellipse(47, 8, 2, 2, "#e85d75") + ellipse(53, 10, 2, 2, "#fff0b0") + ellipse(50, 14, 2, 2, "#e85d75");
  if (stage >= 2) out += bush(-34, 26, 7) + ellipse(-36, 22, 2, 2, "#e85d75") + ellipse(-31, 24, 2, 2, "#fff0b0");
  return out;
}

const cabin = (solid: Solid): string => {
  const { x, y, w, d, h } = solid;
  let seams = "";
  for (let z = 7; z < h; z += 7) {
    seams += faceLine("L", y + d / 2, [x - w / 2, z], [x + w / 2, z]) + faceLine("R", x + w / 2, [y - d / 2, z], [y + d / 2, z]);
  }
  return box(solid, palette.wood) + stroke(seams, dark(palette.wood, 0.4), 1.8, 'opacity=".7"');
};

function woodcutter(stage: Stage): string {
  let out = ground(80, 80, "#cdbf7c");
  out += pine(-46, -10, [78, 88, 96, 104][stage] ?? 78);
  if (stage >= 1) out += pine(-22, -26, stage >= 2 ? 108 : 96);
  if (stage >= 2) out += pine(48, -14, 88);

  const main: Solid = [
    { x: -10, y: -12, w: 50, d: 44, h: 25 },
    { x: -8, y: -12, w: 54, d: 48, h: 30 },
    { x: -8, y: -12, w: 56, d: 50, h: 36 },
    { x: -8, y: -12, w: 58, d: 52, h: 54 },
  ][stage] as Solid;
  const { x, y, w, d, h } = main;
  const [front, right] = [y + d / 2, x + w / 2];
  out += cabin(main) + door("L", front, x - 8, 15, 20, "#6d3d2a");
  out += windows(faceRect("L", front, x + 14, 10, 11, 10) + faceRect("R", right, y, 10, 13, 10));
  if (stage === 3) {
    out += windows(faceRect("L", front, x - 13, 34, 12, 11) + faceRect("L", front, x + 13, 34, 12, 11) + faceRect("R", right, y, 34, 13, 11));
  }
  const roof = [30, 34, 36, 38][stage] ?? 30;
  out += gableRoof({ ...main, z: h, h: roof }, palette.roofWood, palette.wood, { gable: "R", over: 7 });
  // Piła na szczycie wyróżnia warsztat drwala nawet w małym rozmiarze.
  const saw = project([right + 1, y, h + roof * 0.32]);
  if (stage >= 2) out += sawBlade(saw.x, saw.y, 9);

  if (stage >= 1) {
    const shed: Solid = { x: 28, y: -20, w: 24, d: 36, h: stage >= 2 ? 26 : 22 };
    out += stroke(line3([35, -4, 0], [35, -4, shed.h]) + line3([35, -34, 0], [35, -34, shed.h]) + line3([18, -4, 0], [18, -4, shed.h]), palette.timber, 4);
    out += fill(closed3([14, 0, shed.h + 10], [40, 0, shed.h - 2], [40, -40, shed.h - 2], [14, -40, shed.h + 10]), light(palette.roofWood, 0.1));
  }

  // Sterta pni rośnie z etapem.
  const rows = [[3], [3, 2], [4, 3, 2], [4, 3, 2, 1]][stage] ?? [3];
  rows.forEach((count, row) => {
    for (let i = 0; i < count; i++) {
      const v = 6 + (i + row / 2) * 11 - (count + row) * 0.5;
      const z = 6 + row * 9.5;
      out += log([0, v + 13, z], [33, v + 13, z], 6);
    }
  });
  const stump = project([-34, 34, 0]);
  out += cylinder(stump.x, stump.y, 9, 8, palette.wood, "#f5d59a");
  out += stroke(`M${num(stump.x + 1)} ${num(stump.y - 9)}l12 -17`, "#7a4a30", 3) + fill(`M${num(stump.x + 8)} ${num(stump.y - 26)}l12 3l-6 10l-8 -6Z`, "#cfd6de");
  return out;
}

function sawBlade(x: number, y: number, r: number): string {
  let teeth = "";
  for (let i = 0; i < 20; i++) {
    const angle = (Math.PI * i) / 10;
    const reach = i % 2 ? r : r * 1.28;
    teeth += `${i ? "L" : "M"}${num(x + Math.cos(angle) * reach)} ${num(y + Math.sin(angle) * reach)}`;
  }
  return fill(`${teeth}Z`, "#dfe4ea") + ellipse(x, y, r * 0.3, r * 0.3, "#7a4a30");
}

const block = (x: number, y: number, z: number, size = 15): string =>
  box({ x, y, z, w: size, d: size, h: size * 0.8 }, "#c3c5cc", "#eceef0");

/** Żuraw z zawieszonym blokiem kamienia: znak rozpoznawczy kamieniarza. */
function crane(x: number, y: number, h: number, reach: number): string {
  const tip = { x: x + reach, y: y - h * 0.94 };
  return (
    stroke(`M${num(x - 9)} ${num(y + 3)}L${num(x)} ${num(y - h * 0.5)}L${num(x + 11)} ${num(y + 4)}`, palette.timber, 4) +
    stroke(`M${num(x)} ${num(y)}V${num(y - h)}M${num(x - reach * 0.4)} ${num(y - h * 0.66)}L${num(tip.x)} ${num(tip.y)}M${num(x)} ${num(y - h * 0.4)}L${num(x + reach * 0.55)} ${num(y - h * 0.83)}`, dark(palette.wood, 0.3), 8) +
    stroke(`M${num(x)} ${num(y)}V${num(y - h)}M${num(x - reach * 0.4)} ${num(y - h * 0.66)}L${num(tip.x)} ${num(tip.y)}M${num(x)} ${num(y - h * 0.4)}L${num(x + reach * 0.55)} ${num(y - h * 0.83)}`, palette.plank, 5) +
    stroke(`M${num(tip.x)} ${num(tip.y)}V${num(tip.y + h * 0.34)}`, "#5b4a44", 2) +
    fill(`M${num(tip.x - 9)} ${num(tip.y + h * 0.34)}h18v13h-18Z`, "#dcdee3")
  );
}

function quarry(stage: Stage): string {
  let out = ground(80, 80, "#cfc8bb");
  out += rock(-30, -8, 62, [44, 58, 74, 88][stage] ?? 44);
  if (stage >= 1) out += rock(2, -20, 58, [0, 48, 62, 100][stage] ?? 48, "#94969f");
  if (stage >= 2) out += rock(-56, 4, 30, 36, "#b4b5bb");

  const hut: Solid = [
    { x: 10, y: -20, w: 38, d: 34, h: 22 },
    { x: 12, y: -20, w: 42, d: 36, h: 27 },
    { x: 12, y: -20, w: 46, d: 40, h: 34 },
    { x: 8, y: -18, w: 46, d: 40, h: 50 },
  ][stage] as Solid;
  const { x, y, w, d, h } = hut;
  const [front, right] = [y + d / 2, x + w / 2];
  const wall = stage >= 2 ? "#d3cfc8" : palette.plank;
  out += box(hut, wall) + door("L", front, x + 5, 14, 19, "#5b5365") + windows(faceRect("R", right, y, 9, 13, 11));
  if (stage === 3) out += windows(faceRect("L", front, x - 11, 31, 11, 12) + faceRect("L", front, x + 11, 31, 11, 12) + faceRect("R", right, y, 31, 13, 12));
  out += stage === 3 ? hipRoof({ ...hut, z: h, h: 40 }, palette.roofQuarry) : gableRoof({ ...hut, z: h, h: 24 + stage * 3 }, palette.roofQuarry, wall, { gable: "R" });

  const blocks: Vec[] = [[14, 26, 0], [32, 26, 0], [23, 26, 12]];
  if (stage >= 1) blocks.splice(0, 0, [32, 8, 0]);
  if (stage >= 2) blocks.splice(1, 0, [32, 8, 12]);
  for (const [bx, by, bz] of blocks) out += block(bx, by, bz);
  // Gotowa kolumna: wyrób mistrza.
  if (stage === 3) out += cylinder(58, 14, 9, 5, "#d5d6db") + cylinder(58, 10, 6, 38, "#eceef0") + cylinder(58, -28, 9, 5, "#d5d6db");
  out += crane(-42, 16, [58, 76, 94, 108][stage] ?? 58, [30, 34, 38, 40][stage] ?? 30);
  return out;
}

function field(x: number, y: number, w: number, d: number): string {
  const [x0, x1, y0, y1] = [x - w / 2, x + w / 2, y - d / 2, y + d / 2];
  let furrows = "";
  let ears = "";
  for (let v = y0 + 5; v < y1; v += 8) {
    furrows += line3([x0 + 3, v, 5], [x1 - 3, v, 5]);
    for (let u = x0 + 5; u < x1; u += 9) ears += line3([u, v, 5], [u, v, 11]);
  }
  return (
    box({ x, y, w, d, h: 4 }, "#c98a34", "#eebb3f") + stroke(furrows, "#c98a2b", 2.4) + stroke(ears, "#ffe07a", 3.4)
  );
}

/** Skrzydła są symetryczne wokół osi, bo CSS obraca je wokół środka własnego obrysu. */
function sails(x: number, y: number, r: number): string {
  let cloth = "";
  let arms = "";
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 5 + (Math.PI / 2) * i;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const p = (along: number, side: number): string => `${num(x + c * along - s * side)} ${num(y + s * along + c * side)}`;
    arms += `M${p(0, 0)}L${p(r, 0)}`;
    cloth += `M${p(r * 0.26, 0)}L${p(r, 0)}L${p(r, r * 0.3)}L${p(r * 0.26, r * 0.24)}Z`;
  }
  return `<g class="art-sails">${fill(cloth, "#fff6df", 1.4)}${stroke(arms, palette.timber, 2.8)}</g>` + ellipse(x, y, 3.6, 3.6, palette.timber);
}

function windmill(x: number, y: number, r: number, h: number, sail: number): string {
  const topR = r * 0.72;
  const body = `M${num(x - r)} ${num(y)}A${num(r)} ${num(r / 2)} 0 0 0 ${num(x + r)} ${num(y)}L${num(x + topR)} ${num(y - h)}H${num(x - topR)}Z`;
  const shade = `M${num(x + r * 0.25)} ${num(y + r * 0.48)}A${num(r)} ${num(r / 2)} 0 0 0 ${num(x + r)} ${num(y)}L${num(x + topR)} ${num(y - h)}H${num(x + topR * 0.25)}Z`;
  return (
    fill(body, "#f7e8c8") +
    `<path d="${shade}" fill="${dark("#f7e8c8", 0.2)}"/>` +
    fill(`M${num(x - 6)} ${num(y + r * 0.46)}v-14a6 6 0 0 1 12 0v14Z`, "#8a4b2e") +
    cone(x, y - h, topR + 4, r * 1.25, "#c8452f") +
    sails(x, y - h - 1, sail)
  );
}

function farm(stage: Stage): string {
  let out = ground(80, 80, "#a9b95a");
  if (stage === 0) {
    out += tree(-52, 2, 46);
  } else {
    const at = [[0, 0], [-42, -4], [-40, -4], [-40, -4]][stage] ?? [0, 0];
    out += windmill(at[0] ?? 0, at[1] ?? 0, [0, 17, 20, 22][stage] ?? 17, [0, 58, 74, 92][stage] ?? 58, [0, 30, 33, 34][stage] ?? 30);
  }
  if (stage === 3) out += cylinder(34, -32, 12, 62, "#d9c3a0") + cone(34, -92, 15, 20, palette.roofFarm);

  const barn: Solid = [
    { x: 0, y: -18, w: 44, d: 40, h: 24 },
    { x: 10, y: -18, w: 42, d: 38, h: 27 },
    { x: 9, y: -17, w: 46, d: 40, h: 36 },
    { x: 8, y: -16, w: 48, d: 42, h: 48 },
  ][stage] as Solid;
  const { x, y, w, d, h } = barn;
  const front = y + d / 2;
  const red = "#c8503a";
  out += box(barn, red);
  out += fill(faceRect("L", front, x, 0, 20, 20), "#e9674c", 1) + stroke(faceRect("L", front, x, 0, 20, 20) + faceLine("L", front, [x - 10, 0], [x + 10, 20]) + faceLine("L", front, [x + 10, 0], [x - 10, 20]), "#fff0cf", 2.6);
  out += stroke(faceLine("R", x + w / 2, [y + d / 2, 0], [y + d / 2, h]) + faceLine("L", front, [x - w / 2, 0], [x - w / 2, h]), "#fff0cf", 2.6);
  out += windows(faceRect("R", x + w / 2, y, 9, 13, 10), "#fff0cf");
  if (stage === 3) out += windows(faceRect("R", x + w / 2, y + 11, 27, 10, 9) + faceRect("R", x + w / 2, y - 11, 27, 10, 9), "#fff0cf");
  out += gableRoof({ ...barn, z: h, h: [28, 28, 32, 36][stage] ?? 28 }, palette.roofFarm, red, { over: 7, tiles: 5 });
  const loft = project([x, front, h + 10]);
  out += `<circle cx="${num(loft.x)}" cy="${num(loft.y)}" r="4.5" fill="#6b2f28" stroke="#fff0cf" stroke-width="2"/>`;

  out += field(4, 24, 68, 32);
  const hay = project([38, -8, 0]);
  if (stage < 3) out += fill(`M${num(hay.x - 12)} ${num(hay.y + 2)}q0 -20 12 -21q12 1 12 21q-12 6 -24 0Z`, "#f2c447") + stroke(`M${num(hay.x - 4)} ${num(hay.y - 10)}l-3 9M${num(hay.x + 3)} ${num(hay.y - 12)}l1 10`, "#c98a2b", 1.8);
  return out;
}

function storehouse(stage: Stage): string {
  let out = ground(80, 80);
  const main: Solid = [
    { x: -4, y: -8, w: 56, d: 50, h: 24 },
    { x: -2, y: -8, w: 62, d: 54, h: 30 },
    { x: 0, y: -8, w: 64, d: 56, h: 48 },
    { x: 4, y: -8, w: 64, d: 58, h: 58 },
  ][stage] as Solid;
  const { x, y, w, d, h } = main;
  const [front, right] = [y + d / 2, x + w / 2];
  const wall = "#e2b36c";
  const rise = [32, 35, 36, 38][stage] ?? 32;

  if (stage === 3) {
    // Boczna nawa z własnym, niższym dachem beczkowym.
    const wing: Solid = { x: -28, y: 6, w: 34, d: 50, h: 34 };
    out += box(wing, wall) + vault({ ...wing, z: 34, h: 22 }, palette.roofStore, wall) + windows(faceArch("L", 31, -30, 14, 12, 18));
  }
  out += box(main, wall);
  let planks = "";
  for (let u = -w / 2 + 9; u < w / 2; u += 9) planks += faceLine("L", front, [x + u, 0], [x + u, h]);
  for (let u = -d / 2 + 9; u < d / 2; u += 9) planks += faceLine("R", right, [y + u, 0], [y + u, h]);
  out += stroke(planks, dark(wall, 0.35), 1.4, 'opacity=".6"');
  if (stage >= 2) {
    out += fill(faceRect("L", front, x, 0, w, 11), "#c9c0b4") + fill(faceRect("R", right, y, 0, d, 11), dark("#c9c0b4", 0.24));
    out += stroke(faceLine("L", front, [x - w / 2, 29], [right, 29]) + faceLine("R", right, [front, 29], [y - d / 2, 29]), palette.timber, 4);
    out += windows(faceRect("R", right, y + 13, 33, 11, 10) + faceRect("R", right, y - 12, 33, 11, 10));
  }
  out += vault({ ...main, z: h, h: rise }, palette.roofStore, wall, 5);

  const gate = faceArch("L", front + 1, x, 0, 30, stage >= 2 ? 26 : 25);
  out += fill(gate, "#7b4a32", 2.6) + stroke(faceLine("L", front + 1, [x, 0], [x, 25]) + faceLine("L", front + 1, [x - 13, 8], [x + 13, 8]), "#d8a964", 2.2);
  out += fill(faceArch("L", front, x, h + 4, 15, 17), stage >= 2 ? "#5b3427" : "#ffd66e", 2.4);
  if (stage >= 2) {
    const beam = project([x, front + 14, h + 24]);
    const wallAt = project([x, front, h + 24]);
    out += stroke(`M${num(wallAt.x)} ${num(wallAt.y)}L${num(beam.x)} ${num(beam.y)}`, palette.timber, 4.5) + stroke(`M${num(beam.x)} ${num(beam.y)}v18`, "#5b4a44", 1.8);
    out += fill(`M${num(beam.x - 6)} ${num(beam.y + 18)}q6 -5 12 0l2 11h-16Z`, "#f0dcae");
  }
  if (stage === 3) out += flag(project([x, front, h + rise]).x, project([x, front, h + rise]).y - 2, 14, palette.gold, 0.6);

  // Towar przed magazynem.
  out += box({ x: 34, y: 14, w: 16, d: 16, h: 14 }, palette.plank);
  if (stage >= 1) out += box({ x: 34, y: 14, z: 14, w: 13, d: 13, h: 11 }, "#d9a35c");
  const [a, b] = [project([30, 34, 0]), project([-24, 34, 0])];
  out += barrel(a.x, a.y, 9, 18);
  if (stage >= 1) out += barrel(b.x, b.y, 9, 18);
  if (stage >= 2) out += fill(`M${num(a.x - 27)} ${num(a.y + 4)}q-3 -14 8 -15q11 1 8 15q-8 4 -16 0Z`, "#f0dcae") + stroke(`M${num(a.x - 23)} ${num(a.y - 8)}h8`, "#c8452f", 2.4);
  return out;
}

const painters: Record<PlotBuilding, (stage: Stage) => string> = { house, woodcutter, quarry, farm, storehouse };

export const plotBuilding = (type: PlotBuilding, level: number): string =>
  painters[type](stageOf(level, BUILDING_STAGES) as Stage);
