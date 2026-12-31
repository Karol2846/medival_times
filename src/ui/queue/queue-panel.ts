import type { ActionFeedback, GameController, GameView } from "../../app/types";
import { findCastle, levelAt, parallelBuilds } from "../../game/rules";
import { RESOURCES, type Castle, type Construction, type QueueItem } from "../../game/types";
import type { SceneArt } from "../art/types";
import type { Component, Notify } from "../component";
import { formatDuration, formatNumber, plural } from "../format";
import { ACTION_ERRORS, BUILDING_NAMES, RESOURCE_NAMES } from "../texts";
import { el, icon, setAttr, setText, syncChildren } from "../dom";
import { groupQueue, lastEnd, levelsOf, type QueueGroup } from "./groups";
import { buildingLabel, levelsLabel, listAmounts, listBuilds, plotLabel, sentence, type BuiltLevel } from "./labels";
import { affectedItems, moveTarget, planMove, planRemoval, type Direction } from "./moves";
import { createPicture } from "./picture";
import "./queue.css";
import { stallReason } from "./stall";

const ICONS = {
  up: '<path d="M12 19V6M6 12l6-6 6 6"/>',
  down: '<path d="M12 5v13M6 12l6 6 6-6"/>',
  top: '<path d="M5 4h14M12 20V9M6 15l6-6 6 6"/>',
  remove: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
};
type RowAction = Direction | "remove";
type Action = RowAction | "toggle" | "interrupt" | "confirm" | "keep";

const ACTION_NAMES: Record<RowAction, string> = {
  up: "przesuń wyżej",
  down: "przesuń niżej",
  top: "przesuń na początek",
  remove: "usuń",
};

/** Pytanie otwarte w wierszu. `key`: klucz grupy albo id budowy. */
interface Pending {
  kind: "queue" | "construction";
  key: number;
  ids: number[];
  text: string;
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

  const question = createQuestion();
  const buildRows = new Map<number, ReturnType<typeof createBuildRow>>();
  const groupRows = new Map<number, ReturnType<typeof createGroupRow>>();
  /** Id pozycji z rozwiniętych grup: przetrwa rozcięcie i połączenie grupy. */
  let expanded = new Set<number>();
  let groups: QueueGroup[] = [];
  let pending: Pending | null = null;
  /** Seria usunięć to dla gracza jedna zmiana, więc panel nie rysuje stanów pośrednich. */
  let busy = false;

  const castleIn = (view: GameView): Castle | undefined => findCastle(view.state, view.castleId);

  function render(view: GameView): void {
    const castle = castleIn(view);
    if (busy || !castle) return;
    const focused = document.activeElement;
    const hadFocus = focused !== null && root.contains(focused);
    const now = view.state.time;

    groups = groupQueue(castle.queue, groups);
    expanded = new Set(
      groups.filter((g) => g.items.some((i) => expanded.has(i.id))).flatMap((g) => g.items.map((i) => i.id)),
    );
    const asked = pending;
    if (asked && !(asked.kind === "queue" ? groups : castle.constructions.map((c) => ({ key: c.id }))).some((r) => r.key === asked.key)) {
      pending = null;
    }

    const end = lastEnd([...castle.constructions, ...castle.queue].map((i) => i.id), view.plan);
    const count = castle.queue.length;
    setText(
      summary,
      count === 0
        ? "Pusta"
        : `${count} ${plural(count, "pozycja", "pozycje", "pozycji")}, ${end === null ? "koniec poza zasięgiem prognozy" : `koniec za ${formatDuration(end - now)}`}`,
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

  function applyMove(ids: number[], beforeId: number | null): ActionFeedback {
    // Tuż przed ruchem mogła ruszyć budowa i zmienić kolejkę, wtedy liczymy od nowa.
    for (let attempt = 0; ; attempt++) {
      const castle = castleIn(controller.view);
      if (!castle) return { ok: false, error: "unknownCastle" };
      const plan = planMove(castle, ids, beforeId, controller.view.config);
      if (!plan.ok) return plan;
      const result = controller.reorderQueue(plan.order);
      if (result.ok || attempt > 0) return result;
    }
  }

  function move(group: QueueGroup, direction: Direction, itemId: number | undefined, button: HTMLElement): void {
    const beforeId = moveTarget(groups, groups.indexOf(group), direction);
    if (beforeId === undefined) return;
    const ids = affectedItems(group, direction, itemId);
    const top = button.getBoundingClientRect().top;
    pending = null;
    const result = applyMove(ids, beforeId);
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

  function askOrRemove(group: QueueGroup, itemId: number | undefined, button: HTMLElement): void {
    const { view } = controller;
    const ids = affectedItems(group, "remove", itemId);
    const { dropped } = planRemoval(view.state, view.castleId, ids, view.config);
    if (ids.length === 1 && dropped.length === 0) {
      remove(ids);
      return;
    }
    const items = group.items.filter((i) => ids.includes(i.id));
    const text = `Usunąć z kolejki: ${BUILDING_NAMES[group.type]}, ${levelsLabel(levelsOf(items, view.plan))}?${alsoDropped(dropped.length)}`;
    ask({ kind: "queue", key: group.key, ids, text }, button);
  }

  function askInterrupt(construction: Construction, button: HTMLElement): void {
    const { view } = controller;
    const { dropped, started } = planRemoval(view.state, view.castleId, [construction.id], view.config);
    const refund = listAmounts(construction.paid);
    const text = `Przerwać budowę? Wróci 100% kosztu${refund ? `: ${refund}` : ""}.${alsoDropped(dropped.length)}${started.length > 0 ? ` Od razu ruszy: ${listBuilds(started)}.` : ""}`;
    ask({ kind: "construction", key: construction.id, ids: [construction.id], text }, button);
  }

  function ask(next: Pending, button: HTMLElement): void {
    pending = next;
    question.show(next.text, next.kind === "queue" ? "Usuń" : "Przerwij");
    render(controller.view);
    question.focus();
    // Wiersz na dole panelu urósł o pytanie, które inaczej wypadłoby poza ekran.
    question.el.scrollIntoView({ block: "nearest" });
    question.returnTo = button;
  }

  function closeQuestion(): void {
    pending = null;
    render(controller.view);
    if (question.returnTo?.isConnected) question.returnTo.focus();
  }

  function remove(ids: number[], kind: Pending["kind"] = "queue"): void {
    const before = controller.view;
    const castle = castleIn(before);
    if (!castle) return;
    // Pozycja mogła w międzyczasie ruszyć: zgoda na usunięcie z kolejki nie przerywa budowy.
    const items: QueueItem[] = (kind === "queue" ? castle.queue : castle.constructions).filter((i) => ids.includes(i.id));
    const rowIndex = groups.findIndex((g) => g.items.some((i) => ids.includes(i.id)));
    const { order } = planRemoval(before.state, before.castleId, items.map((i) => i.id), before.config);
    const removed = new Set<number>();
    const dropped: QueueItem[] = [];
    pending = null;
    busy = true;
    try {
      for (const id of order) {
        const result = controller.cancel(id);
        if (!result.ok) continue;
        removed.add(id);
        dropped.push(...result.dropped);
      }
    } finally {
      busy = false;
    }
    render(controller.view);

    if (removed.size === 0) notify(ACTION_ERRORS.unknownItem);
    else {
      const list = listBuilds(describe(items.filter((i) => removed.has(i.id)), before));
      const main = kind === "queue" ? `Usunięto: ${list}.` : `Przerwano: ${list}. Cały koszt wrócił.`;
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
    if (action === "keep") return closeQuestion();
    if (action === "confirm") {
      if (pending) remove(pending.ids, pending.kind);
      return;
    }
    const key = Number(button.closest<HTMLElement>(".queue-row, .queue-build")?.dataset.key);
    if (action === "interrupt") {
      const construction = castleIn(controller.view)?.constructions.find((c) => c.id === key);
      if (construction) askInterrupt(construction, button);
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

const alsoDropped = (count: number): string =>
  count === 0
    ? ""
    : ` Z kolejki ${plural(count, "wypadnie", "wypadną", "wypadnie")} też ${count} ${plural(count, "pozycja, która", "pozycje, które", "pozycji, które")} bez tego nie ${plural(count, "ruszy", "ruszą", "ruszą")}.`;

/** Tworzy brakujące wiersze, usuwa zbędne i ustawia kolejność, nie ruszając pozostałych. */
function syncRows<Item, Row extends { el: HTMLElement }>(
  rows: Map<number, Row>,
  parent: HTMLElement,
  items: readonly Item[],
  keyOf: (item: Item) => number,
  create: () => Row,
  update: (row: Row, item: Item) => void,
): void {
  const keys = new Set(items.map(keyOf));
  for (const key of [...rows.keys()]) if (!keys.has(key)) rows.delete(key);
  const wanted = items.map((item) => {
    const key = keyOf(item);
    let row = rows.get(key);
    if (!row) rows.set(key, (row = create()));
    setAttr(row.el, "data-key", String(key));
    update(row, item);
    return row.el;
  });
  syncChildren(parent, wanted);
}

/** Przewija tak, żeby przycisk został pod palcem: drugie dotknięcie ma trafić w ten sam budynek. */
function keepUnderFinger(button: HTMLElement, top: number): void {
  let scroller: Element | null = button.parentElement;
  while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) {
    scroller = scroller.parentElement;
  }
  (scroller ?? document.scrollingElement)?.scrollBy(0, button.getBoundingClientRect().top - top);
  button.scrollIntoView({ block: "nearest" });
}

function createQuestion() {
  const text = el("p", "num");
  const confirm = actionButton("confirm", "btn btn-main");
  const keep = actionButton("keep", "btn", "Zostaw");
  const node = el("div", "queue-question", text, el("div", "queue-question-buttons", confirm, keep));
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", "Potwierdzenie");
  text.id = "queue-question-text";
  keep.setAttribute("aria-describedby", text.id);
  return {
    el: node,
    returnTo: null as HTMLElement | null,
    show(message: string, confirmLabel: string) {
      setText(text, message);
      setText(confirm, confirmLabel);
    },
    focus: () => keep.focus({ preventScroll: true }),
  };
}

function actionButton(action: Action, className: string, ...children: (Node | string)[]): HTMLButtonElement {
  const button = el("button", className, ...children);
  button.type = "button";
  button.dataset.action = action;
  return button;
}

/** aria-disabled zamiast disabled: przycisk na końcu listy nie może zgubić focusu. */
function setButton(button: HTMLElement, label: string, enabled = true): void {
  setAttr(button, "aria-label", label);
  setAttr(button, "aria-disabled", String(!enabled));
}

function showQuestion(parent: HTMLElement, question: HTMLElement | null): void {
  const current = parent.querySelector(":scope > .queue-question");
  if (question && current !== question) parent.append(question);
  else if (!question) current?.remove();
}

function createBuildRow(art: SceneArt) {
  const picture = createPicture(art);
  const name = el("strong");
  const detail = el("span", "queue-detail num");
  const time = el("span", "num");
  const bar = el("span", "queue-bar-fill");
  const track = el("span", "queue-bar", bar);
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  const interrupt = actionButton("interrupt", "btn queue-icon-btn", icon(ICONS.remove));
  const node = el(
    "li",
    "queue-build",
    picture.el,
    el("div", "queue-text", name, detail),
    interrupt,
    el("div", "queue-progress", track, time),
  );
  return {
    el: node,
    update(c: Construction, now: number, question: HTMLElement | null) {
      picture.show(c.type, c.level);
      setText(name, BUILDING_NAMES[c.type]);
      setText(detail, [levelsLabel([c.level]), plotLabel(c.place)].filter(Boolean).join(", "));
      setText(time, formatDuration(c.endsAt - now));
      const done = Math.min(1, Math.max(0, (now - c.startedAt) / (c.endsAt - c.startedAt)));
      bar.style.transform = `scaleX(${done.toFixed(4)})`;
      const label = `${buildingLabel(c.type, c.place)}, ${levelsLabel([c.level])}`;
      setAttr(track, "aria-label", label);
      setAttr(track, "aria-valuenow", String(Math.floor(done * 100)));
      setButton(interrupt, `${label}: przerwij budowę`);
      showQuestion(node, question);
    },
  };
}

interface GroupRowState {
  group: QueueGroup;
  index: number;
  total: number;
  view: GameView;
  open: boolean;
  question: HTMLElement | null;
}

/** „start za 2 godz., koniec za 5 godz.” */
function scheduleText(items: readonly QueueItem[], view: GameView): string {
  const now = view.state.time;
  const start = view.plan.get(items[0]!.id)?.startsAt ?? null;
  const end = view.plan.get(items.at(-1)!.id)?.endsAt ?? null;
  if (start === null) return "start poza zasięgiem prognozy";
  const from = start <= now ? "start zaraz" : `start za ${formatDuration(start - now)}`;
  return `${from}, ${end === null ? "koniec poza prognozą" : `koniec za ${formatDuration(end - now)}`}`;
}

function createGroupRow(art: SceneArt) {
  const picture = createPicture(art);
  const name = el("strong");
  const detail = el("span", "queue-detail num");
  const toggle = actionButton("toggle", "queue-toggle", picture.el, el("span", "queue-text", name, detail), icon(ICONS.chevron, "icon queue-chevron"));
  const up = actionButton("up", "btn queue-icon-btn", icon(ICONS.up));
  const down = actionButton("down", "btn queue-icon-btn", icon(ICONS.down));
  const schedule = el("p", "queue-schedule num");
  const top = actionButton("top", "btn", icon(ICONS.top), "Na początek");
  const remove = actionButton("remove", "btn", icon(ICONS.remove), el("span"));
  const hint = el("p", "queue-hint", "Poziomy idą po kolei: w górę poziom zabiera wcześniejsze, w dół i przy usuwaniu późniejsze.");
  const levels = el("ol", "queue-levels");
  const details = el("div", "queue-details", el("div", "queue-actions", top, remove), hint, levels);
  const node = el("li", "queue-row", el("div", "queue-row-head", toggle, up, down), schedule, details);
  const levelRows = new Map<number, ReturnType<typeof createLevelRow>>();

  return {
    el: node,
    update({ group, index, total, view, open, question }: GroupRowState) {
      const allLevels = levelsOf(group.items, view.plan);
      const many = group.items.length > 1;
      picture.show(group.type, allLevels.at(-1) ?? 1);
      setText(name, BUILDING_NAMES[group.type]);
      setText(detail, [levelsLabel(allLevels), plotLabel(group.place)].filter(Boolean).join(", "));
      setText(schedule, scheduleText(group.items, view));
      setAttr(toggle, "aria-expanded", String(open));
      const label = `${buildingLabel(group.type, group.place)}, ${levelsLabel(allLevels)}`;
      setButton(up, `${label}: ${ACTION_NAMES.up}`, index > 0);
      setButton(down, `${label}: ${ACTION_NAMES.down}`, index < total - 1);
      setButton(top, `${label}: ${ACTION_NAMES.top}`, index > 0);
      setButton(remove, `${label}: ${ACTION_NAMES.remove}`);
      setText(remove.lastElementChild as HTMLElement, many ? "Usuń wszystkie" : "Usuń");
      details.hidden = !open;
      hint.hidden = !many;
      levels.hidden = !many;
      syncRows(levelRows, levels, open && many ? group.items : [], (i) => i.id, createLevelRow, (row, item) => {
        row.update(item, group, view, index > 0, index < total - 1);
      });
      showQuestion(node, question);
    },
  };
}

function createLevelRow() {
  const name = el("span", "num");
  const schedule = el("p", "queue-schedule num");
  const actions: RowAction[] = ["up", "down", "top", "remove"];
  const buttons = actions.map((action) => ({ action, el: actionButton(action, "btn queue-icon-btn", icon(ICONS[action])) }));
  const node = el(
    "li",
    "queue-level",
    name,
    el("div", "queue-level-buttons", ...buttons.map((b) => b.el)),
    schedule,
  );
  return {
    el: node,
    update(item: QueueItem, group: QueueGroup, view: GameView, canRise: boolean, canSink: boolean) {
      setText(name, levelsLabel(levelsOf([item], view.plan)));
      setText(schedule, scheduleText([item], view));
      for (const { action, el: button } of buttons) {
        setAttr(button, "data-item", String(item.id));
        const affected = affectedItems(group, action, item.id);
        const moved = group.items.filter((i) => affected.includes(i.id));
        const enabled = action === "remove" || (action === "down" ? canSink : canRise);
        setButton(button, `${buildingLabel(group.type, group.place)}, ${levelsLabel(levelsOf(moved, view.plan))}: ${ACTION_NAMES[action]}`, enabled);
      }
    },
  };
}

/** Wyjaśnia, na co czeka pierwsza pozycja kolejki. */
function createStallBox(art: SceneArt) {
  const title = el("strong");
  const text = el("p", "num");
  const chips = new Map(
    RESOURCES.map((r) => {
      const picture = el("span", "queue-chip-icon");
      picture.setAttribute("aria-hidden", "true");
      picture.innerHTML = `<svg viewBox="0 0 24 24">${art.resourceIcon(r)}</svg>`;
      const amount = el("strong", "num");
      return [r, { el: el("li", "queue-chip", picture, `${RESOURCE_NAMES[r]} `, amount), amount }] as const;
    }),
  );
  const missing = el("ul", "queue-chips", ...[...chips.values()].map((c) => c.el));
  const node = el("div", "queue-stall", title, missing, text);

  return {
    el: node,
    update(view: GameView, castle: Castle) {
      const reason = stallReason(view.config, view.state, castle);
      const first = castle.queue[0];
      node.hidden = !reason || !first;
      if (!reason || !first) return;
      const startsAt = view.plan.get(first.id)?.startsAt ?? null;
      const wait = startsAt === null ? null : formatDuration(startsAt - view.state.time);
      missing.hidden = reason.kind !== "resources";

      if (reason.kind === "resources") {
        setText(title, "Kolejka czeka na surowce. Brakuje:");
        for (const [r, chip] of chips) {
          const lack = reason.missing.find((m) => m.resource === r);
          chip.el.hidden = !lack;
          if (lack) setText(chip.amount, formatNumber(lack.items));
        }
        setText(
          text,
          wait
            ? sentence(`Budowa ruszy za ${wait}`)
            : `Budowa nie ruszy w czasie objętym prognozą. Daj wyżej coś tańszego albo zwiększ produkcję.`,
        );
        return;
      }
      // Zwolnione miejsce nie wystarczy, gdy zabraknie surowców: bez tego start wygląda na pomyłkę.
      const nextEnd = Math.min(...castle.constructions.map((c) => c.endsAt));
      const alsoResources = startsAt !== null && startsAt > nextEnd && castle.constructions.length === 1;
      const soon = wait ? sentence(`${alsoResources ? " Potem poczeka jeszcze na surowce i ruszy" : " Ruszy"} za ${wait}`) : "";
      if (reason.kind === "parallelBuilds") {
        setText(title, "Wszystkie miejsca na budowy są zajęte.");
        setText(text, `Następna pozycja czeka na koniec trwającej budowy.${soon}`);
      } else if (reason.kind === "samePlace") {
        setText(title, "Następny w kolejce budynek jest właśnie ulepszany.");
        setText(text, `Kolejny poziom musi poczekać.${soon} Możesz dać wyżej inny budynek.`);
      } else if (reason.kind === "demolition") {
        setText(title, "Kolejka czeka na koniec burzenia.");
        setText(text, `Nowy budynek stanie na zwolnionej parceli.${wait ? sentence(` Budowa ruszy za ${wait}`) : ""} Możesz dać wyżej inny budynek.`);
      } else {
        setText(title, reason.problem === "plotLocked" ? "Kolejka czeka na wyższe mury." : "Kolejka czeka na wyższy Zamek.");
        setText(text, `Trwająca budowa odblokuje następną pozycję.${soon} Możesz dać wyżej inny budynek.`);
      }
    },
  };
}
