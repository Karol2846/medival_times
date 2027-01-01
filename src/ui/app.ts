import type { GameController, GameView, SaveCenter } from "../app/types";
import "./theme.css";
import "./app.css";
import { sceneArt } from "./art";
import { createBuildingPanel } from "./building/building-panel";
import { createCastleView } from "./castle/castle-view";
import { createForecast } from "./forecast/forecast";
import { createResourceBar } from "./hud/resource-bar";
import { createQueuePanel } from "./queue/queue-panel";
import { createReportDialog } from "./report/report-dialog";
import { createSavePanel } from "./save/save-panel";
import { PROBLEMS } from "./texts";
import { createToast } from "./toast/toast";

/** Składa cały ekran gry w `root` i podpina go do kontrolera. */
export function mountApp(root: HTMLElement, controller: GameController, saves: SaveCenter): void {
  const toast = createToast();
  const resources = createResourceBar(sceneArt);
  const forecast = createForecast();
  const castle = createCastleView(sceneArt, controller.view.config, (place) => {
    panel.open(place);
    // Na laptopie panel otwiera się na górze kolumny, która mogła być przewinięta do kolejki.
    side.scrollTop = 0;
    castle.setSelected(place);
  });
  const panel = createBuildingPanel(sceneArt, controller, toast.notify, () => castle.setSelected(null));
  const queue = createQueuePanel(sceneArt, controller, toast.notify);
  const save = createSavePanel(saves, toast.notify);
  const report = createReportDialog(sceneArt, () => controller.dismissReport());

  const problem = section("p", "app-problem");
  problem.setAttribute("role", "alert");
  problem.hidden = true;
  // Przewijanie do wybranego miejsca musi ominąć przyklejony baner, a jego wysokość zależy od tekstu i szerokości ekranu.
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--problem-height", `${problem.offsetHeight}px`);
  }).observe(problem);

  const top = section("header", "app-top", resources.el);
  const main = section("main", "app-castle", castle.el);
  const side = section("aside", "app-side", forecast.el, panel.el, queue.el, save.el);
  const sticky = section("div", "app-sticky", problem, top);
  root.replaceChildren(section("div", "app", sticky, main, side), toast.el, report.el);

  const components = [resources, forecast, castle, panel, queue, save, report];
  const update = (view: GameView) => {
    const text = view.problem ? PROBLEMS[view.problem] : "";
    if (problem.textContent !== text) problem.textContent = text;
    problem.hidden = !text;
    for (const component of components) component.update(view);
  };
  update(controller.view);
  controller.subscribe(update);
}

function section(tag: string, className: string, ...children: HTMLElement[]): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}
