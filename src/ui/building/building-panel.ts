import type { GameController, GameView } from "../../app/types";
import { buildProblem, findCastle, levelAt, plannedCastle } from "../../game/rules";
import { RESOURCES, type Amounts, type BuildingType, type Castle, type Demolition, type Place } from "../../game/types";
import { toItems } from "../../game/units";
import type { SceneArt } from "../art/types";
import type { Component, Notify } from "../component";
import { formatDuration, formatNumber, formatShort, plural } from "../format";
import { el, iconSvg, setHtml } from "../dom";
import { sentence } from "../queue/labels";
import { ACTION_ERRORS, BUILDING_NAMES } from "../texts";
import "./building-panel.css";
import { createDemolition } from "./demolition";
import { benefits, missingResources, offers, typeAt, unlockingWallLevel, upgrades } from "./plan";

type PlotBuilding = Exclude<BuildingType, "keep" | "walls">;

/** Kolejność i opisy na liście wyboru dla pustej parceli. */
const CHOICES: [PlotBuilding, string][] = [
  ["woodcutter", "Dostarcza drewno na każdą budowę."],
  ["quarry", "Wydobywa kamień, najważniejszy dla murów."],
  ["farm", "Daje żywność, którą jedzą mieszkańcy."],
  ["house", "Mieszkańcy płacą podatki w złocie, ale też jedzą."],
  ["storehouse", "Zwiększa pojemność na każdy surowiec."],
];

const levels = (n: number): string => `${formatNumber(n)} ${plural(n, "poziom", "poziomy", "poziomów")}`;

const SHORTAGE =
  "Brakuje teraz podkreślonych surowców. I tak możesz dodać: koszt pobierze się przy starcie budowy, a kolejka poczeka.";

export function createBuildingPanel(
  art: SceneArt,
  controller: GameController,
  notify: Notify,
  onClose: () => void,
): Component & { open(place: Place): void; close(): void } {
  const root = el("section", "panel");
  root.hidden = true;
  root.setAttribute("aria-labelledby", "building-panel-title");

  const picture = el("div", "panel-picture");
  const title = el("h2");
  title.id = "building-panel-title";
  title.tabIndex = -1;
  const subtitle = el("div", "panel-sub num");
  const titleBox = el("div", "panel-title");
  titleBox.append(title, subtitle);
  const closeButton = el("button", "btn panel-close", "×");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "Zamknij panel");
  const head = el("div", "panel-head");
  head.append(picture, titleBox, closeButton);

  const status = el("div", "panel-status num");
  const table = el("table", "panel-table num");
  const offerList = el("div", "panel-offers");
  const choiceList = el("div", "panel-choices");
  const note = el("p", "panel-note");
  note.id = "building-panel-note";
  const demolition = createDemolition(controller, notify, () => render(controller.view));
  root.append(head, status, demolition.interrupt, table, offerList, choiceList, note, demolition.el);

  let place: Place | null = null;
  let opener: Element | null = null;

  const offerButtons = [0, 1, 2].map(() => {
    const button = el("button", "btn offer num");
    button.type = "button";
    button.setAttribute("aria-describedby", note.id);
    const slot = { button, type: "keep" as BuildingType, count: 0 };
    button.addEventListener("click", () => add(slot.type, slot.count));
    offerList.append(button);
    return slot;
  });

  const choiceButtons = CHOICES.map(([type, description]) => {
    const button = el("button", "btn choice num");
    button.type = "button";
    button.setAttribute("aria-describedby", note.id);
    button.innerHTML = plotPicture(type, 1);
    const body = el("span", "choice-body");
    button.append(body);
    button.addEventListener("click", () => add(type, 1));
    choiceList.append(button);
    return { button, body, type, description };
  });

  closeButton.addEventListener("click", dismiss);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || place === null) return;
    // Escape należy wtedy do okna, np. raportu.
    if (document.querySelector("dialog[open]")) return;
    dismiss();
  });

  function plotPicture(type: Exclude<BuildingType, "walls">, level: number): string {
    const box = type === "keep" ? "-150 -300 300 360" : "-78 -138 156 176";
    return `<svg viewBox="${box}" aria-hidden="true">${art.building(type, level)}</svg>`;
  }

  function pictureOf(type: BuildingType, level: number): string {
    if (type !== "walls") return plotPicture(type, Math.max(1, level));
    const { x, y } = art.walls;
    return `<svg viewBox="${x - 100} ${y - 130} 200 225" aria-hidden="true">${art.wallsFront(level)}</svg>`;
  }

  function costHtml(cost: Amounts, have: Amounts): string {
    const missing = missingResources(have, cost);
    const items = RESOURCES.filter((r) => cost[r] > 0).map(
      (r) =>
        `<span class="cost${missing.includes(r) ? " is-missing" : ""}">${iconSvg(art, r)}${formatShort(toItems(cost[r]))}` +
        `${missing.includes(r) ? '<span class="sr-only"> (brakuje)</span>' : ""}</span>`,
    );
    return `<span class="costs">${items.join(" ")}</span>`;
  }

  function add(type: BuildingType, count: number): void {
    if (place === null) return;
    const isNew = typeAt(plannedCastle(castleOf(controller.view)), place) === null;
    const result = controller.enqueue(place, type, count);
    const name = BUILDING_NAMES[type];
    if (!result.ok) notify(ACTION_ERRORS[result.error]);
    else notify(isNew ? `Dodano do kolejki: ${name}` : `Dodano ${levels(result.added)}: ${name}`);
    render(controller.view);
  }

  function render(view: GameView): void {
    if (place === null) return;
    const focused = document.activeElement;
    const castle = castleOf(view);
    const planned = plannedCastle(castle);
    const type = typeAt(planned, place);

    table.hidden = offerList.hidden = type === null;
    if (type !== null) renderBuilding(view, castle, place, type, levelAt(planned, place));
    else renderPlot(view, castle, planned, place as number);

    demolition.update(view, place);

    // Przycisk z focusem mógł zniknąć albo się wyłączyć, a wtedy klawiatura wraca na początek strony.
    if (focused instanceof HTMLButtonElement && root.contains(focused)) {
      if (focused.disabled || focused.offsetParent === null) title.focus({ preventScroll: true });
    }
  }

  function renderBuilding(view: GameView, castle: Castle, at: Place, type: BuildingType, plannedLevel: number): void {
    const { config, state, plan } = view;
    choiceList.hidden = true;
    // FIXME Szukanie burzenia po miejscu powtarza się w sześciu miejscach. Dodaj demolitionAt(castle, place) obok levelAt w src/game/rules.ts.
    const demolished = castle.demolitions.find((d) => d.place === at);
    // Stary budynek zniknie, zanim ruszy ten z kolejki.
    const level = demolished ? 0 : levelAt(castle, at);
    const { batches, limit, blocked } = upgrades(config, castle, { place: at, type });
    const next = batches[0] ?? blocked;

    setHtml(picture, pictureOf(type, level));
    setHtml(title, BUILDING_NAMES[type]);
    const plotName = typeof at === "number" ? ` · parcela ${at + 1}` : "";
    setHtml(subtitle, (level > 0 ? `Poziom ${level}` : "Jeszcze nie stoi") + plotName);

    const lines: string[] = demolished ? [demolitionLine(demolished, state.time)] : [];
    const construction = castle.constructions.find((c) => c.place === at);
    if (construction) {
      const left = formatDuration(construction.endsAt - state.time);
      lines.push(`Trwa budowa poziomu ${construction.level}, jeszcze ${left}`);
    }
    const queued = castle.queue.filter((q) => q.place === at);
    const last = queued.at(-1);
    if (last) {
      const endsAt = plan.get(last.id)?.endsAt ?? null;
      const end = endsAt === null ? "termin nieznany" : `gotowe za ${formatDuration(endsAt - state.time)}`;
      lines.push(`W kolejce ${levels(queued.length)}, do poziomu ${plannedLevel}: ${end}`);
    }
    setHtml(status, lines.map((line) => `<div>${line}</div>`).join(""));

    const columns: [string, number][] = [];
    if (level > 0) columns.push([`Teraz<br>(poz. ${level})`, level]);
    if (plannedLevel > level) columns.push([`W planie<br>(poz. ${plannedLevel})`, plannedLevel]);
    if (next) columns.push([`Następny<br>(poz. ${next.toLevel})`, next.toLevel]);
    const values = columns.map(([, l]) => benefits(config, type, l));
    const rows = benefits(config, type, Math.max(1, level)).map(({ label }, i) => {
      const cells = values.map((list) => `<td>${formatNumber(list[i]!.value)}</td>`).join("");
      return `<tr><th scope="row">${label}</th>${cells}</tr>`;
    });
    setHtml(
      table,
      `<thead><tr><th scope="col">Co daje?</th>${columns.map(([name]) => `<th scope="col">${name}</th>`).join("")}</tr></thead>` +
        `<tbody>${rows.join("")}</tbody>`,
    );

    const shownOffers = offers(type, batches);
    offerButtons.forEach((slot, i) => {
      const offer = shownOffers[i];
      const shown = offer ?? (i === 0 ? blocked : null);
      slot.type = type;
      slot.count = offer?.count ?? 1;
      slot.button.disabled = !offer;
      slot.button.hidden = !offer && i > 0;
      const isMax = offer && type !== "keep" && offer.count === batches.length && offer.count > 1;
      const name = isMax ? `+${slot.count}, do maks.` : `+${levels(slot.count)}`;
      const result = shown ? `do poz. ${shown.toLevel} · ${formatDuration(shown.duration)}` : "";
      setHtml(
        slot.button,
        `<span class="offer-top"><span>${name}</span><span>${result}</span></span>` +
          (shown ? costHtml(shown.cost, state.resources) : ""),
      );
    });

    const notes: string[] = [];
    if (batches.length === 0) notes.push(ACTION_ERRORS[limit]);
    if (shownOffers.some((o) => missingResources(state.resources, o.cost).length > 0)) notes.push(SHORTAGE);
    setHtml(note, notes.join(" "));
  }

  function renderPlot(view: GameView, castle: Castle, planned: Castle, plot: number): void {
    const { config, state } = view;
    setHtml(picture, "");
    setHtml(title, `Parcela ${plot + 1}`);
    setHtml(status, "");
    const demolished = castle.demolitions.find((d) => d.place === plot);
    const wallLevel = unlockingWallLevel(config, plot);
    const locked = !demolished && (wallLevel === null || levelAt(castle, "walls") < wallLevel);
    const problem = buildProblem(config, planned, { place: plot, type: CHOICES[0]![0] });
    setHtml(subtitle, demolished ? "Trwa burzenie, wybierz nowy budynek" : locked ? "Zamknięta" : "Pusta, wybierz budynek");

    if (demolished) {
      setHtml(picture, pictureOf(demolished.type, demolished.level));
      setHtml(status, `<div>${demolitionLine(demolished, state.time)} Nowy budynek poczeka w kolejce.</div>`);
    }
    if (locked) {
      const now = levelAt(castle, "walls");
      const inPlan = levelAt(planned, "walls");
      const walls = `Mury mają teraz poziom ${now}${inPlan > now ? `, a w planie ${inPlan}` : ""}.`;
      const opened = problem ? "" : " Możesz już zaplanować tu budynek: poczeka w kolejce na mury.";
      setHtml(
        status,
        `<div>${wallLevel === null ? ACTION_ERRORS.plotLocked : `Tę parcelę odblokują <b>mury na poziomie ${wallLevel}</b>. ${walls}${opened}`}</div>`,
      );
    }
    choiceList.hidden = problem !== null;
    if (problem) {
      setHtml(note, problem === "plotLocked" ? "" : ACTION_ERRORS[problem]);
      return;
    }

    let shortage = false;
    for (const { body, type, description } of choiceButtons) {
      const first = upgrades(config, castle, { place: plot, type }).batches[0];
      if (!first) continue;
      shortage ||= missingResources(state.resources, first.cost).length > 0;
      const owned = planned.buildings.filter((b) => b.type === type).length;
      setHtml(
        body,
        `<span class="offer-top"><span>${BUILDING_NAMES[type]}</span><span>${formatDuration(first.duration)}</span></span>` +
          `<small>${description}${owned > 0 ? ` Masz już ${owned}.` : ""}</small>` +
          costHtml(first.cost, state.resources),
      );
    }
    setHtml(note, shortage ? SHORTAGE : "");
  }

  function close(): void {
    if (place === null) return;
    const hadFocus = root.contains(document.activeElement) || document.activeElement === document.body;
    place = null;
    demolition.reset();
    root.hidden = true;
    if (hadFocus && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  function dismiss(): void {
    close();
    onClose();
  }

  return {
    el: root,
    update: render,
    open(next) {
      if (!root.contains(document.activeElement)) opener = document.activeElement;
      place = next;
      demolition.reset();
      root.hidden = false;
      render(controller.view);
      root.scrollTop = 0;
      title.focus({ preventScroll: true });
    },
    close,
  };
}

const demolitionLine = ({ type, level, endsAt }: Demolition, now: number): string =>
  sentence(`Trwa burzenie: ${BUILDING_NAMES[type]}, poziom ${level}, jeszcze ${formatDuration(endsAt - now)}`) +
  " Do końca budynek działa.";

const castleOf = (view: GameView): Castle => findCastle(view.state, view.castleId)!;
