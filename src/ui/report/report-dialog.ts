import type { Report } from "../../game/report";
import type { Resource } from "../../game/types";
import type { SceneArt } from "../art/types";
import type { Component } from "../component";
import { formatDuration, formatNumber } from "../format";
import { el } from "../dom";
import { buildingLabel, levelsLabel, sentence } from "../queue/labels";
import { createPicture } from "../queue/picture";
import { RESOURCE_NAMES } from "../texts";
import "./report.css";
import { summarize } from "./summary";

/** Raport po powrocie. Element musi być w dokumencie, zanim da się go otworzyć. */
export function createReportDialog(art: SceneArt, onClose: () => void): Component {
  const dialog = el("dialog", "report");
  const title = el("h2", "", "Raport");
  title.id = "report-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const content = el("div", "report-content");
  const button = el("button", "btn btn-main report-close", "Wracam do zamku");
  button.type = "button";
  // Bez tego Chrome przy długim raporcie daje focus przewijanej treści.
  button.autofocus = true;
  dialog.append(content, button);
  let shown: Report | null = null;

  button.addEventListener("click", () => dialog.close());
  // Escape zamyka natywnie, więc obie drogi kończą się tym samym zdarzeniem.
  dialog.addEventListener("close", () => {
    if (shown) onClose();
  });

  return {
    el: dialog,
    update({ report, state }) {
      if (report === shown || (report && !dialog.isConnected)) return;
      shown = report;
      if (!report) {
        dialog.close();
        return;
      }
      content.replaceChildren(title, ...renderReport(art, report, state.time));
      if (!dialog.open) dialog.showModal();
      content.scrollTop = 0;
    },
  };
}

function renderReport(art: SceneArt, report: Report, now: number): HTMLElement[] {
  const summary = summarize(report, now);
  const parts: HTMLElement[] = [el("p", "report-lead", sentence(`Od Twojej ostatniej wizyty minęło ${formatDuration(report.elapsed)}`))];

  if (summary.resources.length > 0) {
    const anySpent = summary.resources.some((r) => r.spent !== "0");
    const table = el("table", "report-table num");
    const head = el("tr", "", header("Surowiec", "col"), header("Przybyło", "col"));
    if (anySpent) head.append(header("Wydano", "col"));
    const body = el("tbody");
    for (const { resource, gained, spent } of summary.resources) {
      const row = el("tr", "", header(resourceName(art, resource), "row"), el("td", "", gained));
      if (anySpent) row.append(el("td", "", spent));
      body.append(row);
    }
    table.append(el("thead", "", head), body);
    const note = summary.resources.some((r) => r.resource === "food")
      ? [el("p", "report-note", "Żywność jest już po odjęciu tego, co zjedli mieszkańcy.")]
      : [];
    parts.push(section("Surowce", table, ...note));
  }

  if (summary.population) {
    const { before, after } = summary.population;
    const text = before === after ? `Bez zmian: ${formatNumber(after)}.` : `Było ${formatNumber(before)}, jest ${formatNumber(after)}.`;
    parts.push(section("Mieszkańcy", el("p", "num", text)));
  }

  if (summary.finished.length > 0) {
    const list = el("ul", "report-list");
    for (const { type, place, levels } of summary.finished) {
      const picture = createPicture(art);
      picture.show(type, Math.max(...levels));
      list.append(el("li", "", picture.el, el("span", "num", `${buildingLabel(type, place)}: `, el("span", "report-levels", levelsLabel(levels)))));
    }
    parts.push(section(`Ukończone budowy: ${summary.finishedCount}`, list));
  }

  if (summary.demolished.length > 0) {
    const list = el("ul", "report-list");
    for (const { type, place, level } of summary.demolished) {
      const picture = createPicture(art);
      picture.show(type, level);
      list.append(el("li", "", picture.el, el("span", "num", `${buildingLabel(type, place)}: `, el("span", "report-levels", levelsLabel([level])))));
    }
    const note = el("p", "report-note", "Zwrot za burzenie jest już wliczony w surowce, które przybyły.");
    parts.push(section(`Zburzone budynki: ${summary.demolished.length}`, list, note));
  }

  if (summary.storageFull.length > 0) {
    const list = el("ul", "report-list");
    for (const { resource, when } of summary.storageFull) {
      list.append(el("li", "", resourceName(art, resource), el("span", "num", when)));
    }
    const note = el("p", "report-note", "Nadwyżka się nie zmieściła. Większy magazyn pomieści więcej.");
    parts.push(section("Pełne magazyny", list, note));
  }

  if (summary.hunger) {
    const text = `${sentence(`Łącznie trwał ${summary.hunger}`)} Gdy żywności wystarczy, mieszkańcy zaczną wracać.`;
    parts.push(section("Głód", el("p", "num", text)));
  }
  return parts;
}

const section = (title: string, ...children: HTMLElement[]): HTMLElement =>
  el("section", "report-section", el("h3", "", title), ...children);

function header(content: Node | string, scope: "col" | "row"): HTMLElement {
  const cell = el("th", "", content);
  cell.scope = scope;
  return cell;
}

function resourceName(art: SceneArt, resource: Resource): HTMLElement {
  const picture = el("span", "report-resource-icon");
  picture.setAttribute("aria-hidden", "true");
  picture.innerHTML = `<svg viewBox="0 0 24 24">${art.resourceIcon(resource)}</svg>`;
  return el("span", "report-resource", picture, RESOURCE_NAMES[resource]);
}
