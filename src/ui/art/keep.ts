import {
  box,
  closed3,
  cone,
  crown,
  cylinder,
  dark,
  faceArch,
  faceLine,
  fill,
  gableRoof,
  hipRoof,
  light,
  num,
  project,
  stroke,
  windows,
  type Solid,
} from "./geometry";
import { stageOf } from "./buildings";
import { bush, flag, ground, palette } from "./props";

export const KEEP_STAGES = [1, 4, 10, 16, 24] as const;

const WALL = "#e6d6b8";
const ROOF = palette.roofKeep;

/** Okrągła wieża; (x, y) na planie zamku, jak w `geometry`. */
function tower(px: number, py: number, r: number, h: number, roof: number, { gold = false, banner = false, z = 0 } = {}): string {
  const { x, y } = project([px, py, z]);
  const top = y - h;
  const slits = `M${num(x - r * 0.45)} ${num(top + 26)}v10M${num(x - r * 0.45)} ${num(top + h * 0.55)}v10`;
  return (
    cylinder(x, y, r, h, WALL) +
    stroke(slits, "#6b4a55", 4.5) +
    crown(x, top, r + 4, WALL) +
    cone(x, top - 5, r + 1, roof, ROOF) +
    (gold ? `<circle cx="${num(x)}" cy="${num(top - 5 - roof)}" r="4" fill="${palette.gold}" stroke="#9a6a1c" stroke-width="1.3"/>` : "") +
    (banner ? flag(x, top - roof - 3, 16, palette.flag, 0.85) : "")
  );
}

/** Blanki wzdłuż dwóch widocznych krawędzi bryły. */
function battlements({ x, y, z = 0, w, d, h }: Solid): string {
  const top = z + h;
  let left = "";
  let right = "";
  const teeth = Math.round(w / 15);
  for (let i = 0; i < teeth; i++) {
    const at = (i + 0.5) / teeth;
    const [u, v] = [x - w / 2 + w * at, y + d / 2 - d * at];
    left += closed3([u - 4, y + d / 2, top], [u + 4, y + d / 2, top], [u + 4, y + d / 2, top + 9], [u - 4, y + d / 2, top + 9]);
    right += closed3([x + w / 2, v + 4, top], [x + w / 2, v - 4, top], [x + w / 2, v - 4, top + 9], [x + w / 2, v + 4, top + 9]);
  }
  return fill(left, light(WALL, 0.25), 1.3) + fill(right, dark(WALL, 0.2), 1.3);
}

const masonry = ({ x, y, w, d, h }: Solid): string => {
  let marks = "";
  for (const [u, z] of [[-0.36, 0.3], [-0.2, 0.72], [0.12, 0.8], [0.34, 0.36], [0.3, 0.62]] as const) {
    marks += faceLine("L", y + d / 2, [x + w * u - 5, h * z], [x + w * u + 5, h * z]);
    marks += faceLine("R", x + w / 2, [y + d * u - 5, h * z], [y + d * u + 5, h * z]);
  }
  return stroke(marks, dark(WALL, 0.34), 2.6, 'opacity=".55"');
};

const gate = (plane: number, u: number, w: number, h: number): string =>
  fill(faceArch("L", plane, u, 0, w + 9, h + 6), light(WALL, 0.35), 1.6) +
  fill(faceArch("L", plane, u, 0, w, h), "#7b4a32", 2.4) +
  stroke(faceLine("L", plane, [u, 0], [u, h]) + faceLine("L", plane, [u - w / 2 + 2, h * 0.32], [u + w / 2 - 2, h * 0.32]), palette.gold, 2.4);

/** Proporzec zwisający na prawej ścianie. */
const banner = (plane: number, v: number, top: number, size: number): string =>
  fill(closed3([plane, v + size / 2, top], [plane, v - size / 2, top], [plane, v - size / 2, top - size * 1.9], [plane, v, top - size * 1.5], [plane, v + size / 2, top - size * 1.9]), palette.flag, 1.4) +
  stroke(closed3([plane, v, top - size * 0.35], [plane, v - size * 0.24, top - size * 0.75], [plane, v, top - size * 1.15], [plane, v + size * 0.24, top - size * 0.75]), palette.gold, 2.4);

function smallKeep(stage: 0 | 1): string {
  const main: Solid = stage === 0 ? { x: 4, y: 4, w: 92, d: 88, h: 62 } : { x: 2, y: 2, w: 104, d: 98, h: 74 };
  const { x, y, w, d, h } = main;
  const [front, right] = [y + d / 2, x + w / 2];
  let out = ground(126, 126, "#d9c79c");
  out += stage === 0 ? tower(-36, -36, 24, 118, 56, { banner: true }) : tower(-42, -42, 26, 140, 60, { banner: true });
  out += box(main, WALL) + masonry(main) + battlements(main);
  const hall: Solid = { x: x - 2, y: y - 2, z: h, w: w - 24, d: d - 24, h: 16 };
  out += box(hall, WALL) + hipRoof({ ...hall, z: h + 16, h: stage === 0 ? 52 : 56 }, ROOF, 7);
  out += gate(front, x - 6, 26, 36);
  out += windows(faceArch("L", front, x + 30, 26, 11, 20) + faceArch("R", right, y + 28, 26, 11, 20) + faceArch("R", right, y - 28, 26, 11, 20));
  out += banner(right, y, h - 10, 17);
  if (stage === 1) {
    out += tower(-50, 52, 19, 92, 44) + tower(54, -48, 19, 92, 44);
    // Ganek przy wejściu.
    out += gableRoof({ x: x - 6, y: front + 6, z: 42, w: 36, d: 16, h: 18 }, ROOF, WALL, { over: 3, tiles: 0 });
  } else {
    // Drewniana przybudówka: ślad skromnych początków.
    const shed: Solid = { x: 62, y: -10, w: 22, d: 46, h: 24 };
    out += box(shed, palette.plank) + fill(closed3([50, 18, 40], [78, 18, 22], [78, -38, 22], [50, -38, 40]), palette.roofHouse);
  }
  return out + bush(-92, 12, 13) + bush(86, 24, 12);
}

function grandKeep(stage: 2 | 3 | 4): string {
  const rank = stage - 2;
  const h = 48 + rank * 6;
  const ward: Solid = { x: 0, y: 0, w: 120, d: 120, h };
  const rich = { gold: stage === 4 };
  const corner = 84 + rank * 14;
  let out = ground(126, 126, "#d9c79c");
  out += box(ward, WALL, "#d9c79c");

  const inner: Solid = { x: -6, y: -6, z: h, w: 72, d: 72, h: 108 + rank * 4 };
  const top = h + inner.h;
  out += box(inner, WALL);
  const [face, side] = [30, 30];
  out += windows(
    faceArch("L", face, -20, top - 34, 11, 21) + faceArch("L", face, 6, top - 34, 11, 21) + faceArch("R", side, 10, top - 34, 11, 21) + faceArch("R", side, -20, top - 34, 11, 21),
  );
  out += stroke(faceLine("L", face, [-42, top - 46], [30, top - 46]) + faceLine("R", side, [30, top - 46], [-42, top - 46]), dark(WALL, 0.25), 3.5);
  out += battlements(inner);
  const hall: Solid = { x: -6, y: -6, z: top, w: 50, d: 50, h: 10 };
  out += box(hall, WALL) + hipRoof({ ...hall, z: top + 10, h: 72 + rank * 2 }, ROOF, 7);
  const peak = project([-6, -6, top + 82 + rank * 2]);
  out += flag(peak.x, peak.y + 3, 22 - rank * 2, palette.gold);
  // Wieżyczki nadwieszone na rogach.
  if (stage >= 3) out += tower(-42, 30, 12, 58, 34, { ...rich, z: top - 44 }) + tower(30, -42, 12, 58, 34, { ...rich, z: top - 44 });

  out += masonry(ward) + battlements(ward);
  if (stage === 4) out += stroke(faceLine("L", 60, [-58, h - 3], [58, h - 3]) + faceLine("R", 60, [58, h - 3], [-58, h - 3]), palette.gold, 3.4);
  out += tower(-58, 58, 23, corner, 48 + rank * 6, rich) + tower(58, -58, 23, corner + 16, 48 + rank * 6, rich);
  out += gate(60, 0, 28, 38);
  out += banner(60, 2, h - 7, 17);
  if (stage >= 3) out += banner(60, 27, h - 9, 13) + banner(60, -23, h - 9, 13);
  out += tower(56, 56, 19, corner - 20, 42 + rank * 5, rich);
  return out + bush(-90, 30, 11) + bush(92, 28, 12);
}

export function keepArt(level: number): string {
  const stage = stageOf(level, KEEP_STAGES);
  return stage <= 1 ? smallKeep(stage as 0 | 1) : grandKeep(stage as 2 | 3 | 4);
}
