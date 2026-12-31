import { describe, expect, test } from "vitest";
import { advance, createGame } from "../game/engine";
import { testConfig } from "../game/testing";
import { MINUTE } from "../game/units";
import { reconcile } from "./reconcile";
import { decodeSave, encodeSave } from "./save";

const config = testConfig();
const save = (startedAt: number, revision: number, time = 0) =>
  encodeSave({ startedAt, revision, report: null, session: { wallTime: startedAt + time, state: advance(createGame(config), time, config).state } });
const mark = (startedAt: number, revision: number) => ({ startedAt, revision });
const read = (text: string | null) => {
  const found = decodeSave(text!);
  return found.kind === "ok" ? mark(found.save.startedAt, found.save.revision) : found.kind;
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
    const [afterWaking, phone] = [save(1, 4, 60 * MINUTE), save(1, 4)];
    const merge = reconcile(afterWaking, phone, mark(1, 3));
    expect(read(merge.local)).toEqual(mark(1, 5));
    expect(merge.remote).toBe(merge.local);
    // Laptop tylko wrócił z uśpienia, więc nie ma czego odkładać.
    expect(merge.lost).toBeNull();
  });

  test("przypadkowa nowa gra ustępuje istniejącej, nawet gdy ma więcej decyzji", () => {
    const [old, accidental] = [save(1, 3), save(50, 9)];
    const merge = reconcile(accidental, old, null);
    expect(merge.lost).toBe(accidental);
    expect(merge.local).toBe(merge.remote);
    expect(read(merge.local)).toEqual(mark(51, 3));
  });

  test("sam czas idzie do sieci dopiero, gdy uzbiera się kilka minut", () => {
    const base = mark(1, 3);
    expect(reconcile(save(1, 3, MINUTE), save(1, 3), base)).toEqual(nothing);
    const later = save(1, 3, 5 * MINUTE);
    expect(reconcile(later, save(1, 3), base)).toEqual({ ...nothing, remote: later });
    expect(reconcile(save(1, 3), later, base)).toEqual({ ...nothing, local: later });
  });
});
