import type { SaveCenter, SaveCopy, SaveFile } from "../../app/types";
import type { Component, Notify } from "../component";
import { el, setText, syncChildren } from "../dom";
import { COPY_REASONS, SYNC_STATUS } from "../texts";
import "./save.css";

const DATE = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Stan zapisu pod kolejką i okno z kopiami. */
export function createSavePanel(saves: SaveCenter, notify: Notify): Component {
  const status = el("span", "save-status");
  const open = button("Zapis gry", "btn");
  const panel = el("section", "save-panel", status, open);

  const dialog = el("dialog", "report save-dialog");
  const title = el("h2", "", "Zapis gry");
  title.id = "save-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const dialogStatus = el("p", "save-status");
  dialogStatus.setAttribute("role", "status");

  const download = button("Pobierz kopię zapisu", "btn");
  download.hidden = true;
  const file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  const upload = button("Wczytaj kopię z pliku", "btn");

  const list = el("ul", "save-copies");
  const empty = el("p", "report-note", "Nie ma jeszcze żadnej. Gra sama odkłada jedną dziennie.");
  const close = button("Wróć do gry", "btn btn-main report-close");
  close.autofocus = true;

  const question = el("p");
  const yes = button("Przywróć", "btn btn-main");
  const no = button("Zostaw obecną grę", "btn");
  const confirm = el("section", "report-section save-confirm", question, el("div", "save-actions", yes, no));
  confirm.hidden = true;

  const content = el(
    "div",
    "report-content",
    title,
    dialogStatus,
    el("div", "save-actions", download, upload, file),
    confirm,
    el("section", "report-section", el("h3", "", "Kopie na tym urządzeniu"), empty, list),
  );
  dialog.append(content, close);
  panel.append(dialog);

  let save: SaveFile | null = null;
  // Zgoda na pobranie musi paść w trakcie kliknięcia, więc funkcja czeka gotowa wcześniej.
  void saves.download().then((ready) => {
    save = ready;
    download.hidden = !ready;
  });

  let chosen: string | null = null;
  let asker: HTMLElement | null = null;

  function ask(text: string, what: string, from: HTMLElement): void {
    chosen = text;
    asker = from;
    question.textContent = `Przywrócić grę: ${what}? Zastąpi obecną na wszystkich urządzeniach. Obecna trafi do kopii.`;
    confirm.hidden = false;
    yes.focus();
    confirm.scrollIntoView({ block: "nearest" });
  }

  function stopAsking(): void {
    chosen = null;
    confirm.hidden = true;
  }

  function render(): void {
    stopAsking();
    const copies = saves.copies();
    empty.hidden = copies.length > 0;
    syncChildren(list, copies.map(row));
  }

  function row(copy: SaveCopy): HTMLElement {
    const date = DATE.format(copy.at);
    const restore = button("Przywróć", "btn");
    restore.setAttribute("aria-label", `Przywróć: ${COPY_REASONS[copy.reason]}, ${date}`);
    restore.addEventListener("click", () => ask(copy.text, `kopia z ${date}`, restore));
    return el("li", "", el("span", "", el("strong", "num", date), el("span", "report-note", COPY_REASONS[copy.reason])), restore);
  }

  open.addEventListener("click", () => {
    render();
    dialog.showModal();
    content.scrollTop = 0;
  });
  close.addEventListener("click", () => dialog.close());
  no.addEventListener("click", () => {
    stopAsking();
    asker?.focus();
  });
  yes.addEventListener("click", () => {
    if (chosen === null) return;
    const restored = saves.restore(chosen);
    dialog.close();
    notify(restored ? "Przywrócono grę z kopii." : "Nie udało się przywrócić tej kopii.");
  });

  download.addEventListener("click", async () => {
    const text = saves.current();
    if (!save || text === null) return notify("Nie ma jeszcze czego pobrać.");
    const now = new Date();
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    const result = await save(`medival_times-${day}.json`, text);
    if (result === "failed") notify("Nie udało się pobrać kopii. Spróbuj na komputerze.");
  });

  upload.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const [picked] = file.files ?? [];
    file.value = "";
    if (!picked) return;
    try {
      ask(await picked.text(), `plik ${picked.name}`, upload);
    } catch {
      notify("Nie udało się odczytać pliku.");
    }
  });

  return {
    el: panel,
    update() {
      const text = SYNC_STATUS[saves.status()];
      setText(status, text);
      setText(dialogStatus, `${text}.`);
    },
  };
}

function button(text: string, className: string): HTMLButtonElement {
  const node = el("button", className, text);
  node.type = "button";
  return node;
}
