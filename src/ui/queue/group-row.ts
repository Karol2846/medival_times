import type { GameView } from "../../app/types";
import type { QueueItem } from "../../game/types";
import type { SceneArt } from "../art/types";
import { el, icon, setAttr, setText, syncRows } from "../dom";
import { formatDuration } from "../format";
import { BUILDING_NAMES } from "../texts";
import { ACTION_NAMES, actionButton, ICONS, setButton, showQuestion, type RowAction } from "./controls";
import { levelsOf, type QueueGroup } from "./groups";
import { buildingLabel, levelsLabel, plotLabel } from "./labels";
import { affectedItems } from "./moves";
import { createPicture } from "./picture";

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

/** Wiersz kolejki: kolejne poziomy jednego budynku. */
export function createGroupRow(art: SceneArt) {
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
