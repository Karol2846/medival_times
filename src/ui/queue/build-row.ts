import type { Construction } from "../../game/types";
import type { SceneArt } from "../art/types";
import { el, icon, setAttr, setText } from "../dom";
import { buildProgress, formatDuration } from "../format";
import { BUILDING_NAMES } from "../texts";
import { actionButton, ICONS, setButton, showQuestion } from "./controls";
import { buildingLabel, levelsLabel, plotLabel } from "./labels";
import { createPicture } from "./picture";

/** Wiersz trwającej budowy. */
export function createBuildRow(art: SceneArt) {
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
      const done = buildProgress(c, now);
      bar.style.transform = `scaleX(${done.toFixed(4)})`;
      const label = `${buildingLabel(c.type, c.place)}, ${levelsLabel([c.level])}`;
      setAttr(track, "aria-label", label);
      setAttr(track, "aria-valuenow", String(Math.floor(done * 100)));
      setButton(interrupt, `${label}: przerwij budowę`);
      showQuestion(node, question);
    },
  };
}
