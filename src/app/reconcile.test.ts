import { describe, expect, test } from "vitest";
import { advance, createGame } from "../game/engine";
import { defaultConfig } from "../game/config";
import { testConfig } from "../game/testing";
import { MINUTE } from "../game/units";
import { reconcile, TIME_PUSH_INTERVAL } from "./reconcile";
import { decodeSave, encodeSave } from "./save";

const config = testConfig();
const save = (startedAt: number, revision: number, time = 0, decisions = revision, decidedAt = 0) =>
  encodeSave({ startedAt, revision, decisions, decidedAt, report: null, session: { wallTime: startedAt + time, state: advance(createGame(config), time, config).state } });
const mark = (startedAt: number, revision: number, decisions = revision, decidedAt = 0) => ({ startedAt, revision, decisions, decidedAt });
const read = (text: string | null) => {
  const found = decodeSave(text!);
  return found.kind === "ok" ? mark(found.save.startedAt, found.save.revision, found.save.decisions) : found.kind;
};
const nothing = { local: null, remote: null, lost: null };

describe("jedna strona ma zapis", () => {
  test("pierwszy zapis idzie do sieci, a nowe urządzenie bierze go z sieci", () => {
    const text = save(1, 3);
    expect(reconcile(text, null, null)).toEqual({ ...nothing, remote: text });
    expect(reconcile(null, text, null)).toEqual({ ...nothing, local: text });
    expect(reconcile(null, null, null)).toEqual(nothing);
    expect(reconcile(text, text, null)).toEqual(nothing);
  });

  test("uszkodzony zapis ustępuje zdrowemu, po obu stronach", () => {
    const text = save(1, 3);
    expect(reconcile("{zepsuty", text, mark(1, 3))).toEqual({ ...nothing, local: text, lost: "{zepsuty" });
    expect(reconcile(text, "{zepsuty", mark(1, 3))).toEqual({ ...nothing, remote: text, lost: "{zepsuty" });
    expect(reconcile("{zepsuty", null, null)).toEqual(nothing);
    expect(reconcile("{zepsuty", "{też zepsuty", null)).toEqual({ ...nothing, local: "{też zepsuty", lost: "{zepsuty" });
  });

  test("zapis z nowszej wersji gry nigdy nie jest nadpisany", () => {
    const newer = JSON.stringify({ ...JSON.parse(save(1, 1)), format: 99 });
    expect(reconcile(save(1, 9), newer, mark(1, 1)).remote).toBeNull();
    expect(reconcile(newer, save(1, 9), mark(1, 1))).toEqual(nothing);
  });
});

describe("obie strony mają zapis", () => {
  test("wygrywa strona, która się zmieniła, i nic nie ginie", () => {
    const older = save(1, 3);
    const newer = save(1, 7);
    expect(reconcile(newer, older, mark(1, 3))).toEqual({ ...nothing, remote: newer });
    expect(reconcile(older, newer, mark(1, 3))).toEqual({ ...nothing, local: newer });
  });

  test("gdy zmieniły się obie, wygrywa więcej decyzji, a druga gra trafia do kopii", () => {
    const [few, many] = [save(1, 5), save(1, 8)];
    expect(reconcile(many, few, mark(1, 3))).toEqual({ ...nothing, remote: many, lost: few });
    expect(reconcile(few, many, mark(1, 3))).toEqual({ ...nothing, local: many, lost: few });
  });

  test("przy remisie sieć wygrywa z podbitą rewizją, żeby otwarta gra ją przyjęła", () => {
    const [afterWaking, phone] = [save(1, 4, 60 * MINUTE, 3), save(1, 4, 0, 3)];
    const merge = reconcile(afterWaking, phone, mark(1, 3));
    expect(read(merge.local)).toEqual(mark(1, 5, 3));
    expect(merge.remote).toBe(merge.local);
    // Laptop tylko wrócił z uśpienia, więc nie ma czego odkładać.
    expect(merge.lost).toBeNull();
  });

  test("raporty to nie decyzje: wygrywa akcja gracza, choć ma niższą rewizję", () => {
    const [reports, action] = [save(1, 6, 0, 3), save(1, 4, 0, 4)];
    const remoteWins = reconcile(reports, action, mark(1, 3));
    expect(read(remoteWins.local)).toEqual(mark(1, 7, 4));
    expect(remoteWins).toMatchObject({ remote: remoteWins.local, lost: null });
    const localWins = reconcile(action, reports, mark(1, 3));
    expect(read(localWins.local)).toEqual(mark(1, 7, 4));
    expect(localWins).toMatchObject({ remote: localWins.local, lost: null });
  });

  test("pojedyncza przegrana decyzja trafia do kopii", () => {
    const [ours, theirs] = [save(1, 4, MINUTE), save(1, 4)];
    expect(reconcile(ours, theirs, mark(1, 3)).lost).toBe(ours);
  });

  test("urządzenie, które zgubiło nowsze zapisy, nie cofa gry w sieci", () => {
    const [stale, newer] = [save(1, 3), save(1, 7)];
    expect(reconcile(stale, newer, mark(1, 7))).toEqual({ local: newer, remote: null, lost: stale });
  });

  test("spóźniony, starszy zapis w sieci nie cofa gry, którą urządzenie już zna", () => {
    const [ours, older] = [save(1, 7), save(1, 5)];
    expect(reconcile(ours, older, mark(1, 7))).toEqual({ local: null, remote: ours, lost: older });
    const later = save(1, 9, 0, 5);
    const merge = reconcile(ours, later, mark(1, 7));
    expect(read(merge.local)).toEqual(mark(1, 10, 7));
    expect(merge).toMatchObject({ remote: merge.local, lost: later });
  });

  test.each([
    ["mniej decyzji", save(1, 6)],
    ["mniej decyzji, choć więcej raportów", save(1, 9, 0, 6)],
    ["inna decyzja o tym samym numerze", save(1, 7, 0, 7, 11)],
  ])("zapis w sieci cofnięty względem ostatniego znanego trafia do kopii, gdy gra poszła już dalej: %s", (_name, late) => {
    const merge = reconcile(save(1, 8, 0, 8, 20), late, mark(1, 7, 7, 10));
    expect(read(merge.remote)).toMatchObject({ decisions: 8 });
    expect(merge.lost).toBe(late);
  });

  test.each([
    ["sam upływ czasu", save(1, 7, 60 * MINUTE, 7, 10)],
    ["nowy raport", save(1, 8, 60 * MINUTE, 7, 10)],
    ["cofnięty zapis bez żadnej decyzji", save(1, 1, 0, 0)],
  ])("gdy gra poszła dalej, zapis w sieci bez nowych decyzji nie zostawia kopii: %s", (_name, theirs) => {
    const merge = reconcile(save(1, 8, 0, 8, 20), theirs, mark(1, 7, 7, 10));
    expect(read(merge.remote)).toMatchObject({ decisions: 8 });
    expect(merge.lost).toBeNull();
  });

  test.each([
    ["tyle samo decyzji", save(1, 7, 0, 5, 11)],
    ["więcej decyzji, ale mniej raportów", save(1, 6, 0, 6, 11)],
  ])("gdy wygrywa spóźniony zapis w sieci, wysłana wcześniej decyzja trafia do kopii, choć doszło tylko zamknięcie raportu: %s", (_name, late) => {
    const ours = save(1, 8, 0, 5, 10);
    const merge = reconcile(ours, late, mark(1, 7, 5, 10));
    expect(read(merge.local)).toEqual(mark(1, 9, JSON.parse(late).decisions));
    expect(merge).toMatchObject({ remote: merge.local, lost: ours });
  });

  test.each([
    ["dalsza gra od znanego zapisu", save(1, 8, 0, 6, 20), save(1, 8, 0, 5, 10)],
    ["tylko nowy raport", save(1, 8, MINUTE, 5, 10), save(1, 8, 0, 5, 10)],
    ["spóźniony zapis z tą samą ostatnią decyzją", save(1, 6, 0, 5, 10), save(1, 8, 0, 5, 10)],
    ["spóźniony zapis, a tu jeszcze żadnej decyzji", save(1, 6, 0, 1, 11), save(1, 8, 0, 0, 0)],
  ])("gdy wygrywa sieć, a żadna decyzja stąd nie ginie, kopia nie powstaje: %s", (_name, theirs, ours) => {
    const { decisions, decidedAt } = JSON.parse(ours);
    const merge = reconcile(ours, theirs, mark(1, 7, decisions, decidedAt));
    expect(read(merge.local)).toMatchObject({ decisions: JSON.parse(theirs).decisions });
    expect(merge.lost).toBeNull();
  });

  test("własny zapis bez potwierdzenia to nie konflikt, ale cudzy o tym samym numerze już tak", () => {
    const [sent, ours, foreign] = [save(1, 4, 0, 4, 10), save(1, 5), save(1, 4, 0, 4, 11)];
    const base = { ...mark(1, 3), sent: mark(1, 4, 4, 10) };
    expect(reconcile(ours, sent, base)).toEqual({ ...nothing, remote: ours });
    expect(reconcile(ours, foreign, base)).toEqual({ ...nothing, remote: ours, lost: foreign });
  });

  test("spóźniona decyzja o tym samym numerze ustępuje tej, która była w sieci pierwsza, i trafia do kopii", () => {
    const [ours, late] = [save(1, 4, 0, 4, 10), save(1, 4, 0, 4, 11)];
    const merge = reconcile(ours, late, mark(1, 4, 4, 10));
    expect(read(merge.local)).toEqual(mark(1, 5, 4));
    expect(merge).toMatchObject({ remote: merge.local, lost: late });
  });

  test("zapis, w którym starsza wersja gry zgubiła chwilę decyzji, to nie konflikt", () => {
    const [ours, stripped] = [save(1, 4, 0, 4, 10), save(1, 4, 5 * MINUTE)];
    expect(reconcile(ours, stripped, mark(1, 4, 4, 10))).toEqual({ ...nothing, local: stripped });
  });

  test("przypadkowa nowa gra ustępuje istniejącej, nawet gdy ma więcej decyzji", () => {
    const [old, accidental] = [save(1, 3), save(50, 9)];
    const merge = reconcile(accidental, old, null);
    expect(merge.lost).toBe(accidental);
    expect(merge.local).toBe(merge.remote);
    expect(read(merge.local)).toEqual(mark(51, 3));
  });

  test("gra, która ustępuje innej grze, trafia do kopii, jeśli była w niej decyzja", () => {
    const [ours, untouched, other] = [save(1, 7), save(1, 2, 0, 0), save(50, 3)];
    expect(reconcile(ours, other, mark(1, 7))).toEqual({ ...nothing, local: other, lost: ours });
    expect(reconcile(untouched, other, mark(1, 2, 0))).toEqual({ ...nothing, local: other });
  });

  test("gra bez żadnej decyzji nie trafia do kopii, gdy ustępuje spóźnionemu zapisowi z decyzją", () => {
    const [untouched, late] = [save(1, 3, 0, 0), save(1, 2, 0, 1)];
    const merge = reconcile(untouched, late, mark(1, 3, 0));
    expect(read(merge.local)).toEqual(mark(1, 4, 1));
    expect(merge).toMatchObject({ remote: merge.local, lost: null });
  });

  test("czas z drugiego urządzenia dociera, zanim uzna je się za nieobecność", () => {
    expect(TIME_PUSH_INTERVAL).toBeLessThan(defaultConfig.reportAfter);
  });

  test("sam czas idzie do sieci dopiero, gdy uzbiera się kilka minut", () => {
    const base = mark(1, 3);
    const enough = Math.ceil(TIME_PUSH_INTERVAL);
    expect(reconcile(save(1, 3, enough - 1), save(1, 3), base)).toEqual(nothing);
    const later = save(1, 3, enough);
    expect(reconcile(later, save(1, 3), base)).toEqual({ ...nothing, remote: later });
    expect(reconcile(save(1, 3), later, base)).toEqual({ ...nothing, local: later });
  });
});
