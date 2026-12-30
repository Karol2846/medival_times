import type { GameView } from "../../app/types";
import { populationLimit, storageCapacity, findCastle } from "../../game/rules";
import { RESOURCES } from "../../game/types";
import { toItems } from "../../game/units";
import type { SceneArt } from "../art/types";
import type { Component } from "../component";
import { formatNumber, formatShort } from "../format";
import { el, iconSvg, setHtml } from "../dom";
import "./resource-bar.css";
import { resourceStatuses, type ResourceStatus } from "./resources";

const PEOPLE_ICON =
  '<svg class="res-icon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' +
  '<circle cx="9" cy="7.5" r="4"/><path d="M1.5 21c0-5 3-8 7.5-8s7.5 3 7.5 8z"/>' +
  '<circle cx="17.5" cy="9" r="3"/><path d="M18 21h4.5c0-4-1.6-6.8-5-6.8-.7 0-1.3.1-1.9.4C17.2 16.2 18 18.4 18 21z"/></svg>';

function rateHtml({ rate, full }: ResourceStatus): string {
  if (full) return "pełny";
  if (rate < 0) return `<span aria-hidden="true">▼</span> −${formatShort(-rate)}/h`;
  return `${rate > 0 ? "+" : ""}${formatShort(rate)}/h`;
}

export function createResourceBar(art: SceneArt): Component {
  const root = el("section", "hud");
  root.setAttribute("aria-label", "Surowce i mieszkańcy");

  const cells = RESOURCES.map((resource) => {
    const cell = el("div", "hud-cell");
    cell.style.setProperty("--res", `var(--${resource})`);
    const amount = el("div", "hud-amount num");
    amount.innerHTML = iconSvg(art, resource);
    const value = el("span");
    amount.append(value);
    const rate = el("div", "hud-rate num");
    const track = el("div", "hud-track");
    const fill = el("div", "hud-fill");
    track.append(fill);
    cell.append(amount, track, rate);
    root.append(cell);
    return { cell, value, rate, fill };
  });

  const people = el("div", "hud-people num");
  const peopleCount = el("span", "hud-people-count");
  const capacity = el("span", "hud-capacity");
  people.append(peopleCount, capacity);
  root.append(people);

  return {
    el: root,
    update({ config, state, castleId }: GameView) {
      resourceStatuses(config, state).forEach((status, i) => {
        const { cell, value, rate, fill } = cells[i]!;
        setHtml(value, formatShort(status.amount));
        setHtml(rate, rateHtml(status));
        cell.classList.toggle("is-full", status.full);
        cell.classList.toggle("is-falling", status.rate < 0);
        const width = `${(status.fill * 100).toFixed(1)}%`;
        if (fill.style.width !== width) fill.style.width = width;
      });
      const castle = findCastle(state, castleId);
      if (castle) {
        const limit = populationLimit(config, castle);
        setHtml(
          peopleCount,
          `${PEOPLE_ICON}<span>Mieszkańcy <b>${formatNumber(castle.population)}</b> / ${formatNumber(limit)}</span>`,
        );
      }
      setHtml(capacity, `Pojemność <b>${formatShort(toItems(storageCapacity(config, state)))}</b>`);
    },
  };
}
