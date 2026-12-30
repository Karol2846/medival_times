import { closed3, dark, fill, line3, plain, stroke, type Vec } from "./geometry";
import { ground, palette } from "./props";

const HALF = 40;
const diamond = (half: number, z = 0): Vec[] => [[-half, -half, z], [half, -half, z], [half, half, z], [-half, half, z]];

/** Wolna parcela: ubita ziemia, jasny obrys i okrągły znak z plusem. */
export function emptyPlot(): string {
  return (
    ground(HALF * 2, HALF * 2, "#dcbf83") +
    stroke(closed3(...diamond(HALF - 5)), "#fff4d2", 3.4, 'class="art-glow" stroke-dasharray="11 8"') +
    stroke("M0 4V-24", dark(palette.wood, 0.35), 9) +
    stroke("M0 4V-24", palette.wood, 6) +
    plain("M-16 8q16 7 32 0q-6 -7 -16 -7t-16 7Z", "#a98a58") +
    fill("M-25 -42a25 25 0 1 1 50 0a25 25 0 1 1 -50 0Z", palette.gold, 3) +
    stroke("M-11.5 -42H11.5M0 -53.5V-30.5", "#fffaf0", 8.5)
  );
}

/** Zamknięta parcela: zarośnięty kawałek łąki, prawie wtopiony w tło. */
export function lockedPlot(): string {
  return (
    `<path d="${closed3(...diamond(HALF - 4))}" fill="#97c461" opacity=".8"/>` +
    plain("M-24 8q-3 -11 8 -12q8 -9 17 -1q8 -3 11 5q9 1 8 8q-22 7 -44 0Z", "#84b352") +
    plain("M-15 -1q8 -8 14 -1q-8 -2 -14 1Z", "#a5cf6e") +
    stroke("M-34 6l3 -8l3 8M30 -4l3 -8l3 8M0 -14l3 -8l3 8", "#73a349", 2.6)
  );
}

/** Rusztowanie z przodu i z tyłu bryły, na tyle ażurowe, że widać budynek. */
export function scaffold(): string {
  const [h, r] = [92, 40];
  const post = (x: number, y: number, top = h): string => line3([x, y, 0], [x, y, top]);
  const rail = (z: number): string => line3([-r, r, z], [r, r, z], [r, -r, z]);
  const posts = post(-r, r) + post(0, r) + post(r, r, h + 6) + post(r, 0) + post(r, -r);
  const braces = line3([-r, r, 4], [0, r, 44]) + line3([r, 0, 44], [r, -r, 4]) + line3([0, r, 84], [r, r, 48]) + line3([r, r, 48], [r, 0, 84]);
  const deck = (z: number): string => {
    const planks = closed3([-r, r, z], [r, r, z], [r, -r, z], [r + 5, -r, z], [r + 5, r + 5, z], [-r, r + 5, z]);
    return fill(planks, "#e0ad68", 1.8);
  };
  let rungs = "";
  for (let z = 6; z < 46; z += 8) rungs += line3([-24, r + 6, z], [-13, r + 6, z]);
  const ladder = line3([-24, r + 6, 0], [-24, r + 6, 54]) + line3([-13, r + 6, 0], [-13, r + 6, 54]);
  return (
    stroke(braces, dark(palette.plank, 0.25), 3) +
    stroke(posts, dark(palette.plank, 0.45), 6.5) +
    stroke(posts, palette.plank, 4) +
    stroke(rail(h - 8), palette.plank, 3.4) +
    deck(46) +
    stroke(ladder + rungs, "#7a4a30", 2.8)
  );
}
