import type { GameView } from "../../app/types";
import type { GameConfig } from "../../game/config";
import { findCastle } from "../../game/rules";
import type { Place } from "../../game/types";
import type { Point, SceneArt } from "../art/types";
import type { Component } from "../component";
import { el, setHtml } from "../dom";
import "./castle-view.css";
import { buildProgress } from "../format";
import { placeLabel, placeStatus, shortDuration, type PlaceStatus } from "./place-status";

interface Spot {
  place: Place;
  button: HTMLButtonElement;
  plate: HTMLElement;
  label: HTMLElement;
  bar: HTMLElement;
  /** Grafika miejsca; mury rysują się w osobnych warstwach. */
  layer: Element | null;
}

/** Kilof na plakietce burzonego budynku: kolor to za mało, żeby odróżnić burzenie od budowy. */
const PICKAXE =
  '<svg class="castle-pickaxe" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path transform="rotate(40 8 8)" d="M1 5.5q7-6 14 0M8 3v12"/></svg>';

export function createCastleView(
  art: SceneArt,
  config: GameConfig,
  onSelect: (place: Place) => void,
): Component & { setSelected(place: Place | null): void } {
  const root = el("div", "castle");
  const stage = el("div", "castle-stage");
  root.append(stage);

  const points = new Map<Place, Point>([["keep", art.keep], ["walls", art.walls]]);
  art.plots.slice(0, config.plots.max).forEach((point, plot) => points.set(plot, point));
  const inScene = [...points].filter(([place]) => place !== "walls").sort(([, a], [, b]) => a.y - b.y);

  stage.innerHTML =
    `<svg class="castle-scene" viewBox="0 0 ${art.width} ${art.height}" aria-hidden="true">` +
    `<g>${art.landscape()}</g><g data-layer="back"></g>` +
    inScene
      .map(([place, { x, y }]) => {
        const [rx, ry] = place === "keep" ? [165, 58] : [80, 34];
        return (
          `<g data-place="${place}" transform="translate(${x} ${y})">` +
          `<ellipse class="castle-ring" rx="${rx}" ry="${ry}"/><g></g></g>`
        );
      })
      .join("") +
    `<g data-layer="front"></g></svg>`;
  const back = stage.querySelector('[data-layer="back"]')!;
  const front = stage.querySelector('[data-layer="front"]')!;

  const spots: Spot[] = [...points].map(([place, { x, y }]) => {
    const kind = typeof place === "number" ? "plot" : place;
    const button = el("button", `castle-spot is-${kind}`);
    button.type = "button";
    button.style.left = `${(x / art.width) * 100}%`;
    button.style.top = `${(y / art.height) * 100}%`;
    // Kolejność w DOM to kolejność klawisza Tab, a bliższe miejsca mają leżeć na wierzchu.
    button.style.zIndex = String(Math.round(y));
    button.addEventListener("click", () => onSelect(place));
    const plate = el("span", "castle-plate num");
    const label = el("span", "castle-plate-label");
    const bar = el("span", "castle-plate-bar");
    bar.append(el("span"));
    plate.append(label, bar);
    button.append(plate);
    stage.append(button);
    const layer = stage.querySelector(`[data-place="${place}"] > g`);
    return { place, button, plate, label, bar, layer };
  });

  function placeArt({ place, type, level, locked, construction, demolition }: PlaceStatus): string {
    let base = locked ? art.lockedPlot() : art.emptyPlot();
    if (level > 0 && type && type !== "walls") base = art.building(type, level);
    if (demolition) return `<g opacity="0.55">${base}</g>${art.scaffold()}`;
    if (!construction) return base;
    // Nowy budynek prześwituje przez rusztowanie; znak „+” zachęcałby do stawiania na zajętej parceli.
    if (level === 0 && construction.type !== "walls") {
      base = `<g opacity="0.45">${art.building(construction.type, 1)}</g>`;
    }
    // Rusztowanie ma rozmiar parceli, a Zamek jest większy.
    return base + (place === "keep" ? `<g transform="scale(1.6)">${art.scaffold()}</g>` : art.scaffold());
  }

  function plateHtml({ level, construction, demolition, queued }: PlaceStatus, time: number): string {
    const parts: string[] = [];
    if (level > 0) parts.push(`<b>${level}</b>`);
    if (construction) parts.push(`<span class="castle-time">${shortDuration(construction.endsAt - time)}</span>`);
    if (demolition) parts.push(`${PICKAXE}<span class="castle-time">${shortDuration(demolition.endsAt - time)}</span>`);
    if (queued > 0) parts.push(`<span class="castle-queued">+${queued}</span>`);
    return parts.join("");
  }

  return {
    el: root,
    update({ config, state, castleId }: GameView) {
      const castle = findCastle(state, castleId);
      if (!castle) return;
      for (const { place, button, plate, label, bar, layer } of spots) {
        const status = placeStatus(config, castle, place);
        if (layer) {
          // Klucz zamiast porównania znaczników: tworzenie grafiki co sekundę dla 25 miejsc kosztuje.
          const key = `${status.locked}|${status.level > 0 ? status.type : ""}|${status.level}|${status.construction !== null}|${status.demolition !== null}`;
          if (layer.getAttribute("data-key") !== key) {
            layer.setAttribute("data-key", key);
            layer.innerHTML = placeArt(status);
          }
        } else if (back.getAttribute("data-key") !== String(status.level)) {
          back.setAttribute("data-key", String(status.level));
          back.innerHTML = art.wallsBack(status.level);
          front.innerHTML = art.wallsFront(status.level);
        }

        const html = plateHtml(status, state.time);
        setHtml(label, html);
        plate.hidden = html === "";
        plate.classList.toggle("is-demolition", status.demolition !== null);
        const work = status.construction ?? status.demolition;
        bar.hidden = !work;
        if (work) {
          const width = `${(buildProgress(work, state.time) * 100).toFixed(1)}%`;
          const fill = bar.firstElementChild as HTMLElement;
          if (fill.style.width !== width) fill.style.width = width;
        }
        const description = placeLabel(status, state.time);
        if (button.getAttribute("aria-label") !== description) button.setAttribute("aria-label", description);
      }
    },
    setSelected(selected) {
      for (const { place, button, layer } of spots) {
        const isSelected = place === selected;
        button.classList.toggle("is-selected", isSelected);
        button.setAttribute("aria-pressed", String(isSelected));
        layer?.parentElement?.classList.toggle("is-selected", isSelected);
        // Marginesy przewijania w CSS omijają pasek surowców i arkusz panelu.
        if (isSelected) button.scrollIntoView({ block: "nearest" });
      }
    },
  };
}
