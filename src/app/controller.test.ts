import { describe, expect, test } from "vitest";
import { linear, queued, testConfig } from "../game/testing";
import { advance, createGame } from "../game/engine";
import { createReport, type Report } from "../game/report";
import { RESOURCES, type GameState } from "../game/types";
import { DAY, HOUR, MINUTE } from "../game/units";
import { createController, SAVE_INTERVAL, TICK_INTERVAL } from "./controller";
import { mergeReports } from "./mergeReports";
import { fakeDevice } from "./testing";
import type { GameController } from "./types";

const SAVE_KEY = "medival_times.save";
const config = testConfig();
const ABSENCE = config.reportAfter;
type Device = ReturnType<typeof fakeDevice>;

function open(device: Device, options?: { deliverEvents?: boolean }) {
  const tab = device.openTab(options);
  return { ...tab, game: createController({ config, store: tab.store, host: tab.host }) };
}
type Tab = ReturnType<typeof open>;

function play(device: Device, ms: number, ...tabs: Tab[]) {
  for (const end = device.now + ms; device.now < end; ) {
    device.now += TICK_INTERVAL;
    for (const tab of tabs) tab.tick();
  }
}

const queueIds = (game: GameController) => game.view.state.castles[0]!.queue.map((q) => q.id);
const backups = (device: Device) => [...device.data].filter(([key]) => key.startsWith(`${SAVE_KEY}.corrupted`));

function expectBalance(before: GameState, report: Report, after: GameState) {
  for (const r of RESOURCES) {
    expect(after.resources[r] - before.resources[r]).toBe(report.gained[r] - report.spent[r]);
  }
}

describe("zapis", () => {
  test("odświeżenie strony przywraca grę i dolicza przerwę", () => {
    const device = fakeDevice();
    const first = open(device);
    first.game.enqueue("keep", "keep", 3);
    play(device, 10_000, first);
    first.close();
    device.now += MINUTE;
    const { game } = open(device);
    expect(game.view.state).toEqual(advance(first.game.view.state, 70_000, config).state);
    expect(game.view).toMatchObject({ report: null, problem: null });
  });

  test("akcja zapisuje się od razu, a sam czas najpóźniej po pół minuty", () => {
    const device = fakeDevice();
    const tab = open(device);
    tab.game.enqueue("keep", "keep", 1);
    expect(device.save().session.state).toEqual(tab.game.view.state);
    play(device, SAVE_INTERVAL, tab);
    expect(device.save().session.state.time).toBe(SAVE_INTERVAL);
  });

  test("uszkodzony zapis: kopia obok, nowa gra, która dalej się zapisuje", () => {
    const device = fakeDevice();
    device.data.set(SAVE_KEY, "{zepsuty");
    const { game } = open(device);
    expect(game.view.problem).toBe("corrupted");
    expect(game.view.state).toEqual(createGame(config));
    expect(backups(device).map(([, text]) => text)).toEqual(["{zepsuty"]);
    game.enqueue("keep", "keep", 1);
    expect(open(device).game.view).toMatchObject({ problem: null, state: game.view.state });
    expect(backups(device)).toHaveLength(1);
  });

  test("zapomniana karta ze starą grą nie nadpisuje nowej", () => {
    const device = fakeDevice();
    const old = open(device, { deliverEvents: false });
    for (let i = 0; i < 5; i++) old.game.enqueue("keep", "keep", 1);
    old.setVisible(false);
    device.data.set(SAVE_KEY, "{zepsuty");
    device.now += HOUR;
    const fresh = open(device);
    fresh.game.enqueue("walls", "walls", 1);
    const saved = fresh.game.view.state;
    old.close();
    expect(device.save().session.state).toEqual(saved);
    expect(open(device).game.view.state).toEqual(saved);
  });

  test("uszkodzony zapis odkłada się raz, nawet gdy główny zapis długo zawodzi", () => {
    const device = fakeDevice();
    device.data.set(SAVE_KEY, "{zepsuty");
    const tab = device.openTab();
    const store = { ...tab.store, write: () => { throw new Error("QuotaExceededError"); } };
    createController({ config, store, host: tab.host });
    for (let i = 0; i < 5; i++) {
      device.now += SAVE_INTERVAL;
      tab.tick();
    }
    expect(backups(device)).toHaveLength(1);
  });

  test("cofnięty zegar: gra stoi i mówi dlaczego", () => {
    const device = fakeDevice();
    const tab = open(device);
    device.now -= HOUR;
    play(device, 5000, tab);
    expect(tab.game.view.problem).toBe("clockBehind");
    play(device, HOUR, tab);
    expect(tab.game.view.problem).toBeNull();
  });

  test("gdy kopii nie da się odłożyć, uszkodzony zapis zostaje nietknięty", () => {
    const device = fakeDevice();
    device.data.set(SAVE_KEY, "{zepsuty");
    device.writeFails = true;
    const { game } = open(device);
    expect(game.view.problem).toBe("unavailable");
    expect(device.data.get(SAVE_KEY)).toBe("{zepsuty");
  });

  test("zapis z nowszej wersji nigdy nie jest nadpisywany", () => {
    const device = fakeDevice();
    const newer = '{"format":2}';
    device.data.set(SAVE_KEY, newer);
    const tab = open(device);
    expect(tab.game.enqueue("keep", "keep", 1).ok).toBe(true);
    play(device, 2 * SAVE_INTERVAL, tab);
    tab.close();
    expect(tab.game.view.problem).toBe("newerVersion");
    expect(Object.fromEntries(device.data)).toEqual({ [SAVE_KEY]: newer });
  });

  test("druga karta z nowszą wersją gry blokuje zapisy w starej", () => {
    const device = fakeDevice();
    const { game } = open(device);
    device.data.set(SAVE_KEY, '{"format":2}');
    game.enqueue("keep", "keep", 1);
    expect(game.view.problem).toBe("newerVersion");
    expect(device.data.get(SAVE_KEY)).toBe('{"format":2}');
  });

  test("kopii nie da się przywrócić w miejsce zapisu z nowszej wersji gry", () => {
    const device = fakeDevice();
    const { game } = open(device);
    const copy = device.data.get(SAVE_KEY)!;
    game.enqueue("keep", "keep", 1);
    const before = game.view.state;
    device.data.set(SAVE_KEY, '{"format":2}');
    expect(game.restore(copy)).toBe(false);
    expect(game.view).toMatchObject({ problem: "newerVersion", state: before });
    expect(device.data.get(SAVE_KEY)).toBe('{"format":2}');
  });

  test("decyzje liczą akcje gracza, a nie raporty", () => {
    const device = fakeDevice();
    const { game, tick } = open(device);
    device.now += ABSENCE;
    tick();
    game.dismissReport();
    expect(device.save()).toMatchObject({ decisions: 0, revision: 3 });
    game.enqueue("keep", "keep", 5);
    expect(device.save().decisions).toBe(1);
    game.cancel(queueIds(game));
    expect(queueIds(game)).toEqual([]);
    expect(device.save().decisions).toBe(2);
    game.restore(device.data.get(SAVE_KEY)!);
    expect(device.save().decisions).toBe(3);
  });

  test("bez dostępu do magazynu gra działa, a po odzyskaniu go nie niszczy prawdziwego zapisu", () => {
    const device = fakeDevice();
    const real = open(device);
    real.game.enqueue("keep", "keep", 1);
    real.close();
    device.readFails = device.writeFails = true;
    const { game, tick } = open(device);
    expect(game.view.problem).toBe("unavailable");
    expect(game.enqueue("keep", "keep", 2)).toMatchObject({ ok: true, added: 2 });
    device.readFails = device.writeFails = false;
    device.now += SAVE_INTERVAL;
    tick();
    expect(game.view.state).toEqual(advance(real.game.view.state, SAVE_INTERVAL, config).state);
  });

  test("brak miejsca przy zapisie: ostrzega, gra dalej, a potem sama nadrabia", () => {
    const device = fakeDevice();
    const tab = open(device);
    device.writeFails = true;
    expect(tab.game.enqueue("keep", "keep", 1)).toMatchObject({ ok: true, added: 1 });
    expect(tab.game.view.problem).toBe("unavailable");
    device.writeFails = false;
    play(device, SAVE_INTERVAL, tab);
    expect(tab.game.view.problem).toBeNull();
    expect(device.save().session.state).toEqual(tab.game.view.state);
  });
});

describe("dwie karty", () => {
  test("starsza karta przejmuje nowszy zapis przed akcją, nawet bez zdarzenia storage", () => {
    const device = fakeDevice();
    const a = open(device, { deliverEvents: false });
    const b = open(device, { deliverEvents: false });
    a.game.enqueue("keep", "keep", 3);
    b.game.enqueue("keep", "keep", 1);
    expect(b.game.view.plan.size).toBe(4);
    expect(device.save().session.state).toEqual(b.game.view.state);
  });

  test("starsza karta nie nadpisuje przy zapisie okresowym ani przy zamknięciu", () => {
    const device = fakeDevice();
    const old = open(device, { deliverEvents: false });
    const active = open(device);
    play(device, 5_000, old);
    active.game.enqueue("keep", "keep", 3);
    old.close();
    expect(device.save().session.state.castles).toEqual(active.game.view.state.castles);
    play(device, SAVE_INTERVAL, old);
    expect(queueIds(old.game)).toEqual(queueIds(active.game));
  });

  test("zdarzenie storage od razu pokazuje akcję z drugiej karty", () => {
    const device = fakeDevice();
    const [a, b] = [open(device), open(device)];
    a.game.enqueue("keep", "keep", 3);
    expect(b.game.view.state).toEqual(a.game.view.state);
    expect(b.game.view.plan).toEqual(a.game.view.plan);
  });

  test("bezczynne karty nie podnoszą rewizji i nie zapisują w pętli", () => {
    const device = fakeDevice();
    const [a, b] = [open(device), open(device)];
    a.game.enqueue("keep", "keep", 3);
    const { revision } = device.save();
    const { writes } = device;
    play(device, 10 * MINUTE, a, b);
    expect(device.save().revision).toBe(revision);
    expect(device.writes - writes).toBeLessThanOrEqual((2 * 10 * MINUTE) / SAVE_INTERVAL);
    expect(a.game.view.state).toEqual(b.game.view.state);
  });

  test("granie w jednej karcie to nie nieobecność dla drugiej", () => {
    const device = fakeDevice();
    const [a, b] = [open(device), open(device)];
    a.setVisible(false);
    play(device, HOUR, b);
    a.setVisible(true);
    expect(a.game.view.report).toBeNull();
    expect(a.game.view.state).toEqual(b.game.view.state);
  });

  test("raport zamknięty w jednej karcie znika w drugiej", () => {
    const device = fakeDevice();
    open(device).close();
    device.now += DAY;
    const [a, b] = [open(device), open(device)];
    expect(b.game.view.report).toEqual(a.game.view.report);
    a.game.dismissReport();
    expect(b.game.view.report).toBeNull();
    expect(open(device).game.view.report).toBeNull();
  });
});

describe("raport", () => {
  test("po zamknięciu gry: bilans zgadza się mimo akcji tuż przed wyjściem", () => {
    const device = fakeDevice();
    const first = open(device);
    first.game.enqueue("keep", "keep", 4);
    first.close();
    const before = first.game.view.state;
    device.now += 2 * DAY;
    const { report, state } = open(device).game.view;
    expect(report).toEqual(createReport(before, advance(before, 2 * DAY, config), config));
    expect(report!.finished.length).toBeGreaterThan(0);
    expectBalance(before, report!, state);
  });

  test("próg: krótka przerwa bez raportu, pełne 5 minut z raportem", () => {
    const device = fakeDevice();
    const tab = open(device);
    const leave = (ms: number) => {
      tab.setVisible(false);
      device.now += ms;
      tab.tick(); // Przeglądarka tyka rzadziej także w ukrytej karcie.
      tab.setVisible(true);
    };
    leave(ABSENCE - 1);
    expect(tab.game.view.report).toBeNull();
    leave(ABSENCE);
    expect(tab.game.view.report!.elapsed).toBe(ABSENCE);
  });

  test("uśpiony laptop z widoczną kartą też daje raport", () => {
    const device = fakeDevice();
    const tab = open(device);
    device.now += HOUR;
    tab.tick();
    expect(tab.game.view.report!.elapsed).toBe(HOUR);
  });

  test.each([false, true])("druga nieobecność przed zamknięciem obejmuje całość, odświeżenie: %s", (reload) => {
    const device = fakeDevice();
    let tab = open(device);
    tab.game.enqueue("keep", "keep", 4);
    const before = tab.game.view.state;
    tab.setVisible(false);
    device.now += DAY;
    tab.setVisible(true);
    const first = tab.game.view.report!;
    play(device, MINUTE, tab);
    expect(tab.game.view.report).toBe(first);
    if (reload) tab.close();
    else tab.setVisible(false);
    device.now += DAY;
    if (reload) tab = open(device);
    else tab.setVisible(true);
    const total = 2 * DAY + MINUTE;
    expect(tab.game.view.report).toEqual(createReport(before, advance(before, total, config), config));
    expectBalance(before, tab.game.view.report!, tab.game.view.state);
  });

  test("akcje między nieobecnościami nie wchodzą do bilansu", () => {
    const device = fakeDevice();
    const tab = open(device);
    const before = tab.game.view.state;
    device.now += HOUR;
    tab.tick();
    const atAction = tab.game.view.state;
    tab.game.enqueue("keep", "keep", 1); // Rusza od razu, więc pobiera koszt.
    const afterAction = tab.game.view.state;
    expect(afterAction.resources.wood).toBeLessThan(atAction.resources.wood);
    device.now += HOUR;
    tab.tick();
    const { report, state } = tab.game.view;
    for (const r of RESOURCES) {
      const byAction = afterAction.resources[r] - atAction.resources[r];
      expect(state.resources[r] - before.resources[r]).toBe(report!.gained[r] - report!.spent[r] + byAction);
    }
    expect(report!.spent.wood).toBe(0);
  });

  test("po zamknięciu raportu następny liczy się od nowa", () => {
    const device = fakeDevice();
    const tab = open(device);
    for (let i = 0; i < 2; i++) {
      device.now += HOUR;
      tab.tick();
      expect(tab.game.view.report!.elapsed).toBe(HOUR);
      tab.game.dismissReport();
      expect(tab.game.view.report).toBeNull();
    }
  });

  test("sklejone raporty dają to samo co jeden, także przy głodzie i pełnym magazynie", () => {
    const hungry = testConfig((c) => (c.production.farm = linear(4)));
    for (const [c, seed] of [[config, 1], [config, 5], [hungry, 2]] as const) {
      let state = queued(c, seed, 40);
      const whole = createReport(state, advance(state, 12 * DAY, c), c);
      let merged: Report | null = null;
      while (state.time < 12 * DAY) {
        const outcome = advance(state, state.time + 7 * HOUR + (state.time ? 0 : 4 * HOUR + 15 * MINUTE), c);
        if (outcome.state.time > 12 * DAY) {
          const last = advance(state, 12 * DAY, c);
          merged = mergeReports(merged!, createReport(state, last, c));
          break;
        }
        const part = createReport(state, outcome, c);
        merged = merged ? mergeReports(merged, part) : part;
        state = outcome.state;
      }
      expect(merged).toEqual(whole);
    }
  });
});

describe("akcje i widok", () => {
  test("wiele poziomów naraz: wchodzi tyle, ile się da", () => {
    const { game } = open(fakeDevice());
    expect(game.enqueue("keep", "keep", 2)).toEqual({ ok: true, added: 2, dropped: [] });
    expect(game.enqueue(0, "woodcutter", 5)).toEqual({ ok: true, added: 2, dropped: [] });
    const { state } = game.view;
    expect(game.enqueue(0, "woodcutter", 5)).toEqual({ ok: false, error: "keepTooLow" });
    expect(game.view.state).toEqual(state);
    expect([...game.view.plan.values()].map((b) => b.level)).toEqual([2, 3, 2, 3]);
  });

  test("przestawianie i anulowanie razem z pozycjami, które bez niej nie mają sensu", () => {
    const { game } = open(fakeDevice());
    game.enqueue("keep", "keep", 2);
    game.enqueue(0, "woodcutter", 1);
    game.enqueue("walls", "walls", 1);
    const [, wood, walls] = queueIds(game);
    expect(game.move([walls!], queueIds(game)[0]!)).toEqual({ ok: true, added: 0, dropped: [] });
    expect(queueIds(game)[0]).toBe(walls);
    const keep = game.view.state.castles[0]!.constructions[0]!.id;
    const result = game.cancel([keep]);
    expect(result).toMatchObject({ ok: true, added: 0 });
    expect(game.view.plan.has(keep)).toBe(false);
    expect(game.cancel([999])).toEqual({ ok: false, error: "unknownItem" });
    expect(wood).toBeDefined();
  });

  test("burzenie: rusza, przeżywa odświeżenie, trafia do raportu i da się przerwać", () => {
    const twoFarms = testConfig((c) => c.start.buildings.push({ place: 4, type: "farm", level: 1 }));
    const device = fakeDevice();
    const start = () => {
      const tab = device.openTab();
      return { ...tab, game: createController({ config: twoFarms, store: tab.store, host: tab.host }) };
    };
    const first = start();
    expect(first.game.demolish(0)).toEqual({ ok: false, error: "lastOfType" });
    expect(first.game.demolish(4)).toEqual({ ok: true, added: 0, dropped: [] });
    expect(first.game.cancel([first.game.view.state.castles[0]!.demolitions[0]!.id]).ok).toBe(true);
    expect(first.game.view.state.castles[0]!.demolitions).toEqual([]);
    first.game.demolish(4);
    first.close();
    device.now += HOUR;
    const { game } = start();
    expect(game.view.report!.demolished).toMatchObject([{ type: "farm", place: 4, level: 1 }]);
    expect(game.view.state.castles[0]!.buildings.some((b) => b.place === 4)).toBe(false);
  });

  test("tykanie co sekundę daje ten sam stan co jeden skok", () => {
    const [ticking, jumping] = [fakeDevice(), fakeDevice()];
    const [a, b] = [open(ticking), open(jumping)];
    for (const { game } of [a, b]) {
      game.enqueue("keep", "keep", 3);
      game.enqueue(3, "house", 2);
    }
    play(ticking, 8 * HOUR, a);
    jumping.now += 8 * HOUR;
    b.tick();
    expect(a.game.view.state).toEqual(b.game.view.state);
    expect(a.game.view.plan).toEqual(b.game.view.plan);
    expect(a.game.view.hungerAt).toBe(b.game.view.hungerAt);
  });

  test("hungerAt nie drga między tyknięciami, a podczas głodu to bieżąca chwila", () => {
    const hungry = testConfig((c) => (c.production.farm = linear(4)));
    const device = fakeDevice();
    const tab = device.openTab();
    const game = createController({ config: hungry, store: tab.store, host: tab.host });
    const expected = game.view.hungerAt!;
    expect(expected).toBeGreaterThan(HOUR);
    const step = 4 * MINUTE;
    while (game.view.state.time + step < expected) {
      device.now += step;
      tab.tick();
      expect(game.view.hungerAt).toBe(expected);
    }
    device.now += step;
    tab.tick();
    expect(game.view.state.hungry).toBe(true);
    expect(game.view.hungerAt).toBe(game.view.state.time);
  });

  test("subscribe dostaje każde tyknięcie, aż do wypisania się; prognoza nie liczy się co sekundę", () => {
    const device = fakeDevice();
    const tab = open(device);
    const times: number[] = [];
    const { plan } = tab.game.view;
    const stop = tab.game.subscribe((view) => {
      times.push(view.state.time);
      expect(view.plan).toBe(plan);
    });
    play(device, 3 * TICK_INTERVAL, tab);
    stop();
    play(device, TICK_INTERVAL, tab);
    expect(times).toEqual([1000, 2000, 3000]);
  });
});
