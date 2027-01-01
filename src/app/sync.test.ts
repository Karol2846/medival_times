import { afterEach, describe, expect, test, vi } from "vitest";
import { testConfig } from "../game/testing";
import { DAY, HOUR, MINUTE } from "../game/units";
import { startBrowserGame } from "./browser";
import { connectRemote } from "./claude";
import { createController, SAVE_INTERVAL, TICK_INTERVAL } from "./controller";
import { createCopies, keepDailyCopies, restoreCopy } from "./copies";
import { TIME_PUSH_INTERVAL } from "./reconcile";
import { createSync, NETWORK_TIMEOUT, PUSH_DELAY, RETRY_DELAY, START_TIMEOUT, type Remote } from "./sync";
import { fakeDevice } from "./testing";
import type { TextSlot } from "./types";
import { PROBLEMS, saveStatus } from "../ui/texts";

const config = testConfig();
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

/** Wspólna sieć i zegar dla kilku urządzeń. */
function fakeWorld() {
  let now = 1_800_000_000_000;
  const timers: { at: number; run: () => void; net: { frozen: boolean } }[] = [];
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
        for (const timer of timers.splice(0)) timer.at <= now && !timer.net.frozen ? timer.run() : timers.push(timer);
        await flush();
      }
    },
    device() {
      const device = fakeDevice(now);
      devices.push(device);
      const slots = new Map<string, string>();
      const slot = (key: string): TextSlot => ({ read: () => slots.get(key) ?? null, write: (text) => void slots.set(key, text) });
      /** Kopie mogą się nie zmieścić, choć zwykły zapis jeszcze wchodzi. */
      const shelf = {
        ...slot("copies"),
        writeFails: false,
        write(text: string) {
          if (shelf.writeFails) throw new Error("QuotaExceededError");
          slots.set("copies", text);
        },
      };
      const copies = createCopies(shelf, () => now);
      /** `frozen`: urządzenie śpi, więc odliczanie kończy się dopiero po wybudzeniu. */
      const net = { online: true, writeFails: false, frozen: false };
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
        shelf,
        copies,
        async open(connect: (() => Promise<Remote>) | null = async () => remote) {
          const tab = device.openTab();
          const sync = createSync({
            local: tab.store,
            synced: slot("synced"),
            now: () => now,
            keepLost: (text) => copies.add(text, "replaced"),
            later: (ms, run) => void timers.push({ at: now + ms, run, net }),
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

  test.each(["odrzuca zapis", "blokuje cały magazyn"])("poza Claude panel zapisu mówi to samo co baner, gdy przeglądarka %s", async (how) => {
    const device = fakeWorld().device();
    const { game, sync, tab } = (await device.open(null)).start();
    device.raw.writeFails = true;
    device.raw.readFails = how === "blokuje cały magazyn";
    game.enqueue("keep", "keep", 1);
    expect(game.view.problem).toBe("unavailable");
    expect(sync.status()).toBe("unavailable");
    expect(saveStatus(sync.status(), game.view.problem)).toBe(PROBLEMS.unavailable);
    device.raw.writeFails = device.raw.readFails = false;
    game.enqueue("keep", "keep", 1);
    tab.tick();
    expect(game.view.problem).toBeNull();
    expect(sync.status()).toBe("local");
  });

  test.each(["aż wróci sieć", "aż urządzenie znów przyjmie zapis"])(
    "zablokowany magazyn bez sieci nie udaje, że zapis czeka na urządzeniu: %s",
    async (rescue) => {
      const world = fakeWorld();
      const device = world.device();
      const { game, sync } = (await device.open()).start();
      await world.pass(3000);
      device.raw.writeFails = true;
      game.enqueue("keep", "keep", 1);
      await world.pass(3000);
      expect(sync.status()).toBe("saved");
      device.net.online = false;
      game.enqueue("keep", "keep", 1);
      await world.pass(3000);
      expect(sync.status()).toBe("unavailable");
      if (rescue === "aż wróci sieć") device.net.online = true;
      else device.raw.writeFails = false;
      await world.pass(SAVE_INTERVAL + 3000);
      expect(sync.status()).toBe(rescue === "aż wróci sieć" ? "saved" : "offline");
    },
  );

  test("o niezapisanym postępie mówi też baner, aż wróci sieć, ale nie zamiast prośby o odświeżenie", async () => {
    const world = fakeWorld();
    const device = world.device();
    const { game } = (await device.open()).start();
    await world.pass(3000);
    device.raw.writeFails = true;
    game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    expect(game.view.problem).toBeNull();
    device.net.online = false;
    game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    expect(game.view.problem).toBe("unavailable");
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(game.view.problem).toBeNull();
    world.text = '{"format":2}';
    await world.pass(TIME_PUSH_INTERVAL + SAVE_INTERVAL);
    device.net.online = false;
    await world.pass(TIME_PUSH_INTERVAL + SAVE_INTERVAL);
    expect(game.view.problem).toBe("newerVersion");
  });

  test("zablokowany magazyn przy starcie bez połączenia nie udaje, że zapis czeka na urządzeniu", async () => {
    const world = fakeWorld();
    const device = world.device();
    const first = (await device.open()).start();
    await world.pass(3000);
    first.sleep();
    device.raw.writeFails = true;
    const { game, sync } = (await device.open(() => Promise.reject(new Error("unavailable")))).start();
    game.enqueue("keep", "keep", 1);
    expect(game.view.problem).toBe("unavailable");
    expect(sync.status()).toBe("unavailable");
  });
});

describe("powrót po nieobecności", () => {
  /** Laptop odchodzi od sieci jednym z dwóch sposobów i tak samo wraca. */
  async function leaving(way: string) {
    const world = fakeWorld();
    const device = world.device();
    const laptop = (await device.open()).start();
    await world.pass(3000);
    return {
      world,
      device,
      laptop,
      leave() {
        if (way === "ukryta karta") laptop.tab.setVisible(false);
        else {
          laptop.sleep();
          device.net.frozen = true;
        }
        device.net.online = false;
      },
      /** `online: false`: urządzenie wraca bez sieci. */
      comeBack({ online = true } = {}) {
        device.net.online = online;
        if (way === "ukryta karta") {
          laptop.sync.refresh(); // Tak samo robi `startBrowserGame`.
          laptop.tab.setVisible(true);
        } else {
          device.net.frozen = false;
          laptop.wake();
          laptop.tab.tick();
        }
      },
    };
  }
  const WAYS = ["ukryta karta", "uśpione urządzenie"];

  test.each(WAYS)("czas przy grze na innym urządzeniu to nie nieobecność: %s", async (way) => {
    const { world, laptop, leave, comeBack } = await leaving(way);
    leave();
    const phone = (await world.device().open()).start();
    await world.pass(HOUR);
    comeBack();
    await world.pass(START_TIMEOUT + 2000);
    expect(laptop.game.view.report).toBeNull();
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
  });

  test.each(WAYS.flatMap((way) => [[way, "z decyzją"], [way, "bez decyzji"]]))("nieobecność liczy się od ostatniej chwili przy grze na innym urządzeniu: %s, %s", async (way, decision) => {
    const { world, laptop, leave, comeBack } = await leaving(way);
    leave();
    const phone = (await world.device().open()).start();
    await world.pass(HOUR);
    if (decision === "z decyzją") phone.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    phone.sleep();
    await world.pass(2 * HOUR);
    comeBack();
    await flush();
    const { elapsed } = laptop.game.view.report!;
    expect(elapsed).toBeGreaterThanOrEqual(2 * HOUR);
    // Sam upływ czasu trafia do sieci co `TIME_PUSH_INTERVAL`.
    expect(elapsed).toBeLessThanOrEqual(2 * HOUR + (decision === "z decyzją" ? 3000 : TIME_PUSH_INTERVAL + SAVE_INTERVAL));
  });

  test.each(WAYS)("zamek widać od razu, a raport, gdy tylko sieć odpowie, że nic się nie zmieniło: %s", async (way) => {
    const { world, laptop, leave, comeBack } = await leaving(way);
    leave();
    const before = laptop.game.view.state;
    await world.pass(HOUR);
    comeBack();
    expect(laptop.game.view.state.time).toBe(before.time + HOUR);
    expect(laptop.game.view.report).toBeNull();
    await flush();
    expect(laptop.game.view.report!.elapsed).toBe(HOUR);
  });

  test.each(WAYS)("bez sieci raport czeka 5 sekund i nie ginie: %s", async (way) => {
    const { world, laptop, leave, comeBack } = await leaving(way);
    leave();
    const before = laptop.game.view.state;
    await world.pass(HOUR);
    comeBack({ online: false });
    await world.pass(START_TIMEOUT - 1000);
    expect(laptop.game.view.state.time).toBe(before.time + HOUR + START_TIMEOUT - 1000);
    expect(laptop.game.view.report).toBeNull();
    await world.pass(1000);
    expect(laptop.game.view.report!.elapsed).toBe(HOUR + START_TIMEOUT);
  });

  test.each(WAYS)("sieć, która wraca chwilę po wybudzeniu, zdąży przed raportem: %s", async (way) => {
    const { world, device, laptop, leave, comeBack } = await leaving(way);
    leave();
    (await world.device().open()).start();
    await world.pass(HOUR);
    comeBack({ online: false });
    await world.pass(2000);
    device.net.online = true;
    await world.pass(START_TIMEOUT);
    expect(laptop.game.view.report).toBeNull();
  });

  test.each(WAYS)("zamknięcie strony w trakcie czekania nie gubi raportu: %s", async (way) => {
    const { world, device, laptop, leave, comeBack } = await leaving(way);
    laptop.game.enqueue("keep", "keep", 2);
    leave();
    await world.pass(HOUR);
    comeBack({ online: false });
    await world.pass(2000);
    expect(laptop.game.view.report).toBeNull();
    laptop.tab.close();
    laptop.sleep();
    const again = (await device.open()).start();
    expect(again.game.view.report!.elapsed).toBe(HOUR + 2000);
  });

  test.each(WAYS)("akcja w trakcie czekania zostaje i nie wchodzi do raportu: %s", async (way) => {
    const { world, device, laptop, leave, comeBack } = await leaving(way);
    leave();
    await world.pass(HOUR);
    comeBack({ online: false });
    await world.pass(2000);
    expect(laptop.game.view.report).toBeNull();
    expect(laptop.game.enqueue("keep", "keep", 2).ok).toBe(true);
    await world.pass(START_TIMEOUT);
    const { report } = laptop.game.view;
    expect(report!.elapsed).toBe(HOUR + 2000);
    expect(report!.spent.wood).toBe(0);
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    const other = (await world.device().open()).start();
    expect(queue(other.game)).toBe(2);
    expect(other.game.view.report!.elapsed).toBeGreaterThanOrEqual(HOUR + 2000);
  });

  test("ukrycie karty w trakcie czekania przenosi raport na następny powrót", async () => {
    const { world, laptop, leave, comeBack } = await leaving("ukryta karta");
    leave();
    await world.pass(HOUR);
    comeBack({ online: false });
    await world.pass(2000);
    leave();
    await world.pass(MINUTE);
    expect(laptop.game.view.report).toBeNull();
    comeBack();
    await flush();
    expect(laptop.game.view.report!.elapsed).toBe(HOUR + MINUTE + 2000);
  });

  test.each(WAYS)("drugie odejście w trakcie czekania zaczyna czekanie od nowa: %s", async (way) => {
    const { world, laptop, leave, comeBack } = await leaving(way);
    leave();
    await world.pass(HOUR);
    comeBack({ online: false });
    leave();
    const phone = (await world.device().open()).start();
    phone.game.dismissReport();
    await world.pass(HOUR);
    comeBack();
    await world.pass(START_TIMEOUT + 2000);
    expect(laptop.game.view.report).toBeNull();
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
  });

  test("odliczanie sprzed ponownego uśpienia nie pokazuje raportu przed odpowiedzią sieci", async () => {
    const { world, device, laptop, leave, comeBack } = await leaving("uśpione urządzenie");
    leave();
    await world.pass(HOUR);
    comeBack({ online: false });
    leave();
    const phone = (await world.device().open()).start();
    phone.game.dismissReport();
    await world.pass(HOUR);
    device.net.frozen = false;
    await world.pass(1000); // Odliczanie kończy się, zanim gra zdąży tyknąć.
    expect(laptop.game.view.report).toBeNull();
    comeBack();
    await world.pass(START_TIMEOUT + 2000);
    expect(laptop.game.view.report).toBeNull();
  });

  test("zamknięcie wcześniejszego raportu w trakcie czekania nie gubi następnego", async () => {
    const { world, laptop, leave, comeBack } = await leaving("ukryta karta");
    leave();
    await world.pass(HOUR);
    comeBack();
    await flush();
    leave();
    await world.pass(2 * HOUR);
    comeBack({ online: false });
    expect(laptop.game.view.report!.elapsed).toBe(HOUR);
    laptop.game.dismissReport();
    expect(laptop.game.view.report).toBeNull();
    await world.pass(START_TIMEOUT);
    expect(laptop.game.view.report!.elapsed).toBe(2 * HOUR + START_TIMEOUT);
  });

  /** Laptop wraca z niezamkniętym raportem z pierwszej godziny i znów odchodzi, a telefon właśnie otworzył tę samą grę. */
  async function leavingWithReport(way: string) {
    const all = await leaving(way);
    all.leave();
    await all.world.pass(HOUR);
    all.comeBack();
    await all.world.pass(2000);
    expect(all.laptop.game.view.report).not.toBeNull();
    all.leave();
    const other = all.world.device();
    return { ...all, other, phone: (await other.open()).start() };
  }

  test.each(WAYS.flatMap((way) => [[way, "z decyzją"], [way, "bez decyzji"]]))("zamknięcie starego raportu w trakcie czekania nie robi nieobecności z gry na innym urządzeniu: %s, %s", async (way, decision) => {
    const { world, device, laptop, phone, comeBack } = await leavingWithReport(way);
    await world.pass(HOUR / 2);
    if (decision === "z decyzją") phone.game.enqueue("keep", "keep", 2);
    await world.pass(HOUR / 2);
    comeBack({ online: false });
    laptop.game.dismissReport();
    expect(laptop.game.view.report).toBeNull();
    await world.pass(2000);
    expect(laptop.game.view.report).toBeNull();
    device.net.online = true;
    await world.pass(START_TIMEOUT);
    expect(laptop.game.view.report).toBeNull();
    expect(phone.game.view.report).toBeNull();
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
  });

  test.each(WAYS)("raport zamknięty w trakcie czekania nie wraca po drugim odejściu: %s", async (way) => {
    const { world, laptop, phone, leave, comeBack } = await leavingWithReport(way);
    await world.pass(HOUR);
    comeBack({ online: false });
    laptop.game.dismissReport();
    leave();
    await world.pass(HOUR);
    comeBack();
    expect(laptop.game.view.report).toBeNull();
    await world.pass(START_TIMEOUT);
    expect(laptop.game.view.report).toBeNull();
    expect(phone.game.view.report).toBeNull();
  });

  test.each(WAYS)("akcja po zamknięciu raportu w trakcie czekania nie przywraca zamkniętego okresu: %s", async (way) => {
    const { world, laptop, phone, comeBack } = await leavingWithReport(way);
    phone.sleep();
    await world.pass(2 * HOUR);
    comeBack({ online: false });
    laptop.game.dismissReport();
    expect(laptop.game.enqueue("keep", "keep", 2).ok).toBe(true);
    const { elapsed } = laptop.game.view.report!;
    expect(elapsed).toBeGreaterThanOrEqual(2 * HOUR);
    expect(elapsed).toBeLessThan(2 * HOUR + MINUTE);
  });

  test.each(WAYS.flatMap((way) => [[way, "z akcją przed odpowiedzią sieci"], [way, "bez akcji"]]))("zamknięcie starego raportu w trakcie czekania nie gubi nowego z innego urządzenia: %s, %s", async (way, action) => {
    const { world, device, laptop, other, phone, comeBack } = await leavingWithReport(way);
    phone.sleep();
    await world.pass(HOUR);
    other.net.online = false;
    phone.wake();
    phone.tab.tick();
    if (action !== "bez akcji") phone.game.enqueue("keep", "keep", 2);
    await world.pass(START_TIMEOUT);
    other.net.online = true;
    await world.pass(HOUR);
    expect(phone.game.view.report!.elapsed).toBeGreaterThanOrEqual(2 * HOUR);
    comeBack({ online: false });
    laptop.game.dismissReport();
    await world.pass(2000);
    device.net.online = true;
    await world.pass(START_TIMEOUT);
    expect(laptop.game.view.report!.elapsed).toBeGreaterThanOrEqual(2 * HOUR);
    expect(phone.game.view.report).not.toBeNull();
  });

  test("ponowne uśpienie w trakcie czekania nie zatrzymuje gry na podglądzie", async () => {
    const { world, device, laptop, leave, comeBack } = await leaving("uśpione urządzenie");
    leave();
    await world.pass(HOUR);
    comeBack({ online: false });
    leave();
    await world.pass(HOUR);
    device.net.frozen = false;
    await world.pass(1000); // Odliczanie kończy się, zanim gra zdąży tyknąć.
    comeBack();
    await world.pass(START_TIMEOUT + 1000);
    expect(laptop.game.view.report!.elapsed).toBeGreaterThan(2 * HOUR);
  });

  test.each(WAYS)("zamknięcie strony w trakcie czekania nie robi nieobecności z gry na innym urządzeniu: %s", async (way) => {
    const { world, device, laptop, leave, comeBack } = await leaving(way);
    leave();
    (await world.device().open()).start();
    await world.pass(HOUR);
    comeBack({ online: false });
    await world.pass(2000);
    laptop.tab.close();
    laptop.sleep();
    device.net.online = true;
    const again = (await device.open()).start();
    await world.pass(2000);
    expect(again.game.view.report).toBeNull();
  });

  test("gra tylko lokalna pokazuje raport od razu", async () => {
    const world = fakeWorld();
    const { game, tab } = (await world.device().open(null)).start();
    tab.setVisible(false);
    await world.pass(HOUR);
    tab.setVisible(true);
    expect(game.view.report!.elapsed).toBe(HOUR);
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

  test("spóźniona odpowiedź sieci nie cofa akcji z drugiej karty", async () => {
    const world = fakeWorld();
    const device = world.device();
    let hold = false;
    let release = () => {};
    const slow: Remote = {
      ...device.remote,
      async read() {
        const text = await device.remote.read();
        if (hold) await new Promise<void>((resolve) => (release = resolve));
        return text;
      },
    };
    const first = (await device.open(async () => slow)).start();
    await world.pass(3000);
    const second = (await device.open()).start();
    await world.pass(3000);
    hold = true;
    first.sync.refresh();
    await flush();
    second.game.enqueue("keep", "keep", 3);
    await world.pass(3000);
    hold = false;
    release();
    await world.pass(3000);
    expect(queue(first.game)).toBe(3);
    expect(queue((await world.device().open()).start().game)).toBe(3);
    expect(device.copies.list()).toEqual([]);
  });

  test("laptop uśpiony w połowie zapisu nie nadpisuje po przebudzeniu gry z telefonu", async () => {
    const world = fakeWorld();
    const device = world.device();
    let hold = false;
    let release = () => {};
    const frozen: Remote = {
      ...device.remote,
      async write(text) {
        if (hold) await new Promise<void>((resolve) => (release = resolve));
        await device.remote.write(text);
      },
    };
    const laptop = (await device.open(async () => frozen)).start();
    await world.pass(3000);
    const phoneDevice = world.device();
    const phone = (await phoneDevice.open()).start();
    await world.pass(3000);
    hold = true;
    laptop.game.enqueue("keep", "keep", 1);
    await world.pass(2000);
    laptop.sleep();
    for (let i = 0; i < 4; i++) {
      phone.game.enqueue("keep", "keep", 1);
      await world.pass(HOUR);
    }
    hold = false;
    release();
    laptop.wake();
    await world.pass(MINUTE);
    laptop.sync.refresh();
    await world.pass(MINUTE);
    expect(phone.game.view.state.castles[0]!.buildings.find((b) => b.place === "keep")!.level + queue(phone.game)).toBe(5);
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
    expect(device.copies.list().length + phoneDevice.copies.list().length).toBeGreaterThan(0);
  });

  test("dwie różne decyzje w tej samej chwili nie rozdzielają gier, a przegrana trafia do kopii", async () => {
    const world = fakeWorld();
    const device = world.device();
    let hold = false;
    let release = () => {};
    const slow: Remote = {
      ...device.remote,
      async write(text) {
        if (hold) await new Promise<void>((resolve) => (release = resolve));
        await device.remote.write(text);
      },
    };
    const laptop = (await device.open(async () => slow)).start();
    await world.pass(3000);
    const phoneDevice = world.device();
    const phone = (await phoneDevice.open()).start();
    await world.pass(3000);
    hold = true;
    laptop.game.enqueue("keep", "keep", 1);
    await world.pass(2000);
    phone.game.enqueue(4, "farm", 1);
    await world.pass(3000);
    hold = false;
    release();
    await world.pass(5000);
    expect(laptop.sync.status()).toBe("saved");
    expect(phone.sync.status()).toBe("saved");
    expect(laptop.game.view.state).toEqual(phone.game.view.state);
    expect(device.copies.list().length + phoneDevice.copies.list().length).toBe(1);
  });

  test("spóźniony zapis z laptopa, który cofnął sieć, trafia do kopii na telefonie, gdy ten gra już dalej", async () => {
    const world = fakeWorld();
    const device = world.device();
    const phoneDevice = world.device();
    const laptop = (await device.open()).start();
    await world.pass(3000);
    const phone = (await phoneDevice.open()).start();
    await world.pass(3000);
    device.net.online = false;
    for (let i = 0; i < 2; i++) laptop.game.enqueue("keep", "keep", 1);
    for (let i = 0; i < 3; i++) phone.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    phoneDevice.net.online = false;
    phone.game.enqueue("keep", "keep", 1);
    // Laptop sprawdził sieć przed zapisem z telefonu, a wysłał swój dopiero po nim.
    const late = device.data.get("medival_times.save")!;
    world.text = late;
    phoneDevice.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(JSON.parse(world.text!).decisions).toBe(4);
    expect(phoneDevice.copies.list().map((copy) => copy.text)).toEqual([late]);
  });

  test.each([
    ["tyle samo", 1],
    ["więcej", 2],
  ])("decyzja z telefonu trafia do kopii, gdy spóźniony laptop cofnął sieć, a na telefonie doszło tylko zamknięcie raportu: decyzji na laptopie %s", async (_name, count) => {
    const world = fakeWorld();
    const device = world.device();
    const phoneDevice = world.device();
    const laptop = (await device.open()).start();
    await world.pass(3000);
    const phone = (await phoneDevice.open()).start();
    await world.pass(3000);
    device.net.online = false;
    phone.tab.setVisible(false);
    await world.pass(HOUR);
    phone.tab.setVisible(true);
    await world.pass(3000);
    expect(phone.game.view.report).not.toBeNull();
    phone.game.enqueue(4, "farm", 1);
    await world.pass(3000);
    for (let i = 0; i < count; i++) laptop.game.enqueue("keep", "keep", 1);
    phoneDevice.net.online = false;
    phone.game.dismissReport();
    const ours = phoneDevice.data.get("medival_times.save")!;
    // Laptop sprawdził sieć przed zapisem z telefonu, a wysłał swój dopiero po nim.
    const late = device.data.get("medival_times.save")!;
    expect(JSON.parse(late).revision).toBeLessThanOrEqual(JSON.parse(world.text!).revision);
    world.text = late;
    phoneDevice.net.online = true;
    phone.sync.refresh();
    await world.pass(3000);
    expect(JSON.parse(world.text!)).toMatchObject({ decisions: count, decidedAt: JSON.parse(late).decidedAt });
    expect(phoneDevice.copies.list().map((copy) => copy.text)).toEqual([ours]);
  });

  test("akcja z czasu wysyłania nie jest zapisana, dopóki sama nie dojdzie", async () => {
    const world = fakeWorld();
    const device = world.device();
    let hold = false;
    let release = () => {};
    const slow: Remote = {
      ...device.remote,
      async write(text) {
        if (hold) await new Promise<void>((resolve) => (release = resolve));
        await device.remote.write(text);
      },
    };
    const { game, sync } = (await device.open(async () => slow)).start();
    await world.pass(3000);
    hold = true;
    game.enqueue("keep", "keep", 1);
    await world.pass(2000);
    game.enqueue("keep", "keep", 1);
    hold = false;
    release();
    await flush();
    expect(sync.status()).toBe("saving");
    await world.pass(3000);
    expect(sync.status()).toBe("saved");
    expect(world.text).toBe(device.data.get("medival_times.save"));
  });

  test("zapis, który doszedł mimo błędu, nie wraca jako gra z innego urządzenia", async () => {
    const world = fakeWorld();
    const device = world.device();
    let unlucky = false;
    const flaky: Remote = {
      ...device.remote,
      async write(text) {
        await device.remote.write(text);
        if (unlucky) throw new Error("unavailable");
      },
    };
    const { game, sync } = (await device.open(async () => flaky)).start();
    await world.pass(3000);
    for (let i = 0; i < 3; i++) {
      unlucky = true;
      game.enqueue("keep", "keep", 1);
      await world.pass(2000);
      unlucky = false;
      game.enqueue("keep", "keep", 1);
      await world.pass(RETRY_DELAY + 3000);
      expect(sync.status()).toBe("saved");
    }
    expect(device.copies.list()).toEqual([]);
    expect(queue((await world.device().open()).start().game)).toBe(6);
  });

  test.each(["read", "write"] as const)("zapytanie bez odpowiedzi nie wstrzymuje zapisu online: %s", async (method) => {
    const world = fakeWorld();
    const device = world.device();
    let stuck = false;
    const never = new Promise<never>(() => {});
    const remote: Remote = {
      ...device.remote,
      read: () => (stuck && method === "read" ? never : device.remote.read()),
      write: (text) => (stuck && method === "write" ? never : device.remote.write(text)),
    };
    const { game, sync } = (await device.open(async () => remote)).start();
    await world.pass(3000);
    stuck = true;
    game.enqueue("keep", "keep", 2);
    await world.pass(NETWORK_TIMEOUT + 3000);
    expect(sync.status()).toBe("offline");
    stuck = false;
    await world.pass(RETRY_DELAY + 3000);
    expect(sync.status()).toBe("saved");
    expect(queue((await world.device().open()).start().game)).toBe(2);
  });

  test.each(["w sieci", "na urządzeniu", "na urządzeniu, poza Claude"])(
    "gdy zapis pochodzi z nowszej wersji gry, status nie udaje, że gra się zapisuje: %s",
    async (where) => {
      const world = fakeWorld();
      const device = world.device();
      const { game, sync } = (await device.open(where === "na urządzeniu, poza Claude" ? null : undefined)).start();
      await world.pass(3000);
      const newer = '{"format":2}';
      if (where === "w sieci") world.text = newer;
      else device.data.set("medival_times.save", newer);
      game.enqueue("keep", "keep", 1);
      await world.pass(3000);
      expect(device.data.get("medival_times.save")).toBe(newer);
      expect(saveStatus(sync.status(), game.view.problem)).toBe("Zapis wstrzymany. Odśwież stronę");
    },
  );

  test("komunikat o nowej grze znika, gdy z sieci wraca prawdziwa", async () => {
    const world = fakeWorld();
    const device = world.device();
    const first = (await device.open()).start();
    first.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    first.sleep();
    device.data.set("medival_times.save", "{zepsuty");
    device.net.online = false;
    const { game } = (await device.open()).start();
    expect(game.view.problem).toBe("corrupted");
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(queue(game)).toBe(2);
    expect(game.view.problem).toBeNull();
    // Gra zastępcza nie miała żadnej decyzji, więc nie zajmuje miejsca wśród kopii.
    expect(device.copies.list()).toEqual([]);
  });

  test("gra zaczęta od nowa po awarii zapisu online nie kasuje zdrowej gry bez kopii", async () => {
    const world = fakeWorld();
    const device = world.device();
    const laptop = (await device.open()).start();
    laptop.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    const healthy = laptop.game.view.state.castles;
    laptop.sleep();
    device.net.online = false;
    world.text = "{zepsuty";
    const phone = (await world.device().open()).start();
    phone.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    device.net.online = true;
    const again = (await device.open()).start();
    await world.pass(3000);
    expect(again.game.view.state).toEqual(phone.game.view.state);
    expect(device.copies.list().map((copy) => copy.reason)).toEqual(["replaced"]);
    expect(again.game.restore(device.copies.list()[0]!.text)).toBe(true);
    expect(again.game.view.state.castles).toMatchObject([{ queue: healthy[0]!.queue }]);
  });

  test("niepotwierdzony zapis z przeglądarki nie udaje odpowiedzi z sieci", async () => {
    const doc = {
      get: async () => ({ exists: true, data: () => ({ text: "x" }), metadata: { fromCache: false, hasPendingWrites: true } }),
      set: async () => {},
      onSnapshot: () => () => {},
    };
    const capabilities = { db: { doc: () => doc }, user: { id: async () => "gracz" } };
    const remote = await connectRemote({ use: async (name: string) => capabilities[name as "db"] } as never);
    await expect(remote.read()).rejects.toThrow("unconfirmed");
  });

  test("brak zapisu online na stronie w Claude to błąd połączenia, a nie gra lokalna", async () => {
    await expect(connectRemote({ use: async () => null })).rejects.toThrow();
  });
});

describe("przeglądarka odrzuca zapis, a strona startuje bez sieci", () => {
  /** Na laptopie leży gra z 1 decyzją. Bez połączenia gracz dokłada 3, a w sieci jest gra z telefonu. */
  async function playedUnsaved({ onPhone }: { onPhone: number }) {
    const world = fakeWorld();
    const device = world.device();
    const connect = async () => {
      if (!device.net.online) throw new Error("unavailable");
      return device.remote;
    };
    const first = (await device.open(connect)).start();
    first.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    first.sleep();
    device.net.online = false;
    const phone = (await world.device().open()).start();
    for (let i = 1; i < onPhone; i++) phone.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    device.raw.writeFails = true;
    const laptop = (await device.open(connect)).start();
    for (let i = 0; i < 3; i++) laptop.game.enqueue("keep", "keep", 1);
    expect(laptop.game.view.problem).toBe("unavailable");
    expect(laptop.sync.status()).toBe("unavailable");
    return { world, device, phone, ...laptop };
  }
  const decisions = (text: string | null) => JSON.parse(text!).decisions;
  const kept = (device: { copies: ReturnType<typeof createCopies> }) => device.copies.list().map((copy) => decisions(copy.text));

  test("po powrocie sieci wygrywa gra z większą liczbą decyzji, a po odblokowaniu trafia na urządzenie", async () => {
    const { world, device, phone, game, sync } = await playedUnsaved({ onPhone: 2 });
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(decisions(world.text)).toBe(4);
    expect(queue(game)).toBe(4);
    expect(queue(phone.game)).toBe(4);
    expect(kept(device)).toEqual([2]);
    await world.pass(SAVE_INTERVAL);
    expect(game.view.problem).toBeNull();
    expect(sync.status()).toBe("saved");
    device.raw.writeFails = false;
    await world.pass(SAVE_INTERVAL + 3000);
    expect(device.raw.save().decisions).toBe(4);
    expect(kept(device)).toEqual([2]);
  });

  test("gdy w sieci nic się nie zmieniło, decyzje tam trafiają, a ostrzeżenie znika przy najbliższym zapisie", async () => {
    const { world, device, game } = await playedUnsaved({ onPhone: 1 });
    await world.pass(SAVE_INTERVAL);
    expect(game.view.problem).toBe("unavailable");
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(decisions(world.text)).toBe(4);
    await world.pass(SAVE_INTERVAL);
    expect(game.view.problem).toBeNull();
    expect(kept(device)).toEqual([]);
  });

  test("ustępuje większej liczbie decyzji dopiero, gdy trafi do kopii", async () => {
    const { world, device, game } = await playedUnsaved({ onPhone: 6 });
    device.shelf.writeFails = true;
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(queue(game)).toBe(4);
    expect(decisions(world.text)).toBe(6);
    expect(game.view.problem).toBe("unavailable");
    device.shelf.writeFails = false;
    await world.pass(RETRY_DELAY + 3000);
    expect(queue(game)).toBe(6);
    expect(kept(device)).toEqual([4]);
  });

  test("nowsza gra z drugiej karty, zapisana już na urządzeniu, nie przegrywa z niezapisaną", async () => {
    const { world, device, game } = await playedUnsaved({ onPhone: 1 });
    device.raw.writeFails = false;
    const other = (await device.open(() => Promise.reject(new Error("unavailable")))).start();
    for (let i = 0; i < 2; i++) other.game.enqueue("keep", "keep", 1);
    expect(queue(game)).toBe(3);
    device.raw.writeFails = true;
    device.net.online = true;
    await world.pass(RETRY_DELAY + 3000);
    expect(decisions(world.text)).toBe(3);
    expect(queue(game)).toBe(3);
  });
});

describe("gra z innego urządzenia ma zastąpić lokalną, a kopia się nie mieści", () => {
  /** Laptop bez sieci podjął 2 decyzje, a telefon w tej samej grze 4. Laptop wraca do sieci. */
  async function conflict({ blocked = false } = {}) {
    const world = fakeWorld();
    const device = world.device();
    let reads = 0;
    const counted: Remote = { ...device.remote, read: () => ((reads += 1), device.remote.read()) };
    const laptop = (await device.open(async () => counted)).start();
    await world.pass(3000);
    const phone = (await world.device().open()).start();
    await world.pass(3000);
    device.net.online = false;
    for (let i = 0; i < 2; i++) laptop.game.enqueue("keep", "keep", 1);
    for (let i = 0; i < 4; i++) phone.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    phone.sleep();
    device.shelf.writeFails = true;
    device.raw.writeFails = blocked;
    if (blocked) laptop.game.enqueue("keep", "keep", 1);
    device.net.online = true;
    laptop.sync.refresh();
    await flush();
    return { world, device, phone, ...laptop, inNetwork: world.text, reads: () => reads };
  }
  const decisions = (text: string | null) => JSON.parse(text!).decisions;

  test("lokalna gra zostaje, nic nie idzie do sieci, a po zwolnieniu miejsca powstaje jedna kopia", async () => {
    const { world, device, phone, game, sync, inNetwork, reads } = await conflict();
    expect(device.raw.save().decisions).toBe(2);
    expect(queue(game)).toBe(2);
    const before = reads();
    await world.pass(RETRY_DELAY * 4);
    expect(reads() - before).toBeGreaterThanOrEqual(3);
    expect(reads() - before).toBeLessThanOrEqual(8);
    game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    expect(device.raw.save().decisions).toBe(3);
    expect(world.text).toBe(inNetwork);
    expect(device.copies.list()).toEqual([]);

    device.shelf.writeFails = false;
    await world.pass(RETRY_DELAY + 3000);
    expect(device.copies.list().map((copy) => [copy.reason, decisions(copy.text)])).toEqual([["replaced", 3]]);
    expect(game.view.state.castles).toEqual(phone.game.view.state.castles);
    expect(sync.status()).toBe("saved");
    expect(game.view.problem).toBeNull();
    await world.pass(RETRY_DELAY * 2);
    expect(device.copies.list()).toHaveLength(1);
  });

  test("baner i panel zapisu mówią to samo, także gdy sieć znów zniknie", async () => {
    const { world, device, game, sync } = await conflict();
    const text =
      "Na innym urządzeniu jest inna gra, a tej nie da się odłożyć do kopii. Pobierz kopię zapisu do pliku i zwolnij miejsce w przeglądarce.";
    for (const online of [true, false]) {
      device.net.online = online;
      await world.pass(RETRY_DELAY + 3000);
      expect(game.view.problem && PROBLEMS[game.view.problem]).toBe(text);
      expect(saveStatus(sync.status(), game.view.problem)).toBe(text);
    }
  });

  test("czekający na odpowiedź sieci dostają ją od razu", async () => {
    const { sync } = await conflict();
    const done = vi.fn();
    sync.store.refresh!(done);
    await flush();
    expect(done).toHaveBeenCalledOnce();
  });

  test("gdy urządzenie odrzuca też zwykły zapis, ważniejsze jest ostrzeżenie o niezapisanym postępie", async () => {
    const { world, device, game, sync, inNetwork } = await conflict({ blocked: true });
    await world.pass(3000);
    expect(queue(game)).toBe(3);
    expect(world.text).toBe(inNetwork);
    expect(game.view.problem).toBe("unavailable");
    expect(sync.status()).toBe("unavailable");
    device.raw.writeFails = false;
    await world.pass(SAVE_INTERVAL + 3000);
    expect(game.view.problem).toBe("notKept");
    expect(sync.status()).toBe("notKept");
  });

  test("dalsza gra na tym urządzeniu nie nadpisuje sieci, dopóki kopii nie da się odłożyć", async () => {
    const { world, device, game, inNetwork } = await conflict();
    for (let i = 0; i < 4; i++) game.enqueue("keep", "keep", 1);
    await world.pass(RETRY_DELAY + 3000);
    expect(device.raw.save().decisions).toBe(6);
    expect(world.text).toBe(inNetwork);
    device.shelf.writeFails = false;
    await world.pass(RETRY_DELAY + 3000);
    expect(decisions(world.text)).toBe(6);
    expect(device.copies.list().map((copy) => decisions(copy.text))).toEqual([4]);
  });

  test("uszkodzony zapis nie zatrzymuje zdrowej gry, choć nic się nie mieści", async () => {
    const world = fakeWorld();
    const device = world.device();
    const first = (await device.open()).start();
    first.game.enqueue("keep", "keep", 2);
    await world.pass(3000);
    first.sleep();
    device.data.set("medival_times.save", "{zepsuty");
    device.shelf.writeFails = device.raw.writeFails = true;
    const { game, sync } = (await device.open()).start();
    await world.pass(3000);
    expect(queue(game)).toBe(2);
    expect(sync.status()).toBe("saved");
    expect(game.view.problem).toBeNull();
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

  test("zamknięcie starego raportu nie zamyka niewidzianego raportu z kopii przywróconej na innym urządzeniu", async () => {
    const world = fakeWorld();
    const device = world.device();
    const laptop = (await device.open()).start();
    laptop.game.enqueue("keep", "keep", 1);
    await world.pass(3000);
    const copy = world.text!;
    await world.pass(2 * HOUR);
    laptop.tab.setVisible(false);
    await world.pass(HOUR);
    laptop.tab.setVisible(true);
    await world.pass(2000);
    expect(laptop.game.view.report!.elapsed).toBeLessThan(HOUR + MINUTE);
    laptop.tab.setVisible(false);
    device.net.online = false;
    const phone = (await world.device().open()).start();
    await world.pass(HOUR);
    expect(phone.game.restore(copy)).toBe(true);
    expect(phone.game.view.report!.elapsed).toBeGreaterThanOrEqual(4 * HOUR);
    await world.pass(3000);
    laptop.tab.setVisible(true);
    laptop.game.dismissReport();
    expect(laptop.game.view.report).toBeNull();
    device.net.online = true;
    await world.pass(START_TIMEOUT);
    expect(laptop.game.view.report?.elapsed).toBeGreaterThanOrEqual(4 * HOUR);
    expect(phone.game.view.report?.elapsed).toBeGreaterThanOrEqual(4 * HOUR);
  });

  test("zamknięcie starego raportu, które czeka na sieć, nie zamyka raportu z przywróconej tu kopii", async () => {
    const world = fakeWorld();
    const device = world.device();
    const { game, tab } = (await device.open()).start();
    await world.pass(3000);
    tab.setVisible(false);
    await world.pass(HOUR);
    tab.setVisible(true);
    await world.pass(2000);
    const copy = world.text!;
    expect(JSON.parse(copy).report.elapsed).toBeGreaterThanOrEqual(HOUR);
    tab.setVisible(false);
    device.net.online = false;
    await world.pass(HOUR);
    tab.setVisible(true);
    game.dismissReport();
    expect(game.restore(copy)).toBe(true);
    expect(game.view.report!.elapsed).toBeGreaterThanOrEqual(2 * HOUR);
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

  test("kopie dzienne nowej gry nie wypychają zdrowych kopii poprzedniej", () => {
    const { copies, playDays, kept } = dailyCopies();
    playDays("pierwsza", 4);
    playDays("druga", 10);
    expect(kept()).toEqual(["druga", "druga", "druga", "pierwsza", "pierwsza", "pierwsza"]);
    copies.add(copies.list()[0]!.text, "replaced");
    expect(copies.list()).toHaveLength(7);
    playDays("trzecia", 3);
    expect(kept()).toEqual(["trzecia", "trzecia", "trzecia", "druga", "druga", "druga"]);
  });

  test("gra pod nowym numerem nie wypycha od razu kopii sprzed dwóch gier", () => {
    const { playDays, kept } = dailyCopies();
    playDays("pierwsza", 2);
    playDays("druga", 1);
    playDays("druga pod nowym numerem", 1);
    expect(kept()).toEqual(["druga pod nowym numerem", "druga", "pierwsza"]);
  });

  test.each(["kopii", "gry i kopii"])("przywracanie nic nie zmienia, gdy obecnej gry nie da się odłożyć: brak miejsca dla %s", (blocked) => {
    const { device, tab, game, slot, restore } = restoring();
    const copy = device.data.get("medival_times.save")!;
    game.enqueue("keep", "keep", 2);
    const before = { state: game.view.state, save: device.data.get("medival_times.save") };
    slot.writeFails = true;
    device.writeFails = blocked === "gry i kopii";
    expect(restore(copy)).toBe("notKept");
    expect(game.view.state).toEqual(before.state);
    expect(tab.store.read()).toBe(before.save);
  });

  test("przywracanie nic nie zmienia, gdy obecnej gry nie da się nawet odczytać", () => {
    const { device, game, restore } = restoring();
    const copy = device.data.get("medival_times.save")!;
    game.enqueue("keep", "keep", 2);
    device.readFails = true;
    expect(restore(copy)).toBe("notKept");
    expect(queue(game)).toBe(2);
  });

  test("zły plik nie zostawia kopii ani nie obwinia miejsca na urządzeniu", () => {
    const { copies, slot, restore } = restoring();
    expect(restore("{zepsuty")).toBe("failed");
    expect(copies.list()).toEqual([]);
    slot.writeFails = true;
    expect(restore("{zepsuty")).toBe("failed");
  });

  test.each([null, "{zepsuty"])("gdy gra nie ma żadnej decyzji, przywracanie działa mimo braku miejsca na kopie: %s", (current) => {
    const copy = playedElsewhere(1);
    const { device, game, slot, restore } = restoring();
    if (current === null) device.data.delete("medival_times.save");
    else device.data.set("medival_times.save", current);
    slot.writeFails = true;
    expect(restore(copy)).toBe("restored");
    expect(queue(game)).toBe(1);
  });

  test.each([null, "{zepsuty"])("decyzje z otwartej gry nie giną, gdy w magazynie nie ma zdrowego zapisu: %s", (current) => {
    const copy = playedElsewhere(1);
    const { device, game, slot, restore } = restoring();
    game.enqueue("keep", "keep", 2);
    if (current === null) device.data.delete("medival_times.save");
    else device.data.set("medival_times.save", current);
    slot.writeFails = true;
    expect(restore(copy)).toBe("notKept");
    expect(queue(game)).toBe(2);
  });

  test("przywracanie nic nie zmienia, gdy przeglądarka od startu niczego nie zapisuje, a gracz już grał", () => {
    const copy = playedElsewhere(1);
    const { game, copies, restore } = restoring({ writeFails: true });
    game.enqueue("keep", "keep", 2);
    const before = game.view.state;
    expect(restore(copy)).toBe("notKept");
    expect(game.view.state).toEqual(before);
    expect(copies.list()).toEqual([]);
  });

  test("kopia sprzed przywrócenia ma też decyzje, których przeglądarka nie zapisała", () => {
    const copy = playedElsewhere(1);
    const { device, game, copies, restore } = restoring();
    device.writeFails = true;
    game.enqueue("keep", "keep", 2);
    expect(restore(copy)).toBe("restored");
    expect(queue(game)).toBe(1);
    expect(restore(copies.list()[0]!.text)).toBe("restored");
    expect(queue(game)).toBe(2);
  });

  test("do kopii trafia nowsza gra z drugiej karty, a nie ta, która jej ustępuje", () => {
    const copy = playedElsewhere(1);
    const { device, tab, game, copies, restore } = restoring();
    tab.setVisible(false);
    device.writeFails = true;
    game.enqueue("keep", "keep", 2);
    device.writeFails = false;
    const other = device.openTab();
    createController({ config, store: other.store, host: other.host }).enqueue("keep", "keep", 3);
    expect(restore(copy)).toBe("restored");
    expect(copies.list()).toHaveLength(1);
    expect(restore(copies.list()[0]!.text)).toBe("restored");
    expect(queue(game)).toBe(3);
  });

  test("zapisu z nowszej wersji gry przywracanie nie nadpisuje ani nie odkłada", () => {
    const copy = playedElsewhere(1);
    const { device, game, copies, restore } = restoring();
    game.enqueue("keep", "keep", 2);
    device.data.set("medival_times.save", '{"format":2}');
    expect(restore(copy)).toBe("failed");
    expect(device.data.get("medival_times.save")).toBe('{"format":2}');
    expect(copies.list()).toEqual([]);
  });

  test("da się przywrócić kopię, która przez odłożenie obecnej gry wypada z listy", () => {
    const { device, game, copies, restore } = restoring();
    for (let i = 0; i < 3; i++) {
      copies.add(device.data.get("medival_times.save")!, "beforeRestore");
      game.enqueue("keep", "keep", 1);
    }
    const oldest = copies.list()[2]!.text;
    expect(restore(oldest)).toBe("restored");
    expect(queue(game)).toBe(0);
    expect(copies.list()).toHaveLength(3);
    expect(copies.list().map((copy) => copy.text)).not.toContain(oldest);
    expect(restore(copies.list()[0]!.text)).toBe("restored");
    expect(queue(game)).toBe(3);
  });
});

describe("pobieranie do pliku", () => {
  afterEach(() => void vi.unstubAllGlobals());

  test.each(["od startu", "w trakcie gry"])("plik zawiera bieżącą grę, gdy przeglądarka odrzuca zapisy %s", async (since) => {
    const browser = fakeBrowser();
    browser.writeFails = since === "od startu";
    const { controller, saves } = await startBrowserGame(() => {});
    browser.writeFails = true;
    controller.enqueue("keep", "keep", 1);
    const file = saves.current();
    expect(file).not.toBeNull();
    expect(JSON.parse(file!)).toMatchObject({ decisions: 1, session: { state: controller.view.state } });
    // Samo pobranie nie jest zmianą gry.
    expect(saves.current()).toBe(file);
    browser.writeFails = false;
    controller.enqueue("keep", "keep", 1);
    expect(JSON.parse(browser.data.get("medival_times.save")!)).toMatchObject({
      decisions: 2,
      revision: JSON.parse(file!).revision,
    });
    expect(saves.restore(file!)).toBe("restored");
    expect(queue(controller)).toBe(1);
  });
});

/** Tyle z przeglądarki, ile trzeba do uruchomienia gry poza stroną w Claude. */
function fakeBrowser() {
  const browser = { data: new Map<string, string>(), writeFails: false };
  const localStorage = {
    getItem: (key: string) => browser.data.get(key) ?? null,
    setItem(key: string, text: string) {
      if (browser.writeFails) throw new Error("QuotaExceededError");
      browser.data.set(key, text);
    },
  };
  const nothing = () => {};
  vi.stubGlobal("window", { localStorage, setInterval: nothing, setTimeout: nothing, clearTimeout: nothing, addEventListener: nothing });
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: nothing });
  return browser;
}

/** Zapis z innego urządzenia, np. wczytany z pliku. */
function playedElsewhere(levels: number): string {
  const { device, game } = restoring();
  game.enqueue("keep", "keep", levels);
  return device.data.get("medival_times.save")!;
}

/** Gra na jednym urządzeniu, której kopie mogą się nie zmieścić. `writeFails`: od startu nic się nie zapisuje. */
function restoring({ writeFails = false } = {}) {
  const device = fakeDevice();
  device.writeFails = writeFails;
  const tab = device.openTab();
  const game = createController({ config, store: tab.store, host: tab.host });
  const slot = { text: null as string | null, writeFails };
  const copies = createCopies(
    {
      read: () => slot.text,
      write(text) {
        if (slot.writeFails) throw new Error("QuotaExceededError");
        slot.text = text;
      },
    },
    () => device.now,
  );
  return { device, tab, game, slot, copies, restore: (text: string) => restoreCopy(text, game, copies, tab.store) };
}

/** Kopie dzienne kilku gier na jednym urządzeniu. Grę rozpoznaje `startedAt`. */
function dailyCopies() {
  const device = fakeDevice();
  const tab = device.openTab();
  createController({ config, store: tab.store, host: tab.host });
  const games: string[] = [];
  let slot: string | null = null;
  const copies = createCopies({ read: () => slot, write: (text) => void (slot = text) }, () => device.now);
  return {
    copies,
    playDays(game: string, days: number) {
      if (!games.includes(game)) games.push(game);
      for (let day = 0; day < days; day++) {
        device.now += DAY;
        copies.addDaily(JSON.stringify({ ...device.save(), startedAt: games.indexOf(game) }));
      }
    },
    kept: () => copies.list().filter((copy) => copy.reason === "daily").map((copy) => games[JSON.parse(copy.text).startedAt]),
  };
}
