import type { GameController, GameView } from "../../app/types";
import { cancelRefund, findCastle, levelAt, parallelBuilds } from "../../game/rules";
import type { Castle, QueueItem } from "../../game/types";
import type { SceneArt } from "../art/types";
import type { Component, Notify } from "../component";
import { el, keepUnderFinger, setText, syncRows } from "../dom";
import { formatDuration } from "../format";
import { createQuestion } from "../question";
import { ACTION_ERRORS, BUILDING_NAMES } from "../texts";
import { createBuildRow } from "./build-row";
import type { Action } from "./controls";
import { createGroupRow } from "./group-row";
import { groupQueue, lastEnd, levelsOf, type QueueGroup } from "./groups";
import { buildingLabel, droppedText, entries, levelsLabel, listAmounts, listBuilds, type BuiltLevel } from "./labels";
import { affectedItems, moveTarget, planRemoval, type Direction } from "./moves";
import "./queue.css";
import { createStallBox } from "./stall-box";

/** Pytanie otwarte w wierszu. `key`: klucz grupy albo id budowy. */
interface Pending {
  kind: "queue" | "construction";
  key: number;
  ids: number[];
}

export function createQueuePanel(art: SceneArt, controller: GameController, notify: Notify): Component {
  const heading = el("h2", "", "Kolejka");
  heading.tabIndex = -1;
  const summary = el("p", "queue-summary num");
  const buildsTitle = el("h3", "num");
  const buildsList = el("ul", "queue-builds");
  const builds = el("section", "", buildsTitle, buildsList);
  const stall = createStallBox(art);
  const list = el("ol", "queue-list");
  const empty = el("p", "queue-empty", "Dotknij budynku albo wolnej parceli i zaplanuj następne poziomy. Kolejka nie ma limitu, zmieści nawet cały tydzień.");
  const live = el("p", "sr-only");
  live.setAttribute("role", "status");
  const root = el("section", "queue-panel", el("header", "", heading, summary), builds, stall.el, list, empty, live);
  root.setAttribute("aria-label", "Kolejka i trwające budowy");

  const question = createQuestion({
    id: "queue-question-text",
    onConfirm: () => pending && remove(pending.ids, pending.kind),
    onKeep: closeQuestion,
  });
  /** Przycisk, który otworzył pytanie. */
  let asker: HTMLElement | null = null;
  const buildRows = new Map<number, ReturnType<typeof createBuildRow>>();
  const groupRows = new Map<number, ReturnType<typeof createGroupRow>>();
  /** Id pozycji z rozwiniętych grup: przetrwa rozcięcie i połączenie grupy. */
  let expanded = new Set<number>();
  let groups: QueueGroup[] = [];
  let pending: Pending | null = null;

  const castleIn = (view: GameView): Castle | undefined => findCastle(view.state, view.castleId);

  function render(view: GameView): void {
    const castle = castleIn(view);
    if (!castle) return;
    const focused = document.activeElement;
    const hadFocus = focused !== null && root.contains(focused);
    const now = view.state.time;

    groups = groupQueue(castle.queue, groups);
    expanded = new Set(
      groups.filter((g) => g.items.some((i) => expanded.has(i.id))).flatMap((g) => g.items.map((i) => i.id)),
    );
    // Kolejka mogła się zmienić pod otwartym pytaniem, a zgoda ma dotyczyć tego, co naprawdę się stanie.
    const text = pending && questionText(pending, castle, view);
    if (!text) pending = null;
    else question.show(text, pending?.kind === "queue" ? "Usuń" : "Przerwij");

    const end = lastEnd([...castle.constructions, ...castle.queue].map((i) => i.id), view.plan);
    const count = castle.queue.length;
    setText(
      summary,
      count === 0
        ? "Pusta"
        : `${entries(count)}, ${end === null ? "koniec poza zasięgiem prognozy" : `koniec za ${formatDuration(end - now)}`}`,
    );

    const limit = parallelBuilds(view.config, levelAt(castle, "keep"));
    setText(buildsTitle, `Trwające budowy: ${castle.constructions.length} z ${limit}`);
    buildsList.hidden = castle.constructions.length === 0;
    syncRows(buildRows, buildsList, castle.constructions, (c) => c.id, () => createBuildRow(art), (row, c) => {
      row.update(c, now, pending?.kind === "construction" && pending.key === c.id ? question.el : null);
    });

    stall.update(view, castle);
    empty.hidden = count > 0;
    list.hidden = count === 0;
    syncRows(groupRows, list, groups, (g) => g.key, () => createGroupRow(art), (row, group) => {
      row.update({
        group,
        index: groups.indexOf(group),
        total: groups.length,
        view,
        open: group.items.some((i) => expanded.has(i.id)),
        question: pending?.kind === "queue" && pending.key === group.key ? question.el : null,
      });
    });

    // Przestawienie wiersza w DOM zabiera focus, a zniknięcie wiersza zostawia gracza klawiatury donikąd.
    if (hadFocus && document.activeElement !== focused) {
      if (focused instanceof HTMLElement && focused.isConnected) focused.focus({ preventScroll: true });
      if (document.activeElement !== focused) heading.focus({ preventScroll: true });
    }
  }

  function move(group: QueueGroup, direction: Direction, itemId: number | undefined, button: HTMLElement): void {
    const beforeId = moveTarget(groups, groups.indexOf(group), direction);
    if (beforeId === undefined) return;
    const ids = affectedItems(group, direction, itemId);
    const top = button.getBoundingClientRect().top;
    pending = null;
    const result = controller.move(ids, beforeId);
    render(controller.view);
    if (!result.ok) {
      notify(`Nie da się tak przestawić. ${ACTION_ERRORS[result.error]}`);
      return;
    }
    const place = groups.findIndex((g) => g.items.some((i) => ids.includes(i.id)));
    const label = buildingLabel(group.type, group.place);
    live.textContent = place < 0 ? `${label}: budowa ruszyła` : `${label}: miejsce ${place + 1} z ${groups.length}`;
    const target = findButton(direction, itemId ?? ids.at(-1)!, itemId !== undefined) ?? heading;
    target.focus({ preventScroll: true });
    if (target !== heading) keepUnderFinger(target, top);
    else heading.scrollIntoView({ block: "nearest" });
  }

  function findButton(action: Action, itemId: number, single: boolean): HTMLElement | null {
    const group = groups.find((g) => g.items.some((i) => i.id === itemId));
    const row = group && groupRows.get(group.key);
    if (!row) return null;
    const own = single ? row.el.querySelector<HTMLElement>(`[data-item="${itemId}"][data-action="${action}"]`) : null;
    return own ?? row.el.querySelector<HTMLElement>(`[data-action="${action}"]:not([data-item])`);
  }

  function describe(items: readonly QueueItem[], view: GameView): BuiltLevel[] {
    return items.map((item) => ({ ...item, level: view.plan.get(item.id)?.level ?? 0 }));
  }

  /** null: nie ma już o co pytać. */
  function questionText({ kind, key, ids }: Pending, castle: Castle, view: GameView): string | null {
    const { state, castleId, config, plan } = view;
    if (kind === "queue") {
      const items = castle.queue.filter((i) => ids.includes(i.id));
      const [first] = items;
      if (!first || !groups.some((g) => g.key === key)) return null;
      const { dropped } = planRemoval(state, castleId, items.map((i) => i.id), config);
      return `Usunąć z kolejki: ${BUILDING_NAMES[first.type]}, ${levelsLabel(levelsOf(items, plan))}?${droppedText(dropped.length)}`;
    }
    const construction = castle.constructions.find((c) => c.id === key);
    if (!construction) return null;
    const { dropped, started } = planRemoval(state, castleId, ids, config);
    const refund = listAmounts(cancelRefund(config, construction));
    const share = Math.round(config.cancelRefundShare * 100);
    return `Przerwać budowę? Wróci ${share}% kosztu${refund ? `: ${refund}` : ""}.${droppedText(dropped.length)}${started.length > 0 ? ` Od razu ruszy: ${listBuilds(started)}.` : ""}`;
  }

  function askOrRemove(group: QueueGroup, itemId: number | undefined, button: HTMLElement): void {
    const { state, castleId, config } = controller.view;
    const ids = affectedItems(group, "remove", itemId);
    if (ids.length === 1 && planRemoval(state, castleId, ids, config).dropped.length === 0) remove(ids);
    else ask({ kind: "queue", key: group.key, ids }, button);
  }

  function ask(next: Pending, button: HTMLElement): void {
    pending = next;
    render(controller.view);
    question.focus();
    asker = button;
  }

  function closeQuestion(): void {
    pending = null;
    render(controller.view);
    if (asker?.isConnected) asker.focus();
  }

  function remove(ids: number[], kind: Pending["kind"] = "queue"): void {
    const before = controller.view;
    const castle = castleIn(before);
    if (!castle) return;
    // Pozycja mogła w międzyczasie ruszyć: zgoda na usunięcie z kolejki nie przerywa budowy.
    const items: QueueItem[] = (kind === "queue" ? castle.queue : castle.constructions).filter((i) => ids.includes(i.id));
    const rowIndex = groups.findIndex((g) => g.items.some((i) => ids.includes(i.id)));
    pending = null;
    const result = controller.cancel(items.map((i) => i.id));
    render(controller.view);

    if (!result.ok) notify(ACTION_ERRORS[result.error]);
    else {
      const list = listBuilds(describe(items, before));
      const share = Math.round(before.config.cancelRefundShare * 100);
      const main = kind === "queue" ? `Usunięto: ${list}.` : `Przerwano: ${list}. Wróciło ${share}% kosztu.`;
      const { dropped } = result;
      notify(dropped.length > 0 ? `${main} Razem z tym wypadło z kolejki: ${listBuilds(describe(dropped, before))}.` : main);
    }
    const neighbour = kind === "queue" ? groups[Math.min(rowIndex, groups.length - 1)] : undefined;
    const row = neighbour && groupRows.get(neighbour.key);
    (row?.el.querySelector<HTMLElement>('[data-action="toggle"]') ?? heading).focus({ preventScroll: true });
  }

  root.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>("button[data-action]") : null;
    if (!button || button.getAttribute("aria-disabled") === "true") return;
    const action = button.dataset.action as Action;
    const key = Number(button.closest<HTMLElement>(".queue-row, .queue-build")?.dataset.key);
    if (action === "interrupt") {
      const construction = castleIn(controller.view)?.constructions.find((c) => c.id === key);
      if (construction) ask({ kind: "construction", key, ids: [key] }, button);
      return;
    }
    const group = groups.find((g) => g.key === key);
    if (!group) return;
    if (action === "toggle") {
      const open = group.items.some((i) => expanded.has(i.id));
      for (const { id } of group.items) open ? expanded.delete(id) : expanded.add(id);
      if (open && pending?.key === key) pending = null;
      render(controller.view);
      return;
    }
    const itemId = button.dataset.item === undefined ? undefined : Number(button.dataset.item);
    if (action === "remove") askOrRemove(group, itemId, button);
    else move(group, action, itemId, button);
  });

  root.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !pending) return;
    event.stopPropagation();
    closeQuestion();
  });

  return { el: root, update: render };
}
