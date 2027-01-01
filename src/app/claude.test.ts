import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { connectRemote, type Platform } from "./claude";
import { RETRY_DELAY } from "./sync";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Mode = "works" | "failsAtOnce" | "throws";

/** Baza w Claude, której nasłuchiwanie da się zepsuć. Jak prawdziwa, po zapisaniu się od razu podaje bieżący zapis. */
function fakeDb() {
  const active = new Set<() => void>();
  const db = {
    text: "pierwszy",
    mode: "works" as Mode,
    /** Ile razy gra próbowała nasłuchiwać. */
    attempts: 0,
    active,
    /** Zgłoszenie błędu ostatniego nasłuchiwania. Od tej chwili milczy, ale znika dopiero po wypisaniu. */
    fail: () => {},
    change(text: string) {
      db.text = text;
      for (const emit of [...active]) emit();
    },
  };
  const snapshot = (fromCache = false) => ({
    exists: true,
    data: () => ({ text: db.text }),
    metadata: { fromCache, hasPendingWrites: false },
  });
  const doc = {
    get: async () => snapshot(),
    set: async () => {},
    onSnapshot(next: (found: ReturnType<typeof snapshot>) => void, error: (e: unknown) => void) {
      db.attempts += 1;
      if (db.mode === "throws") throw new Error("unavailable");
      let dead = false;
      const emit = () => void (dead || next(snapshot()));
      active.add(emit);
      db.fail = () => {
        dead = true;
        error(new Error("unavailable"));
      };
      if (db.mode === "failsAtOnce") db.fail();
      else {
        next(snapshot(true));
        emit();
      }
      return () => void active.delete(emit);
    },
  };
  const capabilities = { db: { doc: () => doc }, user: { id: async () => "gracz" } };
  const platform = { use: async (name: "db" | "user") => capabilities[name] } as unknown as Platform;
  return Object.assign(db, { platform });
}

/** Gra, która zapamiętuje zapis z chwili każdego powiadomienia. */
async function listening(db: ReturnType<typeof fakeDb>) {
  const seen: string[] = [];
  (await connectRemote(db.platform)).onChange(() => void seen.push(db.text));
  return seen;
}

describe("nasłuchiwanie zapisu online", () => {
  test("po błędzie gra nasłuchuje od nowa i nadrabia zmiany z przerwy", async () => {
    const db = fakeDb();
    const seen = await listening(db);
    db.fail();
    db.change("z przerwy");
    expect(seen).toEqual(["pierwszy"]);
    vi.advanceTimersByTime(RETRY_DELAY);
    expect(seen).toEqual(["pierwszy", "z przerwy"]);
    db.change("po przerwie");
    expect(seen).toEqual(["pierwszy", "z przerwy", "po przerwie"]);
  });

  test.each<Mode>(["failsAtOnce", "throws"])("ponawia w stałych odstępach aż do skutku (%s)", async (mode) => {
    const db = fakeDb();
    db.mode = mode;
    const seen = await listening(db);
    expect(db.attempts).toBe(1);
    vi.advanceTimersByTime(RETRY_DELAY - 1);
    expect(db.attempts).toBe(1);
    vi.advanceTimersByTime(1 + RETRY_DELAY * 2);
    expect(db.attempts).toBe(4);
    expect(db.active.size).toBe(0);
    db.mode = "works";
    vi.advanceTimersByTime(RETRY_DELAY * 5);
    expect(db.attempts).toBe(5);
    expect(db.active.size).toBe(1);
    expect(seen).toEqual(["pierwszy"]);
  });

  test("błąd zgłoszony dwa razy daje jedno nasłuchiwanie", async () => {
    const db = fakeDb();
    await listening(db);
    const fail = db.fail;
    fail();
    fail();
    expect(db.active.size).toBe(0);
    vi.advanceTimersByTime(RETRY_DELAY);
    // Spóźnione zgłoszenie ze starego nasłuchiwania nie rusza nowego.
    fail();
    vi.advanceTimersByTime(RETRY_DELAY * 3);
    expect(db.attempts).toBe(2);
    expect(db.active.size).toBe(1);
  });
});
