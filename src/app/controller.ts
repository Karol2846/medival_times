import { cancel, demolish, enqueue, reorderQueue, type ActionResult } from "../game/actions";
import { catchUp, type Session } from "../game/clock";
import type { GameConfig } from "../game/config";
import { createGame } from "../game/engine";
import { timeToHunger } from "../game/forecast";
import { planMove } from "../game/move";
import { createReport, type Report } from "../game/report";
import { findCastle } from "../game/rules";
import type { GameEvent, GameState, QueueItem } from "../game/types";
import { MINUTE } from "../game/units";
import { mergeReports } from "./mergeReports";
import { planBuilds } from "./plan";
import { decodeSave, encodeSave, loadSave, type Loaded, type Save, type SaveStore } from "./save";
import type { ActionFeedback, GameController, GameProblem, GameView, PlannedBuild } from "./types";

export const TICK_INTERVAL = 1000;
export const SAVE_INTERVAL = 30_000;
/** Prognozy są w czasie gry, więc się nie starzeją. Odświeżamy je, bo przesuwa się ich horyzont. */
const FORECAST_INTERVAL = MINUTE;

/** To, czego gra potrzebuje od przeglądarki. */
export interface Host {
  /** Zegar urządzenia, ms od 1970. */
  now(): number;
  isVisible(): boolean;
  every(ms: number, run: () => void): void;
  onVisibilityChange(run: () => void): void;
  /** Strona jest zamykana albo porzucana. */
  onLeave(run: () => void): void;
}

export interface ControllerDeps {
  config: GameConfig;
  store: SaveStore;
  host: Host;
}

export function createController({ config, store, host }: ControllerDeps): GameController {
  let session: Session = { wallTime: Math.floor(host.now()), state: createGame(config) };
  let startedAt = session.wallTime;
  /** Rewizja ostatnio wczytana albo zapisana. 0: gra jeszcze nie zna żadnego zapisu, więc ustąpi każdemu. */
  let revision = 0;
  let decisions = 0;
  let decidedAt = startedAt;
  /** Jest zmiana, której nie da się odtworzyć z upływu czasu, a której nie ma w magazynie. */
  let dirty = true;
  let lastSave = session.wallTime;

  /** Raport od początku pierwszej nieobecności do teraz, dopóki gracz go nie zamknie. */
  let running: Report | null = null;
  /** To, co widzi gracz: `running` z końca ostatniej nieobecności, żeby liczby nie skakały co sekundę. */
  let shown: Report | null = null;

  /** Gracz wrócił i czekamy, aż magazyn sprawdzi, czy nie patrzył w tym czasie na innym urządzeniu. */
  let waiting: { since: number } | null = null;
  /** `reportMark` raportu zamkniętego w trakcie nieobecności, której magazyn jeszcze nie sprawdził. */
  let dismissed: string | null = null;

  let startedOver = false;
  let backedUp: string | null = null;
  let newerVersion = false;
  let unavailable = false;

  let hungerAt: number | null = null;
  let plan: ReadonlyMap<number, PlannedBuild> = new Map();
  let forecastAt: number | null = null;

  const listeners = new Set<(view: GameView) => void>();
  let view: GameView;

  /** Dopóki gracz ma jeden zamek, ekran i akcje dotyczą pierwszego. */
  const currentCastleId = (): number => session.state.castles[0]!.id;

  function look(): Loaded {
    const found: Loaded = newerVersion ? { kind: "newerVersion" } : loadSave(store);
    if (found.kind === "newerVersion") newerVersion = true;
    if (found.kind === "unavailable") unavailable = true;
    return found;
  }

  /** Czy ta gra ustępuje zapisowi z magazynu. */
  function compare(save: Save) {
    // Przy tej samej rewizji stany różni tylko upływ czasu. Późniejszy mówi, że gracz był w drugiej karcie.
    const sameGame = save.startedAt === startedAt;
    const sameButLater = sameGame && save.revision === revision && !dirty && save.session.state.time > session.state.time;
    // Karta ze starszą grą ma zwykle wyższą rewizję, a i tak musi ustąpić nowszej grze.
    const isNewer = sameGame ? save.revision > revision : revision === 0 || save.startedAt > startedAt;
    return { sameGame, sameButLater, yields: isNewer || sameButLater };
  }

  /** Przejmuje zapis z magazynu, jeśli jest nowszy niż ta gra. */
  function adoptNewer(found: Loaded = look()): boolean {
    if (found.kind !== "ok") return false;
    const { save } = found;
    const { sameGame, sameButLater, yields } = compare(save);
    if (!yields) return false;
    if (!sameGame) startedOver = false;
    startedAt = save.startedAt;
    shown = sameButLater ? (shown ?? save.report) : save.report;
    running = save.report;
    session = save.session;
    revision = save.revision;
    decisions = save.decisions;
    decidedAt = save.decidedAt;
    dirty = false;
    // Ten sam raport nie wraca na ekran, a nowego z innego urządzenia gracz jeszcze nie zamknął.
    if (dismissed === reportMark()) shown = null;
    else dismissed = null;
    lastSave = host.now();
    forecastAt = null;
    return true;
  }

  // Sam upływ czasu nie podnosi rewizji, więc bezczynne karty się nie przebijają.
  const nextRevision = (): number => (dirty ? revision + 1 : revision);
  /** Rewizja bez decyzji: zmienia ją tylko nowy raport albo jego zamknięcie. */
  const reportMark = (): string => `${startedAt}/${nextRevision() - decisions}`;
  const encode = (): string =>
    encodeSave({ startedAt, revision: nextRevision(), decisions, decidedAt, session, report: running });

  function save(): void {
    lastSave = host.now();
    const found = look();
    if (adoptNewer(found)) {
      if (!isUnchecked()) advanceClock();
      return;
    }
    if (found.kind === "newerVersion" || found.kind === "unavailable") return;
    const next = nextRevision();
    try {
      if (found.kind === "corrupted" && found.text !== backedUp) {
        store.backup(found.text);
        backedUp = found.text;
      }
      store.write(encode());
      revision = next;
      dirty = false;
      unavailable = false;
    } catch {
      unavailable = true;
    }
  }

  /** Dolicza czas. Zwraca true, gdy minęła nieobecność, z której należy się raport. */
  function advanceClock(): boolean {
    if (dismissed !== null) {
      dismissed = shown = running = null;
      dirty = true;
    }
    const before = session.state;
    const { session: next, events } = catchUp(session, host.now(), config);
    session = next;
    if (events.some(changesCourse)) forecastAt = null;

    const wasAway = next.state.time - before.time >= config.reportAfter;
    if (running || wasAway) {
      const report = createReport(before, { state: next.state, events }, config);
      running = running ? mergeReports(running, report) : report;
    }
    if (wasAway) {
      shown = running;
      dirty = true;
    }
    return wasAway;
  }

  /**
   * Trwa nieobecność, której magazyn jeszcze nie sprawdził. Gra stoi wtedy na jej początku, a ekran dostaje podgląd
   * z doliczonym czasem. Dzięki temu nowszy zapis da się przejąć, a zamknięcie strony nie gubi raportu.
   */
  const isUnchecked = (): boolean => store.refresh !== undefined && host.now() - session.wallTime >= config.reportAfter;

  /** Dolicza czas graczowi, który patrzy na grę, a po nieobecności dopiero po sprawdzeniu magazynu. */
  function advanceVisible(): boolean {
    if (!isUnchecked()) return advanceClock();
    const now = host.now();
    // Urządzenie mogło zasnąć w trakcie czekania.
    if (waiting && now - waiting.since < config.reportAfter) return false;
    const current = (waiting = { since: now });
    store.refresh!(() => {
      if (waiting !== current || host.now() - current.since >= config.reportAfter) return;
      waiting = null;
      adoptNewer();
      advanceClock();
      if (dirty) save();
      publish();
    });
    return false;
  }

  function problem(): GameProblem | null {
    if (newerVersion) return "newerVersion";
    if (unavailable || store.isLosing?.()) return "unavailable";
    if (store.isNotKept?.()) return "notKept";
    // Drobne korekty zegara zdarzają się same i nikt ich nie zauważy.
    if (session.wallTime - host.now() > MINUTE) return "clockBehind";
    return startedOver ? "corrupted" : null;
  }

  function publish(): void {
    let { state } = session;
    if (isUnchecked()) {
      const preview = catchUp(session, host.now(), config);
      state = preview.session.state;
      if (preview.events.some(changesCourse)) forecastAt = null;
    }
    const castleId = currentCastleId();
    if (forecastAt === null || state.time - forecastAt >= FORECAST_INTERVAL) {
      const wait = timeToHunger(state, config);
      hungerAt = wait === null ? null : state.time + wait;
      plan = planBuilds(state, castleId, config);
      forecastAt = state.time;
    }
    view = {
      config,
      state,
      castleId,
      hungerAt: state.hungry ? state.time : hungerAt,
      plan,
      report: shown,
      problem: problem(),
    };
    for (const listener of [...listeners]) listener(view);
  }

  function tick(): void {
    // W ukrytej karcie czas stoi, a po powrocie dolicza się jednym skokiem, z którego powstaje raport.
    if (!host.isVisible()) return;
    const now = host.now();
    if (now - session.wallTime >= config.reportAfter) adoptNewer();
    const wasAway = advanceVisible();
    // Wartość bezwzględna: cofnięty zegar urządzenia nie może wstrzymać zapisu.
    if (wasAway || Math.abs(now - lastSave) >= SAVE_INTERVAL) save();
    publish();
  }

  function countDecision(): void {
    decisions += 1;
    decidedAt = Math.floor(host.now());
    dirty = true;
  }

  function act(perform: (state: GameState, castleId: number) => ActionFeedback & { state?: GameState }): ActionFeedback {
    adoptNewer();
    // Raport i decyzja to osobne rewizje, inaczej `reportMark` nie zauważy nowego raportu.
    if (advanceClock()) save();
    const { state, ...feedback } = perform(session.state, currentCastleId());
    if (state) {
      // Zdarzenia akcji celowo przepadają: raport opisuje tylko upływ czasu.
      session = { ...session, state };
      countDecision();
      forecastAt = null;
    }
    if (dirty) save();
    publish();
    return feedback;
  }

  const single = (result: ActionResult): ActionFeedback & { state?: GameState } =>
    result.ok ? { ok: true, added: 0, dropped: result.dropped, state: result.state } : result;

  startedOver = look().kind === "corrupted";
  adoptNewer();
  advanceClock();
  save();
  publish();

  host.every(TICK_INTERVAL, tick);
  host.onVisibilityChange(() => {
    if (host.isVisible()) {
      adoptNewer();
      if (advanceVisible()) save();
    } else {
      if (!isUnchecked()) advanceClock();
      waiting = null;
      save();
    }
    publish();
  });
  host.onLeave(() => {
    if (host.isVisible() && !isUnchecked()) advanceClock();
    save();
  });
  store.onChange(() => {
    // Ukryta karta i tak zajrzy do magazynu po powrocie.
    if (!host.isVisible()) return;
    adoptNewer();
    if (advanceVisible()) save();
    publish();
  });

  return {
    get view() {
      return view;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    enqueue: (place, type, count) =>
      act((state, castleId) => {
        const dropped: QueueItem[] = [];
        let added = 0;
        do {
          const result = enqueue(state, castleId, place, type, config);
          if (!result.ok) {
            if (added === 0) return result;
            break;
          }
          state = result.state;
          dropped.push(...result.dropped);
          added += 1;
        } while (added < count);
        return { ok: true, added, dropped, state };
      }),
    move: (itemIds, beforeId) =>
      act((state, castleId) => {
        const plan = planMove(findCastle(state, castleId)!, itemIds, beforeId, config);
        return plan.ok ? single(reorderQueue(state, castleId, plan.order, config)) : plan;
      }),
    demolish: (place) => act((state, castleId) => single(demolish(state, castleId, place, config))),
    cancel: (itemIds) => act((state, castleId) => single(cancel(state, castleId, itemIds, config))),
    current() {
      // Nie przez `look`, bo samo odczytanie nie może niczego zmienić.
      const found = loadSave(store);
      const fromStore = found.kind === "newerVersion" || (found.kind === "ok" && compare(found.save).yields);
      return (fromStore ? store.read() : null) ?? encode();
    },
    restore(text) {
      const found = decodeSave(text);
      if (found.kind !== "ok") return false;
      adoptNewer();
      if (newerVersion) {
        publish();
        return false;
      }
      // Numer gry zostaje, a rewizja rośnie, więc inne karty i urządzenia uznają kopię za najnowszą decyzję.
      session = found.save.session;
      shown = running = found.save.report;
      dismissed = null;
      dirty = true;
      forecastAt = null;
      startedOver = false;
      advanceClock();
      // Jak w `act`: raport z kopii i decyzja to osobne rewizje.
      save();
      countDecision();
      save();
      publish();
      return true;
    },
    dismissReport() {
      if (!shown) return;
      adoptNewer();
      if (shown && isUnchecked()) {
        // Zapis sprzed nieobecności wygrałby z późniejszym z sieci, więc zamknięcie dokończy `advanceClock`.
        dismissed = reportMark();
        shown = null;
      } else if (shown) {
        shown = running = null;
        dirty = true;
        save();
      }
      publish();
    },
  };
}

const changesCourse = (event: GameEvent): boolean => event.kind !== "storageFull";
