import type { GameView } from "../../app/types";
import { RESOURCES, type Castle } from "../../game/types";
import type { SceneArt } from "../art/types";
import { el, resourcePicture, setText } from "../dom";
import { formatDuration, formatNumber } from "../format";
import { RESOURCE_NAMES } from "../texts";
import { sentence } from "./labels";
import { stallReason } from "./stall";

/** Wyjaśnia, na co czeka pierwsza pozycja kolejki. */
export function createStallBox(art: SceneArt) {
  const title = el("strong");
  const text = el("p", "num");
  const chips = new Map(
    RESOURCES.map((r) => {
      const picture = resourcePicture(art, r, "queue-chip-icon");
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
