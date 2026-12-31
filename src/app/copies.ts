import { DAY, HOUR } from "../game/units";
import { decodeSave } from "./save";
import type { Host } from "./controller";
import type { CopyReason, SaveCopy, TextSlot } from "./types";

/** Osobne limity, żeby seria przywróceń nie wypchnęła kopii z poprzednich dni. */
const LIMITS: Record<CopyReason, number> = { daily: 3, replaced: 3, beforeRestore: 3 };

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

  function add(text: string, reason: CopyReason): void {
    // Uszkodzony tekst tylko zająłby miejsce kopii, którą da się przywrócić.
    if (decodeSave(text).kind !== "ok") return;
    const left = { ...LIMITS };
    const copies = [{ at: now(), reason, text }, ...all()].filter((copy) => left[copy.reason]-- > 0);
    try {
      slot.write(JSON.stringify(copies));
    } catch {
      // Brak miejsca albo zablokowany magazyn. Gra zgłasza to sama przy zwykłym zapisie.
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

const isCopy = (v: unknown): v is SaveCopy => {
  const copy = v as Partial<SaveCopy> | null;
  return typeof copy?.at === "number" && typeof copy.text === "string" && Object.hasOwn(LIMITS, copy.reason ?? "");
};
