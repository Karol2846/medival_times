import { markOf, reconcile, sameMark, TIME_PUSH_INTERVAL, type Base, type Mark } from "./reconcile";
import { decodeSave, type SaveStore } from "./save";
import type { SyncStatus, TextSlot } from "./types";

/** Zapis w sieci. Metody odrzucają obietnicę, gdy sieć nie odpowiada. */
export interface Remote {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  /** Zapis w sieci mógł się zmienić. */
  onChange(listener: () => void): void;
}

export interface SyncDeps {
  local: SaveStore;
  /** Znacznik ostatniego zapisu z sieci, który gra na urządzeniu już uwzględnia (`Base`). */
  synced: TextSlot;
  /** false: kopii nie udało się odłożyć. */
  keepLost(text: string): boolean;
  now(): number;
  later(ms: number, run: () => void): void;
  /** null: gra działa tylko lokalnie. */
  connect: (() => Promise<Remote>) | null;
}

/** Tyle czekamy na sieć przy starcie i po powrocie, gdy na urządzeniu jest już gra, w którą da się grać. */
export const START_TIMEOUT = 5000;
/** Seria szybkich akcji idzie do sieci jednym zapisem. */
export const PUSH_DELAY = 800;
export const RETRY_DELAY = 15_000;
/** Tyle czekamy na odpowiedź. Potem zapytanie uznajemy za nieudane, choć wysłany zapis mógł dojść. */
export const NETWORK_TIMEOUT = 10_000;

/**
 * Magazyn lokalny z kopią w sieci. Gra pisze i czyta od razu z urządzenia,
 * a uzgadnianie z siecią biegnie w tle.
 */
export function createSync({ local, synced, keepLost, later, now, connect }: SyncDeps) {
  const listeners = new Set<() => void>();
  /** Czekają na najbliższą odpowiedź sieci. */
  const waiting = new Set<() => void>();
  let remote: Remote | null = null;
  let status: SyncStatus = connect ? "saving" : "local";
  let busy = false;
  let again = false;
  let planned = false;
  let retrying = false;
  /** Zastępuje magazyn urządzenia, gdy przeglądarka go blokuje, a sieć działa. */
  let memory: string | null = null;
  /** Znacznik dla `memory`. Na urządzeniu leży wtedy starszy zapis i musi zostać przy swoim znaczniku. */
  let memoryBase: Base | null = null;
  /** Gra sprzed pierwszego połączenia, której urządzenie nie przyjęło. Czeka na uzgadnianie z siecią. */
  let unsaved: string | null = null;
  /** Magazyn urządzenia nie działa, więc bez sieci postęp żyje tylko do zamknięcia strony. */
  let blocked = false;
  /** Gra z sieci ma zastąpić lokalną, której nie da się odłożyć. Do skutku obie strony zostają nietknięte. */
  let notKept = false;
  let backedUp: string | null = null;
  /** Zapis, o którym wiemy, że jest w sieci. */
  let confirmed: { mark: Mark; time: number } | null = null;

  const describe = (text: string | null) => {
    const found = text === null ? null : decodeSave(text);
    return found?.kind === "ok" ? { mark: markOf(found.save), time: found.save.session.state.time } : null;
  };
  function readLocal(): string | null {
    if (memory !== null) return memory;
    try {
      return local.read();
    } catch (error) {
      blocked = true;
      throw error;
    }
  }
  function writeLocal(text: string): void {
    try {
      local.write(text);
      blocked = false;
      unsaved = null;
    } catch (error) {
      blocked = true;
      if (!remote) {
        unsaved = text;
        throw error;
      }
      if (memory === null) memoryBase = readBase();
      memory = text;
      return;
    }
    if (memory === null) return;
    memory = null;
    if (memoryBase) writeBase(memoryBase);
  }
  const localText = (): string | null => {
    try {
      return readLocal();
    } catch {
      return null;
    }
  };
  function readBase(): Base | null {
    if (memory !== null) return memoryBase;
    try {
      const base = JSON.parse(synced.read() ?? "null") as Base | null;
      // Starsze znaczniki nie znały decyzji ani `decidedAt`, tak samo jak starsze zapisy.
      return base && { ...base, decisions: base.decisions ?? base.revision, decidedAt: base.decidedAt ?? 0 };
    } catch {
      return null;
    }
  }
  function writeBase(base: Base): void {
    if (memory !== null) {
      memoryBase = base;
      return;
    }
    try {
      synced.write(JSON.stringify(base));
    } catch {
      // Bez znacznika następne uzgadnianie będzie ostrożniejsze, ale nic nie zepsuje.
    }
  }

  /** Po połączeniu niezapisana gra zastępuje starszą z urządzenia, chyba że nowszą zapisała tam druga karta. */
  function takeUnsaved(): void {
    const own = unsaved === null ? null : describe(unsaved);
    if (!own) return;
    const device = decodeSave(localText() ?? "");
    if (device.kind === "newerVersion") return;
    if (device.kind === "ok") {
      const { startedAt, revision } = device.save;
      // Równa rewizja: druga karta zapisała już decyzję pod numerem, który ta gra dopiero miała dostać.
      if (startedAt === own.mark.startedAt ? revision >= own.mark.revision : startedAt > own.mark.startedAt) return;
    }
    memoryBase = readBase();
    memory = unsaved;
    for (const listener of [...listeners]) listener();
  }

  /** false: zdrowa gra nie trafiła do kopii. */
  function keep(lost: string): boolean {
    if (decodeSave(lost).kind === "ok") return keepLost(lost);
    if (lost === backedUp) return true;
    try {
      local.backup(lost);
      backedUp = lost;
    } catch {
      // Uszkodzonego zapisu i tak nie da się przywrócić, więc nie zatrzymuje zdrowej gry.
    }
    return true;
  }

  const limited = <T>(answer: Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      later(NETWORK_TIMEOUT, () => reject(new Error("timeout")));
      answer.then(resolve, reject);
    });

  async function syncOnce(from: Remote): Promise<void> {
    const asked = now();
    const baseBefore = JSON.stringify(readBase());
    const remoteText = await limited(from.read());
    // Urządzenie zasnęło albo druga karta zdążyła coś wysłać, więc odpowiedź może być nieaktualna.
    if (Math.abs(now() - asked) >= NETWORK_TIMEOUT || JSON.stringify(readBase()) !== baseBefore) {
      again = true;
      return;
    }
    // Od odczytu lokalnego do zapisania znacznika nie ma przerwy, więc żadna akcja gracza nie wpadnie pomiędzy.
    const before = localText();
    const merge = reconcile(before, remoteText, readBase());
    const kept = merge.lost === null || keep(merge.lost);
    // Gdy gracz w tym czasie gra dalej, przegrać może już gra z sieci. Ona też czeka wtedy na swoją kopię.
    notKept = !kept && (notKept || merge.lost === before);
    if (notKept) {
      for (const done of [...waiting]) answer(done);
      retry();
      return;
    }
    if (merge.local !== null) writeLocal(merge.local);
    // Znacznik jeszcze przed wysłaniem: ponowna próba nie rozstrzyga od nowa i nie odkłada drugiej kopii.
    const theirs = describe(remoteText);
    const ours = describe(localText());
    if (theirs && ours) {
      const moved = theirs.mark.startedAt !== ours.mark.startedAt;
      const sending = merge.remote === null ? null : decodeSave(merge.remote);
      writeBase({
        ...theirs.mark,
        ...(moved && { continuedAs: ours.mark.startedAt }),
        ...(sending?.kind === "ok" && { sent: markOf(sending.save) }),
      });
    }
    if (merge.local !== null) for (const listener of [...listeners]) listener();
    for (const done of [...waiting]) answer(done);
    if (merge.remote !== null) {
      await limited(from.write(merge.remote));
      const sent = describe(merge.remote);
      if (sent) writeBase(sent.mark);
    }
    confirmed = describe(merge.remote ?? remoteText);
  }

  async function sync(): Promise<void> {
    if (!connect) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      if (!remote) {
        const found = await limited(connect());
        found.onChange(() => void sync());
        remote = found;
        takeUnsaved();
      }
      do {
        again = false;
        await syncOnce(remote);
      } while (again);
      // Akcja z czasu wysyłania dopiero czeka na swoją kolej.
      status = planned ? "saving" : "saved";
    } catch {
      status = "offline";
      retry();
      // Tuż po wybudzeniu sieć często dopiero wstaje, a gracz czeka na raport.
      if (waiting.size > 0) later(1000, () => waiting.size > 0 && void sync());
    } finally {
      busy = false;
    }
  }

  function answer(done: () => void): void {
    if (waiting.delete(done)) done();
  }

  function retry(): void {
    if (retrying) return;
    retrying = true;
    later(RETRY_DELAY, () => {
      retrying = false;
      void sync();
    });
  }

  function plan(): void {
    if (planned) return;
    planned = true;
    later(PUSH_DELAY, () => {
      planned = false;
      void sync();
    });
  }

  function noticeWrite(text: string): void {
    if (!remote) return;
    const written = describe(text);
    if (!written) return;
    const decided = !sameMark(written.mark, confirmed?.mark ?? null);
    if (!decided && written.time - confirmed!.time < TIME_PUSH_INTERVAL) return;
    if (decided && status === "saved") status = "saving";
    plan();
  }

  /** Bez gry na urządzeniu czekamy do skutku: nowa gra zaczęta obok istniejącej tylko by przeszkadzała. */
  const ready = new Promise<void>((resolve) => {
    if (!connect) return resolve();
    const settle = () => {
      if (status === "offline" && localText() === null) later(1000, settle);
      else resolve();
    };
    void sync().then(settle);
    later(START_TIMEOUT, () => localText() !== null && resolve());
  });

  function currentStatus(): SyncStatus {
    if (blocked && (notKept || status === "offline" || status === "local")) return "unavailable";
    return notKept ? "notKept" : status;
  }

  const store: SaveStore = {
    read: () => (remote ? localText() : readLocal()),
    write(text) {
      writeLocal(text);
      noticeWrite(text);
    },
    backup: (text) => local.backup(text),
    onChange(listener) {
      listeners.add(listener);
      local.onChange(listener);
    },
    isLosing: () => currentStatus() === "unavailable",
    isNotKept: () => currentStatus() === "notKept",
    ...(connect && {
      refresh(done: () => void) {
        waiting.add(done);
        later(START_TIMEOUT, () => answer(done));
        void sync();
      },
    }),
  };
  return { store, ready, status: currentStatus, refresh: () => void sync() };
}
