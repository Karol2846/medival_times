import type { ActionFeedback, GameController, GameView } from "../../app/types";
import { cancel, demolish } from "../../game/actions";
import { buildingAt, demolishProblem, demolitionAt, findCastle, isLastOfType } from "../../game/rules";
import type { BuildingType, Demolition, Place } from "../../game/types";
import type { Notify } from "../component";
import { button, el, setText } from "../dom";
import { formatDuration } from "../format";
import { buildingLabel, droppedText, entries, listAmounts, sentence } from "../queue/labels";
import { createQuestion } from "../question";
import { ACTION_ERRORS, BUILDING_NAMES } from "../texts";

/** Pytanie przed zburzeniem budynku; null, gdy burzyć nie wolno. */
export function demolishQuestion({ state, castleId, config }: GameView, place: Place): string | null {
  const result = demolish(state, castleId, place, config);
  if (!result.ok) return null;
  const demolition = demolitionAt(findCastle(result.state, castleId)!, place)!;
  const { type, level } = demolition;
  const refund = listAmounts(demolition.refund);
  const share = Math.round(config.demolition.refundShare * 100);
  return (
    `Zburzyć cały budynek: ${BUILDING_NAMES[type]}, poziom ${level}? ` +
    sentence(`Burzenie potrwa ${formatDuration(demolition.endsAt - demolition.startedAt)}`) +
    ` Potem wróci ${share}% kosztu wszystkich poziomów${refund ? `: ${refund}` : ""}.` +
    // Zawsze, bo do końca burzenia mieszkańców może jeszcze przybyć.
    (type === "house" ? " Mieszkańcy, dla których zabraknie miejsca, odejdą." : "") +
    droppedText(result.dropped.length)
  );
}

const LAST_WARNINGS: Partial<Record<BuildingType, string>> = {
  farm: "To ostatnia farma. Gdy skończy się żywność, zacznie się głód.",
  house: "To ostatni dom. Bez mieszkańców nie będzie złota.",
};

/** Ostrzeżenie do pytania o zburzenie ostatniej farmy albo domu; null, gdy nie ma przed czym ostrzegać. */
export function demolishWarning({ state, castleId }: GameView, place: Place): string | null {
  const castle = findCastle(state, castleId)!;
  const building = buildingAt(castle, place);
  return building && isLastOfType(castle, place) ? (LAST_WARNINGS[building.type] ?? null) : null;
}

/** Pytanie przed przerwaniem burzenia; null, gdy nic przez to nie przepadnie i pytać nie trzeba. */
export function interruptQuestion({ state, castleId, config }: GameView, { id }: Demolition): string | null {
  const result = cancel(state, castleId, [id], config);
  if (!result.ok || result.dropped.length === 0) return null;
  return `Przerwać burzenie? Budynek zostanie, więc to, co miało stanąć na jego miejscu, się nie zmieści.${droppedText(result.dropped.length)}`;
}

/** Część panelu budynku. `interrupt` stoi osobno, bo w trakcie burzenia ma być pod ręką, na górze. */
export function createDemolition(controller: GameController, notify: Notify, render: () => void) {
  const question = createQuestion({ id: "demolish-question-text", onConfirm: perform, onKeep: close });
  const start = button("btn btn-quiet", "Zburz");
  const reason = el("p", "demolish-reason");
  const box = el("div", "panel-demolish", start, reason);
  const stop = button("btn", "Przerwij burzenie");
  const interrupt = el("div", "panel-interrupt", stop);

  let place: Place | null = null;
  let asking = false;

  const running = (view: GameView): Demolition | undefined =>
    place === null ? undefined : demolitionAt(findCastle(view.state, view.castleId)!, place);

  function ask(): void {
    asking = true;
    render();
    if (!asking) return;
    question.focus();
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
    const building = buildingAt(findCastle(controller.view.state, controller.view.castleId)!, place);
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
  question.el.addEventListener("keydown", (event) => {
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

      const stands = buildingAt(castle, at) !== undefined;
      const problem = demolishProblem(castle, at);
      const message = !asking ? null : demolition ? interruptQuestion(view, demolition) : demolishQuestion(view, at);
      asking = message !== null;

      interrupt.hidden = !demolition;
      box.hidden = !stands || demolition !== undefined;
      const parent = demolition ? interrupt : box;
      if (question.el.parentElement !== parent) parent.append(question.el);
      question.el.hidden = !asking;
      if (message !== null) {
        if (demolition) question.show(message, "Przerwij burzenie");
        else question.show(message, "Zburz", demolishWarning(view, at));
      }
      stop.hidden = asking;
      start.hidden = asking || problem !== null;
      reason.hidden = problem === null;
      if (problem) setText(reason, ACTION_ERRORS[problem]);
    },
  };
}
