import { defaultConfig } from "../game/config";
import { createController, type Host } from "./controller";
import { connectDownloads, connectRemote, getPlatform } from "./claude";
import { createCopies, keepDailyCopies } from "./copies";
import type { SaveStore } from "./save";
import { createSync } from "./sync";
import type { GameController, SaveCenter, SaveFile, TextSlot } from "./types";

const SAVE_KEY = "medival_times.save";

export interface StorageDeps {
  /** Funkcja, bo samo sięgnięcie po `window.localStorage` potrafi rzucić wyjątkiem. */
  storage(): Pick<Storage, "getItem" | "setItem">;
  now(): number;
  /** Zdarzenie `storage`; klucz null oznacza wyczyszczenie całego magazynu. */
  onStorage(listener: (key: string | null) => void): void;
}

export function createLocalStore({ storage, now, onStorage }: StorageDeps): SaveStore {
  return {
    read: () => storage().getItem(SAVE_KEY),
    write: (text) => storage().setItem(SAVE_KEY, text),
    backup: (text) => storage().setItem(`${SAVE_KEY}.corrupted.${now()}`, text),
    onChange: (listener) => onStorage((key) => (key === SAVE_KEY || key === null) && listener()),
  };
}

const COPIES_KEY = "medival_times.copies";
const SYNCED_KEY = "medival_times.synced";

export interface BrowserGame {
  controller: GameController;
  saves: SaveCenter;
}

/** Uruchamia grę w przeglądarce. Na stronie w Claude najpierw czeka na zapis z sieci. */
export async function startBrowserGame(onWaiting: () => void): Promise<BrowserGame> {
  const host: Host = {
    now: () => Date.now(),
    isVisible: () => document.visibilityState === "visible",
    every: (ms, run) => void window.setInterval(run, ms),
    onVisibilityChange: (run) => document.addEventListener("visibilitychange", run),
    onLeave: (run) => window.addEventListener("pagehide", run),
  };
  const local = createLocalStore({
    storage: () => window.localStorage,
    now: host.now,
    onStorage: (listener) => window.addEventListener("storage", (event) => listener(event.key)),
  });
  const slot = (key: string): TextSlot => ({
    read: () => window.localStorage.getItem(key),
    write: (text) => window.localStorage.setItem(key, text),
  });
  const copies = createCopies(slot(COPIES_KEY), host.now);
  const platform = getPlatform();
  const sync = createSync({
    local,
    synced: slot(SYNCED_KEY),
    keepLost: (text) => copies.add(text, "replaced"),
    now: host.now,
    later: (ms, run) => void window.setTimeout(run, ms),
    connect: platform ? () => connectRemote(platform) : null,
  });

  const waiting = window.setTimeout(onWaiting, 400);
  await sync.ready;
  window.clearTimeout(waiting);

  keepDailyCopies(host, copies, () => readOrNull(sync.store));
  // Po powrocie drugie urządzenie mogło już grać dalej, a przed odejściem ostatnia akcja ma zdążyć do sieci.
  host.onVisibilityChange(() => sync.refresh());
  const controller = createController({ config: defaultConfig, store: sync.store, host });
  const saves: SaveCenter = {
    status: () => sync.status(),
    copies: () => copies.list(),
    current: () => readOrNull(sync.store),
    restore(text) {
      const before = readOrNull(sync.store);
      if (!controller.restore(text)) return false;
      if (before !== null) copies.add(before, "beforeRestore");
      return true;
    },
    download: platform ? () => connectDownloads(platform) : async () => saveWithLink,
  };
  return { controller, saves };
}

function readOrNull(store: SaveStore): string | null {
  try {
    return store.read();
  } catch {
    return null;
  }
}

/** Zwykłe pobranie pliku, poza stroną w Claude. */
const saveWithLink: SaveFile = async (filename, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
};
