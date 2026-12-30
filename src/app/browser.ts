import { defaultConfig } from "../game/config";
import { createController, type Host } from "./controller";
import type { SaveStore } from "./save";
import type { GameController } from "./types";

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

export function startBrowserGame(): GameController {
  const host: Host = {
    now: () => Date.now(),
    isVisible: () => document.visibilityState === "visible",
    every: (ms, run) => void window.setInterval(run, ms),
    onVisibilityChange: (run) => document.addEventListener("visibilitychange", run),
    onLeave: (run) => window.addEventListener("pagehide", run),
  };
  const store = createLocalStore({
    storage: () => window.localStorage,
    now: host.now,
    onStorage: (listener) => window.addEventListener("storage", (event) => listener(event.key)),
  });
  return createController({ config: defaultConfig, store, host });
}
