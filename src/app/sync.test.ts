import { describe, expect, test } from "vitest";
import { testConfig } from "../game/testing";
import { HOUR, MINUTE } from "../game/units";
import { createController, TICK_INTERVAL } from "./controller";
import { createCopies } from "./copies";
import { createSync, PUSH_DELAY, RETRY_DELAY, START_TIMEOUT, type Remote } from "./sync";
import { fakeDevice } from "./testing";
import type { TextSlot } from "./types";

const config = testConfig();
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

/** Wspólna sieć i zegar dla kilku urządzeń. */
function fakeWorld() {
  let now = 1_800_000_000_000;
  const timers: { at: number; run: () => void }[] = [];
  const watchers = new Set<() => void>();
  const ticks = new Set<() => void>();
  const world = {
    text: null as string | null,
    writes: 0,
    online: true,
    async pass(ms: number) {
      for (const end = now + ms; now < end; ) {
        now += TICK_INTERVAL;
        for (const device of devices) device.now = now;
        for (const tick of ticks) tick();
        for (const timer of timers.splice(0)) timer.at <= now ? timer.run() : timers.push(timer);
        await flush();
      }
    },
    device() {
      const device = fakeDevice(now);
      devices.push(device);
      const slots = new Map<string, string>();
      const slot = (key: string): TextSlot => ({ read: () => slots.get(key) ?? null, write: (text) => void slots.set(key, text) });
      const copies = createCopies(slot("copies"), () => now);
      const net = { online: true };
      const check = () => {
        if (!world.online || !net.online) throw new Error("unavailable");
      };
      const remote: Remote = {
        read: async () => (check(), world.text),
        async write(text) {
          check();
          world.text = text;
          world.writes += 1;
          for (const watcher of [...watchers]) watcher();
        },
        onChange: (listener) => void watchers.add(() => net.online && listener()),
      };
      return {
        ...device,
        raw: device,
        net,
        copies,
        async open(connect: (() => Promise<Remote | null>) | null = async () => remote) {
          const tab = device.openTab();
          const sync = createSync({
            local: tab.store,
            synced: slot("synced"),
            keepLost: (text) => copies.add(text, "replaced"),
            later: (ms, run) => void timers.push({ at: now + ms, run }),
            connect,
          });
          let started = false;
          void sync.ready.then(() => (started = true));
          await flush();
          const start = () => {
            const game = createController({ config, store: sync.store, host: tab.host });
            ticks.add(tab.tick);
            return { game, sync, tab, sleep: () => ticks.delete(tab.tick), wake: () => ticks.add(tab.tick) };
          };
          return { start, sync, isReady: () => started };
        },
      };
    },
  };
  const devices: ReturnType<typeof fakeDevice>[] = [];
  return world;
}

const queue = (game: { view: { state: { castles: { queue: unknown[]; constructions: unknown[] }[] } } }) =>
  game.view.state.castles[0]!.queue.length + game.view.state.castles[0]!.constructions.length;

describe("dwa urządzenia", () => {
  test("gra zaczęta na laptopie trwa dalej na telefonie, a zmiany widać na obu", async () => {
    const world = fakeWorld();
    const laptop = (await world.device().open()).start();
    await flush();
    laptop.game.enqueue("keep", "keep", 3);
    await world.pass(PUSH_DELAY + 1000);
    expect(laptop.sync.status()).toBe("saved");

    const phone = (await world.device().open()).start();
    expect(phone.game.view.state).toEqual(laptop.game.view.state);
    phone.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    expect(queue(laptop.game)).toBe(5);
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
  });

  test("laptop wybudzony po akcji na telefonie nie kasuje jej", async () => {
    const world = fakeWorld();
    const device = world.device();
    const laptop = (await device.open()).start();
    laptop.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    laptop.sleep();
    device.net.online = false;
    await world.pass(HOUR);
    const phone = (await world.device().open()).start();
    phone.game.enqueue("keep", "keep", 1);
    phone.game.dismissReport();
    await world.pass(3000);
    device.net.online = true;
    laptop.wake();
    await world.pass(MINUTE);
    laptop.sync.refresh();
    await world.pass(3000);
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
    expect(queue(phone.game)).toBe(2);
  });

  test("dwa bezczynne ekrany nie piszą do sieci na zmianę", async () => {
    const world = fakeWorld();
    (await world.device().open()).start();
    await world.pass(3000);
    (await world.device().open()).start();
    await world.pass(3000);
    const before = world.writes;
    await world.pass(20 * MINUTE);
    expect(world.writes - before).toBeLessThanOrEqual(6);
  });
});

describe("brak sieci", () => {
  test("gra na urządzeniu rusza bez sieci i wysyła zmiany, gdy sieć wróci", async () => {
    const world = fakeWorld();
    const device = world.device();
    const first = (await device.open()).start();
    await world.pass(3000);
    first.sleep();
    world.online = false;
    const opened = await device.open();
    expect(opened.isReady()).toBe(true);
    const { game, sync } = opened.start();
    game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    expect(sync.status()).toBe("offline");
    world.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(sync.status()).toBe("saved");
    expect((await world.device().open()).start().game.view.state).toEqual(game.view.state);
  });

  test("nowe urządzenie czeka na sieć zamiast zaczynać drugą grę", async () => {
    const world = fakeWorld();
    const laptop = (await world.device().open()).start();
    laptop.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    world.online = false;
    const phone = await world.device().open();
    await world.pass(START_TIMEOUT * 4);
    expect(phone.isReady()).toBe(false);
    world.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(phone.isReady()).toBe(true);
    expect(queue(phone.start().game)).toBe(2);
  });

  test("bez konta Claude gra działa tylko lokalnie", async () => {
    const world = fakeWorld();
    const opened = await world.device().open(null);
    expect(opened.isReady()).toBe(true);
    const { game, sync } = opened.start();
    expect(game.enqueue("keep", "keep", 1).ok).toBe(true);
    expect(sync.status()).toBe("local");
  });

  test("zablokowany magazyn przeglądarki nie przeszkadza, gdy działa sieć", async () => {
    const world = fakeWorld();
    const device = world.device();
    device.raw.readFails = device.raw.writeFails = true;
    const { game } = (await device.open()).start();
    game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    expect(game.view.problem).toBeNull();
    expect(queue((await world.device().open()).start().game)).toBe(2);
  });
});

describe("kopie", () => {
  test("przywrócona kopia obowiązuje na wszystkich urządzeniach", async () => {
    const world = fakeWorld();
    const device = world.device();
    const laptop = (await device.open()).start();
    laptop.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    const copy = world.text!;
    const phone = (await world.device().open()).start();
    phone.game.enqueue("keep", "keep", 4);
    await world.pass(3000);
    expect(laptop.game.restore("{zepsuty")).toBe(false);
    expect(laptop.game.restore(copy)).toBe(true);
    await world.pass(3000);
    expect(queue(phone.game)).toBe(1);
    expect(phone.game.view.state).toEqual(laptop.game.view.state);
  });

  test("dzienna kopia powstaje raz na dobę, a uszkodzonych nie ma na liście", async () => {
    const world = fakeWorld();
    const device = world.device();
    (await device.open()).start();
    await world.pass(2000);
    device.copies.addDaily(world.text);
    device.copies.addDaily(world.text);
    device.copies.add("{zepsuty", "replaced");
    expect(device.copies.list().map((c) => c.reason)).toEqual(["daily"]);
  });
});
