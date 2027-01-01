import { DAY, HOUR } from "../game/units";
import { decodeSave, loadSave, type SaveStore } from "./save";
import type { Host } from "./controller";
import type { CopyReason, GameController, RestoreResult, SaveCopy, TextSlot } from "./types";

/** Osobne limity, żeby seria przywróceń nie wypchnęła kopii z poprzednich dni. */
const LIMITS: Record<CopyReason, number> = { daily: 3, replaced: 3, beforeRestore: 3 };
/** Obecna i poprzednia: po awarii zdrowe kopie są w poprzedniej. Limit dziennych liczy się w każdej osobno. */
const GAMES_WITH_DAILY = 2;

export function createCopies(slot: TextSlot, now: () => number) {
  /** Od najnowszej. Kopie to dodatek, więc żaden błąd nie może zatrzymać gry. */
  function all(): SaveCopy[] {
    try {
      const raw: unknown = JSON.parse(slot.read() ?? "[]");
      return Array.isArray(raw) ? raw.filter(isCopy) : [];
    } catch {
      return [];
    }
  }

  /** false: kopii nie udało się odłożyć. */
  function add(text: string, reason: CopyReason): boolean {
    // Uszkodzony tekst tylko zająłby miejsce kopii, którą da się przywrócić.
    if (decodeSave(text).kind !== "ok") return false;
    const copies = withinLimits([{ at: now(), reason, text }, ...all()]);
    try {
      slot.write(JSON.stringify(copies));
      return true;
    } catch {
      // Brak miejsca albo zablokowany magazyn. Gra zgłasza to sama przy zwykłym zapisie.
      return false;
    }
  }

  return {
    add,
    /** Odkłada zdrowy zapis najwyżej raz na dobę. */
    addDaily(text: string | null): void {
      if (text === null || decodeSave(text).kind !== "ok") return;
      const last = all().find((copy) => copy.reason === "daily");
      if (!last || Math.abs(now() - last.at) >= DAY) add(text, "daily");
    },
    /** Tylko te, które da się przywrócić. */
    list: (): SaveCopy[] => all().filter((copy) => decodeSave(copy.text).kind === "ok"),
  };
}

/** Strona potrafi być otwarta tygodniami, więc samo jej uruchomienie nie wystarczy. */
export function keepDailyCopies(host: Host, copies: ReturnType<typeof createCopies>, read: () => string | null): void {
  const keep = () => copies.addDaily(read());
  keep();
  host.every(HOUR, keep);
  host.onVisibilityChange(() => host.isVisible() && keep());
}

/** Zastępuje grę kopią, ale dopiero gdy obecna jest odłożona. Gry bez żadnej decyzji nie ma co chronić. */
export function restoreCopy(
  text: string,
  controller: Pick<GameController, "current" | "restore">,
  copies: ReturnType<typeof createCopies>,
  store: SaveStore,
): RestoreResult {
  // Zły plik nie może zostawić zbędnej kopii.
  if (decodeSave(text).kind !== "ok") return "failed";
  // Może tam leżeć gra, której nie widać.
  if (loadSave(store).kind === "unavailable") return "notKept";
  const current = controller.current();
  const found = decodeSave(current);
  if (found.kind === "ok" && !copies.add(current, "beforeRestore") && found.save.decisions > 0) return "notKept";
  return controller.restore(text) ? "restored" : "failed";
}

/** Oczekuje kopii od najnowszej. */
function withinLimits(copies: SaveCopy[]): SaveCopy[] {
  const left = { ...LIMITS };
  const keptByGame = new Map<number, number>();
  return copies.filter((copy) => {
    // Ta sama gra dostaje czasem nowy numer (`takeRemote`) i wygląda jak druga, więc ostatnie kopie zostają zawsze.
    const recent = left[copy.reason]-- > 0;
    const found = decodeSave(copy.text);
    if (copy.reason !== "daily" || found.kind !== "ok") return recent;
    const game = found.save.startedAt;
    if (!keptByGame.has(game) && keptByGame.size >= GAMES_WITH_DAILY) return recent;
    const kept = keptByGame.get(game) ?? 0;
    keptByGame.set(game, kept + 1);
    return kept < LIMITS.daily;
  });
}

const isCopy = (v: unknown): v is SaveCopy => {
  const copy = v as Partial<SaveCopy> | null;
  return typeof copy?.at === "number" && typeof copy.text === "string" && Object.hasOwn(LIMITS, copy.reason ?? "");
};
