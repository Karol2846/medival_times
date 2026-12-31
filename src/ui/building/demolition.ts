import type { ActionFeedback, GameController, GameView } from "../../app/types";
import { cancel, demolish } from "../../game/actions";
import { demolishProblem, demolitionDuration, demolitionRefund, findCastle, populationLimit } from "../../game/rules";
import type { Demolition, Place } from "../../game/types";
import type { Notify } from "../component";
import { el, setText } from "../dom";
import { formatDuration, formatNumber, plural } from "../format";
import { buildingLabel, listAmounts, sentence } from "../queue/labels";
import { ACTION_ERRORS, BUILDING_NAMES } from "../texts";

const entries = (n: number): string => `${formatNumber(n)} ${plural(n, "pozycja", "pozycje", "pozycji")}`;

const droppedText = (n: number): string =>
  n === 0 ? "" : ` Z kolejki ${plural(n, "wypadnie", "wypadną", "wypadnie")} też ${entries(n)}.`;

/** Pytanie przed zburzeniem budynku; null, gdy burzyć nie wolno. */
export function demolishQuestion({ state, castleId, config }: GameView, place: Place): string | null {
  const result = demolish(state, castleId, place, config);
  const castle = findCastle(state, castleId);
  const building = castle?.buildings.find((b) => b.place === place);
  if (!result.ok || !castle || !building) return null;
  const { type, level } = building;
  const refund = listAmounts(demolitionRefund(config, type, level));
  const share = Math.round(config.demolition.refundShare * 100);
  const without = { ...castle, buildings: castle.buildings.filter((b) => b !== building) };
  const leaving = type === "house" ? Math.max(0, castle.population - populationLimit(config, without)) : 0;
  return (
    `Zburzyć cały budynek: ${BUILDING_NAMES[type]}, poziom ${level}? ` +
    sentence(`Burzenie potrwa ${formatDuration(demolitionDuration(config, type, level))}`) +
    ` Potem wróci ${share}% kosztu wszystkich poziomów${refund ? `: ${refund}` : ""}.` +
    (leaving > 0 ? " Mieszkańcy, dla których zabraknie miejsca, odejdą." : "") +
    droppedText(result.dropped.length)
  );
}

/** Pytanie przed przerwaniem burzenia; null, gdy nic przez to nie przepadnie i pytać nie trzeba. */
export function interruptQuestion({ state, castleId, config }: GameView, { id }: Demolition): string | null {
  const result = cancel(state, castleId, [id], config);
  if (!result.ok || result.dropped.length === 0) return null;
  return `Przerwać burzenie? Budynek zostanie, więc to, co miało stanąć na jego miejscu, się nie zmieści.${droppedText(result.dropped.length)}`;
}

/** Część panelu budynku. `interrupt` stoi osobno, bo w trakcie burzenia ma być pod ręką, na górze. */
export function createDemolition(controller: GameController, notify: Notify, render: () => void) {
  // FIXME Ta sama funkcja button jest w save-panel.ts, z argumentami w odwrotnej kolejności. Przenieś jedną wersję do src/ui/dom.ts.
  const button = (className: string, text: string) => {
    const node = el("button", className, text);
    node.type = "button";
    return node;
  };
  // FIXME Pytanie z potwierdzeniem jest napisane trzeci raz (też save-panel.ts i queue-panel.ts), podobnie tekst o wypadających pozycjach. Wydziel wspólny komponent i jeden tekst.
  const text = el("p", "num");
  text.id = "demolish-question-text";
  const confirm = button("btn btn-main", "");
  const keep = button("btn", "Zostaw");
  keep.setAttribute("aria-describedby", text.id);
  const question = el("div", "demolish-question", text, el("div", "demolish-question-buttons", confirm, keep));
  question.setAttribute("role", "group");
  question.setAttribute("aria-label", "Potwierdzenie");

  const start = button("btn btn-quiet", "Zburz");
  const reason = el("p", "demolish-reason");
  const box = el("div", "panel-demolish", start, reason);
  const stop = button("btn", "Przerwij burzenie");
  const interrupt = el("div", "panel-interrupt", stop);

  let place: Place | null = null;
  let asking = false;

  const running = (view: GameView): Demolition | undefined =>
    findCastle(view.state, view.castleId)?.demolitions.find((d) => d.place === place);

  function ask(): void {
    asking = true;
    render();
    if (!asking) return;
    keep.focus({ preventScroll: true });
    question.scrollIntoView({ block: "nearest" });
  }

  function close(): void {
    asking = false;
    render();
    const opener = interrupt.hidden ? start : stop;
    if (opener.offsetParent !== null) opener.focus({ preventScroll: true });
  }

  function report(result: ActionFeedback, done: string): void {
    asking = false;
    notify(result.ok ? `${done}${result.dropped.length > 0 ? ` Usunięto z kolejki: ${entries(result.dropped.length)}.` : ""}` : ACTION_ERRORS[result.error]);
    render();
  }

  function perform(): void {
    if (place === null) return;
    const demolition = running(controller.view);
    if (demolition) {
      report(controller.cancel([demolition.id]), `Przerwano burzenie: ${buildingLabel(demolition.type, place)}.`);
      return;
    }
    const building = findCastle(controller.view.state, controller.view.castleId)?.buildings.find((b) => b.place === place);
    report(controller.demolish(place), building ? `Zaczęło się burzenie: ${buildingLabel(building.type, place)}.` : "");
    // Pytanie było na dole panelu, a czas i przerwanie są na górze.
    if (!interrupt.hidden) stop.scrollIntoView({ block: "center" });
  }

  start.addEventListener("click", ask);
  stop.addEventListener("click", () => {
    const demolition = running(controller.view);
    if (demolition && interruptQuestion(controller.view, demolition)) ask();
    else if (demolition) perform();
  });
  confirm.addEventListener("click", perform);
  keep.addEventListener("click", close);
  question.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    // Bez tego Escape zamknąłby cały panel.
    event.stopPropagation();
    close();
  });

  return {
    el: box,
    interrupt,
    reset() {
      asking = false;
    },
    update(view: GameView, at: Place) {
      const castle = findCastle(view.state, view.castleId);
      if (!castle) return;
      // Pytanie o burzenie nie może po zmianie z innej karty stać się pytaniem o jego przerwanie.
      const wasRunning = !interrupt.hidden && place === at;
      place = at;
      const demolition = running(view);
      if (wasRunning !== (demolition !== undefined)) asking = false;

      const stands = castle.buildings.some((b) => b.place === at);
      const problem = demolishProblem(castle, at);
      const message = !asking ? null : demolition ? interruptQuestion(view, demolition) : demolishQuestion(view, at);
      asking = message !== null;

      interrupt.hidden = !demolition;
      box.hidden = !stands || demolition !== undefined;
      const parent = demolition ? interrupt : box;
      if (question.parentElement !== parent) parent.append(question);
      question.hidden = !asking;
      if (message !== null) {
        setText(text, message);
        setText(confirm, demolition ? "Przerwij burzenie" : "Zburz");
      }
      stop.hidden = asking;
      start.hidden = asking || problem !== null;
      reason.hidden = problem === null;
      if (problem) setText(reason, ACTION_ERRORS[problem]);
    },
  };
}
