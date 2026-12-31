import { markOf, reconcile, sameMark, TIME_PUSH_INTERVAL, type Mark } from "./reconcile";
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
  /** Ostatni zapis wspólny dla urządzenia i sieci. */
  synced: TextSlot;
  keepLost(text: string): void;
  later(ms: number, run: () => void): void;
  /** null: gra działa tylko lokalnie. */
  connect: (() => Promise<Remote | null>) | null;
}

/** Tyle czekamy na sieć, gdy na urządzeniu jest już gra, w którą da się grać. */
export const START_TIMEOUT = 5000;
/** Seria szybkich akcji idzie do sieci jednym zapisem. */
export const PUSH_DELAY = 800;
export const RETRY_DELAY = 15_000;
/**
 * Magazyn lokalny z kopią w sieci. Gra pisze i czyta od razu z urządzenia,
 * a uzgadnianie z siecią biegnie w tle.
 */
export function createSync({ local, synced, keepLost, later, connect }: SyncDeps) {
  const listeners = new Set<() => void>();
  let remote: Remote | null = null;
  let status: SyncStatus = connect ? "saving" : "local";
  let busy = false;
  let again = false;
  let planned = false;
  let retrying = false;
  /** Zastępuje magazyn urządzenia, gdy przeglądarka go blokuje, a sieć działa. */
  let memory: string | null = null;
  /** Zapis, o którym wiemy, że jest w sieci. */
  let confirmed: { mark: Mark; time: number } | null = null;

  const describe = (text: string | null) => {
    const found = text === null ? null : decodeSave(text);
    return found?.kind === "ok" ? { mark: markOf(found.save), time: found.save.session.state.time } : null;
  };
  const readLocal = (): string | null => memory ?? local.read();
  function writeLocal(text: string): void {
    try {
      local.write(text);
      memory = null;
    } catch (error) {
      if (!remote) throw error;
      memory = text;
    }
  }
  const localText = (): string | null => {
    try {
      return readLocal();
    } catch {
      return null;
    }
  };
  const readBase = (): Mark | null => {
    try {
      return JSON.parse(synced.read() ?? "null") as Mark | null;
    } catch {
      return null;
    }
  };

  function confirm(text: string | null): void {
    confirmed = describe(text);
    if (!confirmed) return;
    try {
      synced.write(JSON.stringify(confirmed.mark));
    } catch {
      // Bez znacznika następne uzgadnianie będzie ostrożniejsze, ale nic nie zepsuje.
    }
  }

  async function syncOnce(from: Remote): Promise<void> {
    const remoteText = await from.read();
    // Od odczytu lokalnego do lokalnego zapisu nie ma przerwy, więc żadna akcja gracza nie wpadnie pomiędzy.
    const merge = reconcile(localText(), remoteText, readBase());
    if (merge.lost !== null) keepLost(merge.lost);
    if (merge.local !== null) writeLocal(merge.local);
    if (merge.remote !== null) {
      await from.write(merge.remote);
      confirm(merge.remote);
    } else {
      confirm(remoteText);
    }
    if (merge.local !== null) for (const listener of [...listeners]) listener();
  }

  async function sync(): Promise<void> {
    if (!remote) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        await syncOnce(remote);
      } while (again);
      status = "saved";
    } catch {
      status = "offline";
      retry();
    } finally {
      busy = false;
    }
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
    const now = describe(text);
    if (!now) return;
    const decided = !sameMark(now.mark, confirmed?.mark ?? null);
    if (!decided && now.time - confirmed!.time < TIME_PUSH_INTERVAL) return;
    if (decided && status === "saved") status = "saving";
    plan();
  }

  async function start(): Promise<void> {
    remote = (await connect?.()) ?? null;
    if (!remote) {
      status = "local";
      return;
    }
    remote.onChange(() => void sync());
    await sync();
  }

  /** Bez gry na urządzeniu czekamy do skutku: nowa gra zaczęta obok istniejącej tylko by przeszkadzała. */
  const ready = new Promise<void>((resolve) => {
    if (!connect) return resolve();
    const settle = () => {
      if (status === "offline" && localText() === null) later(1000, settle);
      else resolve();
    };
    start().catch(() => (status = "local")).then(settle);
    later(START_TIMEOUT, () => localText() !== null && resolve());
  });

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
  };
  return { store, ready, status: () => status, refresh: () => void sync() };
}
