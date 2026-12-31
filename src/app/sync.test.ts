import { describe, expect, test } from "vitest";
import { testConfig } from "../game/testing";
import { DAY, HOUR, MINUTE } from "../game/units";
import { connectRemote } from "./claude";
import { createController, TICK_INTERVAL } from "./controller";
import { createCopies, keepDailyCopies } from "./copies";
import { TIME_PUSH_INTERVAL } from "./reconcile";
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
      const net = { online: true, writeFails: false };
      const check = () => {
        if (!world.online || !net.online) throw new Error("unavailable");
      };
      const remote: Remote = {
        read: async () => (check(), world.text),
        async write(text) {
          check();
          if (net.writeFails) throw new Error("unavailable");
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
        remote,
        copies,
        async open(connect: (() => Promise<Remote>) | null = async () => remote) {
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
    await world.pass(5 * TIME_PUSH_INTERVAL);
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

describe("co mogło zgubić grę", () => {
  test("brak miejsca na urządzeniu nie cofa gry w sieci po ponownym otwarciu", async () => {
    const world = fakeWorld();
    const device = world.device();
    const first = (await device.open()).start();
    await world.pass(3000);
    device.raw.writeFails = true;
    first.game.enqueue("keep", "keep", 5);
    await world.pass(3000);
    first.sleep();
    device.raw.writeFails = false;
    const again = (await device.open()).start();
    await world.pass(3000);
    expect(queue(again.game)).toBe(5);
    expect(queue((await world.device().open()).start().game)).toBe(5);
    expect(device.copies.list()).toEqual([]);
  });

  test("po odzyskaniu miejsca gra dalej zgadza się z siecią, bez zbędnych kopii", async () => {
    const world = fakeWorld();
    const device = world.device();
    const { game } = (await device.open()).start();
    await world.pass(3000);
    device.raw.writeFails = true;
    game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    device.raw.writeFails = false;
    game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    expect(world.text).toBe(device.data.get("medival_times.save"));
    expect(device.copies.list()).toEqual([]);
  });

  test("laptop bez żadnej decyzji ustępuje telefonowi, na którym gracz grał", async () => {
    const world = fakeWorld();
    const device = world.device();
    const laptop = (await device.open()).start();
    await world.pass(3000);
    laptop.sleep();
    const phone = (await world.device().open()).start();
    device.net.online = false;
    phone.game.enqueue("keep", "keep", 3);
    await world.pass(HOUR);
    laptop.wake();
    await world.pass(2000);
    laptop.game.dismissReport();
    await world.pass(2000);
    device.net.online = true;
    laptop.sync.refresh();
    await world.pass(RETRY_DELAY + 3000);
    expect(queue(laptop.game)).toBe(3);
    expect(queue(phone.game)).toBe(3);
  });

  test.each([
    ["ta sama gra", false],
    ["dwie różne gry", true],
  ])("kłopoty z wysyłaniem nie mnożą kopii: %s", async (_name, otherGame) => {
    const world = fakeWorld();
    const phone = (await world.device().open()).start();
    await world.pass(3000);
    const device = world.device();
    const laptop = (await device.open(otherGame ? null : undefined)).start();
    laptop.sleep();
    device.net.online = false;
    phone.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    laptop.game.enqueue("keep", "keep", 2);
    device.net.online = true;
    device.net.writeFails = true;
    const again = (await device.open()).start();
    await world.pass(RETRY_DELAY * 6);
    expect(again.sync.status()).toBe("offline");
    expect(device.copies.list()).toHaveLength(1);
    device.net.writeFails = false;
    await world.pass(RETRY_DELAY + 3000);
    expect(again.sync.status()).toBe("saved");
    expect(device.copies.list()).toHaveLength(1);
    expect(queue(again.game)).toBe(1);
    expect(queue(phone.game)).toBe(1);
  });

  test("nieudane połączenie przy starcie jest ponawiane, a nowe urządzenie nie zaczyna drugiej gry", async () => {
    const world = fakeWorld();
    const laptop = (await world.device().open()).start();
    laptop.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    const device = world.device();
    let fails = true;
    const phone = await device.open(async () => {
      if (fails) throw new Error("unavailable");
      return device.remote;
    });
    await world.pass(START_TIMEOUT * 2);
    expect(phone.isReady()).toBe(false);
    fails = false;
    await world.pass(RETRY_DELAY + 3000);
    expect(phone.isReady()).toBe(true);
    expect(queue(phone.start().game)).toBe(2);
  });

  test("brak zapisu online na stronie w Claude to błąd połączenia, a nie gra lokalna", async () => {
    await expect(connectRemote({ use: async () => null })).rejects.toThrow();
  });
});

describe("kopie", () => {
  test("strona otwarta przez kilka dni dalej odkłada kopie", () => {
    const device = fakeDevice();
    const tab = device.openTab();
    let kept: string | null = null;
    const copies = createCopies({ read: () => kept, write: (text) => void (kept = text) }, () => device.now);
    createController({ config, store: tab.store, host: tab.host });
    keepDailyCopies(tab.host, copies, () => tab.store.read());
    for (let day = 0; day < 2; day++) {
      device.now += DAY;
      tab.tick();
    }
    expect(copies.list()).toHaveLength(3);
  });

  test("uszkodzony zapis nie zajmuje miejsca zdrowej kopii", async () => {
    const world = fakeWorld();
    const device = world.device();
    (await device.open()).start();
    await world.pass(2000);
    device.copies.add(world.text!, "replaced");
    for (let i = 0; i < 3; i++) device.copies.add("{zepsuty", "replaced");
    expect(device.copies.list()).toHaveLength(1);
  });

  test("uszkodzony zapis z urządzenia zostaje odłożony, gdy zastępuje go zdrowy z sieci", async () => {
    const world = fakeWorld();
    const device = world.device();
    const first = (await device.open()).start();
    first.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    first.sleep();
    device.data.set("medival_times.save", "{zepsuty");
    expect(queue((await device.open()).start().game)).toBe(2);
    expect([...device.data.values()]).toContain("{zepsuty");
  });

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
