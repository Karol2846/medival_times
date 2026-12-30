import type { BuildingType } from "../../game/types";
import type { SceneArt } from "../art/types";
import { el } from "../dom";

// Grafika murów istnieje tylko w układzie całej sceny, więc miniatura ma własny, prosty rysunek.
const WALLS = `<svg viewBox="0 0 48 48"><path d="M5 40V17h6v5h5v-5h6v5h4v-5h6v5h5v-5h6v23z" fill="var(--stone)" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/><path d="M18 40v-6a6 6 0 0 1 12 0v6z" fill="var(--ink)"/><path d="M9 28h6M33 28h6M9 34h4M35 34h4" stroke="var(--ink)" stroke-width="1.4" stroke-linecap="round" opacity=".5"/></svg>`;

export interface Picture {
  el: HTMLElement;
  show(type: BuildingType, level: number): void;
}

/** Miniatura budynku, przerysowywana tylko po zmianie typu albo poziomu. */
export function createPicture(art: SceneArt): Picture {
  const node = el("span", "build-picture");
  node.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    el: node,
    show(type, level) {
      const next = `${type}:${level}`;
      if (next === shown) return;
      shown = next;
      if (type === "walls") node.innerHTML = WALLS;
      else {
        const box = type === "keep" ? "-155 -300 310 360" : "-80 -135 160 170";
        node.innerHTML = `<svg viewBox="${box}">${art.building(type, level)}</svg>`;
      }
    },
  };
}
