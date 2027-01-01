import type { Session } from "../game/clock";
import type { Report } from "../game/report";
import { BUILDING_TYPES, RESOURCES, type BuildingType, type GameState, type Resource } from "../game/types";

/**
 * Miejsce na jeden zapis gry. Każda metoda może rzucić wyjątkiem, gdy magazyn nie działa.
 *
 * Metody są synchroniczne, bo akcja gracza od razu zwraca wynik. Zapis online działa za tą samą
 * granicą: `sync.ts` wysyła go w tle po `write`, a nowszy z innego urządzenia zgłasza przez `onChange`.
 */
export interface SaveStore {
  read(): string | null;
  write(text: string): void;
  /** Odkłada uszkodzony zapis obok, nie ruszając wcześniejszych kopii. */
  backup(text: string): void;
  /** Zapis zmienił ktoś inny: druga karta albo inne urządzenie. */
  onChange(listener: () => void): void;
  /**
   * Sprawdza, co jest w sieci, i woła `done`, gdy `read` już to uwzględnia, a bez odpowiedzi po kilku sekundach.
   * Brak metody: nie ma na co czekać.
   */
  refresh?(done: () => void): void;
  /** Zapis się udał, ale postęp żyje tylko do zamknięcia strony. */
  isLosing?(): boolean;
  /** Gra z innego urządzenia czeka, bo tej nie da się odłożyć do kopii. */
  isNotKept?(): boolean;
}

export interface Save {
  /** Zegar urządzenia przy rozpoczęciu tej gry. Rozróżnia gry, bo każda nowa liczy rewizje od początku. */
  startedAt: number;
  /** Rośnie przy zmianach, których nie da się odtworzyć z upływu czasu (akcje, raport). */
  revision: number;
  /** Ile decyzji podjął gracz. W odróżnieniu od rewizji nie rośnie od samego raportu. */
  decisions: number;
  /**
   * Zegar urządzenia przy ostatniej decyzji, a przed pierwszą przy rozpoczęciu gry. 0: nieznany. Dwa urządzenia
   * mogą naraz dojść do tej samej rewizji różnymi decyzjami i tylko po tym widać, że to nie ten sam zapis.
   */
  decidedAt: number;
  session: Session;
  /** Niezamknięty raport, żeby przetrwał odświeżenie strony. */
  report: Report | null;
}

export type Loaded =
  | { kind: "none" }
  | { kind: "ok"; save: Save }
  | { kind: "corrupted"; text: string }
  | { kind: "newerVersion" }
  | { kind: "unavailable" };

const FORMAT = 1;
const STATE_VERSION: GameState["version"] = 2;

/** Klucz: wersja stanu, z której migracja podnosi o jeden. */
const MIGRATIONS: Record<number, (state: Record<string, unknown>) => Record<string, unknown>> = {
  // 2: burzenie budynków.
  1: (state) => ({
    ...state,
    version: 2,
    castles: Array.isArray(state.castles)
      ? state.castles.map((castle: unknown) => (isRecord(castle) ? { ...castle, demolitions: [] } : castle))
      : state.castles,
  }),
};

export const encodeSave = (save: Save): string => JSON.stringify({ format: FORMAT, ...save });

export function loadSave(store: SaveStore): Loaded {
  let text: string | null;
  try {
    text = store.read();
  } catch {
    return { kind: "unavailable" };
  }
  return text === null ? { kind: "none" } : decodeSave(text);
}

export function decodeSave(text: string): Loaded {
  const corrupted: Loaded = { kind: "corrupted", text };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return corrupted;
  }
  if (!isRecord(raw) || !isInt(raw.format, 1)) return corrupted;
  if (raw.format > FORMAT) return { kind: "newerVersion" };
  const { startedAt, revision, session } = raw;
  // Raport sprzed wprowadzenia burzenia nie ma tego pola, a gracz nie może go przez to stracić.
  const report = isRecord(raw.report) ? { demolished: [], ...raw.report } : raw.report;
  if (!isInt(startedAt) || !isInt(revision, 1) || !isRecord(session) || !isInt(session.wallTime) || !isRecord(session.state)) {
    return corrupted;
  }

  // Starsze zapisy znały tylko rewizję, która liczyła też raporty.
  const decisions = isInt(raw.decisions) ? raw.decisions : revision;

  const decidedAt = isInt(raw.decidedAt) ? raw.decidedAt : 0;

  let state = session.state;
  if (!isInt(state.version)) return corrupted;
  if (state.version > STATE_VERSION) return { kind: "newerVersion" };
  for (let version = state.version; version < STATE_VERSION; version++) {
    const migrate = MIGRATIONS[version];
    if (!migrate) return corrupted;
    state = migrate(state);
  }
  if (!isGameState(state)) return corrupted;

  return {
    kind: "ok",
    // Zepsuty raport to nie powód, żeby odrzucić całą grę.
    save: {
      startedAt,
      revision,
      decisions,
      decidedAt,
      session: { wallTime: session.wallTime, state },
      report: isReport(report) ? report : null,
    },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min = 0): v is number => Number.isSafeInteger(v) && (v as number) >= min;
const isFiniteNumber = (v: unknown): v is number => Number.isFinite(v);
const isBuildingType = (v: unknown): v is BuildingType => BUILDING_TYPES.includes(v as BuildingType);
const isResource = (v: unknown): v is Resource => RESOURCES.includes(v as Resource);
const isListOf = (v: unknown, check: (item: Record<string, unknown>) => boolean): v is Record<string, unknown>[] =>
  Array.isArray(v) && v.every((item) => isRecord(item) && check(item));
const isUnique = (values: unknown[]): boolean => new Set(values).size === values.length;

const isAmounts = (v: unknown, min = 0): boolean =>
  isRecord(v) && RESOURCES.every((r) => isFiniteNumber(v[r]) && v[r] >= min);

const isTarget = ({ place, type }: Record<string, unknown>): boolean =>
  isBuildingType(type) && (type === "keep" || type === "walls" ? place === type : isInt(place));

const isPopulationChange = (v: unknown): boolean =>
  v === null || (isRecord(v) && (v.trend === "growing" || v.trend === "shrinking") && isInt(v.at));

function isGameState(state: unknown): state is GameState {
  if (!isRecord(state)) return false;
  const { version, time, nextId, resources, hungry, castles } = state;
  if (version !== STATE_VERSION || !isInt(time) || !isInt(nextId, 1)) return false;
  if (!isAmounts(resources) || typeof hungry !== "boolean") return false;
  const isId = (id: unknown) => isInt(id, 1) && id < nextId;

  const ids: unknown[] = [];
  const isCastle = ({ id, buildings, constructions, demolitions, queue, population, populationChange }: Record<string, unknown>) => {
    if (!isId(id) || !isInt(population) || !isPopulationChange(populationChange)) return false;
    if (!isListOf(buildings, (b) => isTarget(b) && isInt(b.level, 1))) return false;
    if (!isUnique(buildings.map((b) => b.place))) return false;
    if (!isListOf(queue, (q) => isTarget(q) && isId(q.id))) return false;
    const isConstruction = (c: Record<string, unknown>) =>
      isTarget(c) && isId(c.id) && isInt(c.level, 1) && isInt(c.startedAt) && isInt(c.endsAt) && isAmounts(c.paid);
    if (!isListOf(constructions, isConstruction)) return false;
    // Burzy się tylko stojący budynek na parceli, i to taki, którego nikt właśnie nie ulepsza.
    const isDemolition = (d: Record<string, unknown>) =>
      isInt(d.place) && isId(d.id) && isInt(d.startedAt) && isInt(d.endsAt) && isAmounts(d.refund) &&
      buildings.some((b) => b.place === d.place && b.type === d.type && b.level === d.level) &&
      !constructions.some((c) => c.place === d.place);
    if (!isListOf(demolitions, isDemolition) || !isUnique(demolitions.map((d) => d.place))) return false;
    ids.push(id, ...[...queue, ...constructions, ...demolitions].map((item) => item.id));
    return true;
  };
  return isListOf(castles, isCastle) && castles.length > 0 && isUnique(ids);
}

function isReport(report: unknown): report is Report {
  if (!isRecord(report)) return false;
  const isFinished = (e: Record<string, unknown>) =>
    e.kind === "buildFinished" && isInt(e.time) && isInt(e.castleId, 1) && isTarget(e) && isInt(e.level, 1);
  const isDemolished = (e: Record<string, unknown>) =>
    e.kind === "demolished" && isInt(e.time) && isInt(e.castleId, 1) && isTarget(e) && isInt(e.level, 1) && isAmounts(e.refund);
  return (
    [report.elapsed, report.populationBefore, report.populationAfter, report.hungerTime].every((v) => isInt(v)) &&
    isAmounts(report.gained, -Infinity) &&
    isAmounts(report.spent) &&
    isListOf(report.finished, isFinished) &&
    isListOf(report.demolished, isDemolished) &&
    isListOf(report.storageFull, (e) => isResource(e.resource) && isInt(e.time))
  );
}
