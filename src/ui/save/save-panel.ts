import type { RestoreResult, SaveCenter, SaveCopy, SaveFile } from "../../app/types";
import type { Component, Notify } from "../component";
import { button, el, setText, syncChildren } from "../dom";
import { createQuestion } from "../question";
import { COPY_REASONS, saveStatus } from "../texts";
import "./save.css";

const DATE = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

const RESTORE_MESSAGES: Record<RestoreResult, string> = {
  restored: "Przywrócono grę z kopii.",
  notKept: "Nie udało się odłożyć obecnej gry, więc nic się nie zmieniło. Najpierw pobierz kopię zapisu do pliku.",
  failed: "Nie udało się przywrócić tej kopii.",
};

/** Stan zapisu pod kolejką i okno z kopiami. */
export function createSavePanel(saves: SaveCenter, notify: Notify): Component {
  const status = el("span", "save-status");
  const open = button("btn", "Zapis gry");
  const panel = el("section", "save-panel", status, open);

  const dialog = el("dialog", "report save-dialog");
  const title = el("h2", "", "Zapis gry");
  title.id = "save-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const dialogStatus = el("p", "save-status");
  dialogStatus.setAttribute("role", "status");

  const download = button("btn", "Pobierz kopię zapisu");
  download.hidden = true;
  const file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  const upload = button("btn", "Wczytaj kopię z pliku");

  const list = el("ul", "save-copies");
  const empty = el("p", "report-note", "Nie ma jeszcze żadnej. Gra sama odkłada jedną dziennie.");
  const close = button("btn btn-main report-close", "Wróć do gry");
  close.autofocus = true;

  const question = createQuestion({
    id: "restore-question-text",
    keepLabel: "Zostaw obecną grę",
    onConfirm: restoreChosen,
    onKeep() {
      stopAsking();
      asker?.focus();
    },
  });
  question.el.hidden = true;

  const content = el(
    "div",
    "report-content",
    title,
    dialogStatus,
    el("div", "save-actions", download, upload, file),
    question.el,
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
    question.show(`Przywrócić grę: ${what}? Zastąpi obecną na wszystkich urządzeniach. Obecna trafi do kopii.`, "Przywróć");
    question.el.hidden = false;
    question.focus();
  }

  function stopAsking(): void {
    chosen = null;
    question.el.hidden = true;
  }

  function render(): void {
    stopAsking();
    const copies = saves.copies();
    empty.hidden = copies.length > 0;
    syncChildren(list, copies.map(row));
  }

  function row(copy: SaveCopy): HTMLElement {
    const date = DATE.format(copy.at);
    const restore = button("btn", "Przywróć");
    restore.setAttribute("aria-label", `Przywróć: ${COPY_REASONS[copy.reason]}, ${date}`);
    restore.addEventListener("click", () => ask(copy.text, `kopia z ${date}`, restore));
    return el("li", "", el("span", "", el("strong", "num", date), el("span", "report-note", COPY_REASONS[copy.reason])), restore);
  }

  /** Komunikat pod otwartym oknem byłby niewidoczny. */
  function fail(message: string): void {
    dialog.close();
    notify(message);
  }

  open.addEventListener("click", () => {
    render();
    dialog.showModal();
    content.scrollTop = 0;
  });
  close.addEventListener("click", () => dialog.close());
  function restoreChosen(): void {
    if (chosen === null) return;
    // Najpierw zamknięcie: przywrócenie potrafi otworzyć raport, a po nim focus ma wrócić na stronę.
    dialog.close();
    notify(RESTORE_MESSAGES[saves.restore(chosen)]);
  }

  download.addEventListener("click", async () => {
    const text = saves.current();
    if (!save || text === null) return fail("Nie ma jeszcze czego pobrać.");
    const now = new Date();
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    const result = await save(`medival_times-${day}.json`, text);
    if (result === "failed") fail("Nie udało się pobrać kopii. Spróbuj na komputerze.");
  });

  upload.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const [picked] = file.files ?? [];
    file.value = "";
    if (!picked) return;
    try {
      ask(await picked.text(), `plik ${picked.name}`, upload);
    } catch {
      fail("Nie udało się odczytać pliku.");
    }
  });

  return {
    el: panel,
    update(view) {
      const text = saveStatus(saves.status(), view.problem);
      setText(status, text);
      setText(dialogStatus, text.endsWith(".") ? text : `${text}.`);
    },
  };
}
