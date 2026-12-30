import type { Host } from "./controller";
import { createLocalStore } from "./browser";

/** Udawany localStorage jednego urządzenia, wspólny dla wszystkich kart. */
export function fakeDevice(startAt = 1_800_000_000_000) {
  const data = new Map<string, string>();
  const tabs: { listener: (key: string | null) => void }[] = [];
  const device = {
    now: startAt,
    data,
    /** Ile razy ktokolwiek zapisał. */
    writes: 0,
    readFails: false,
    writeFails: false,
    save: () => JSON.parse(data.get("medival_times.save")!),
    /** `deliverEvents: false`: karta nie dostaje zdarzeń `storage`, jakby się spóźniały. */
    openTab({ deliverEvents = true } = {}) {
      const own: { listener: (key: string | null) => void }[] = [];
      let visible = true;
      let visibilityChanged = () => {};
      let leave = () => {};
      const timers: { ms: number; run: () => void }[] = [];
      const host: Host = {
        now: () => device.now,
        isVisible: () => visible,
        every: (ms, run) => void timers.push({ ms, run }),
        onVisibilityChange: (run) => (visibilityChanged = run),
        onLeave: (run) => (leave = run),
      };
      const store = createLocalStore({
        now: host.now,
        storage: () => ({
          getItem(key) {
            if (device.readFails) throw new Error("SecurityError");
            return data.get(key) ?? null;
          },
          setItem(key, value) {
            if (device.writeFails) throw new Error("QuotaExceededError");
            data.set(key, value);
            device.writes += 1;
            for (const tab of tabs) if (!own.includes(tab)) tab.listener(key);
          },
        }),
        onStorage(listener) {
          const entry = { listener };
          own.push(entry);
          if (deliverEvents) tabs.push(entry);
        },
      });
      return {
        host,
        store,
        tick: () => timers.forEach(({ run }) => run()),
        setVisible(value: boolean) {
          visible = value;
          visibilityChanged();
        },
        close() {
          leave();
          for (const entry of own) if (tabs.includes(entry)) tabs.splice(tabs.indexOf(entry), 1);
        },
      };
    },
  };
  return device;
}
