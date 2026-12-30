import type { ActionError } from "../game/actions";
import type { GameConfig } from "../game/config";
import type { Report } from "../game/report";
import type { BuildingType, GameState, Place, QueueItem } from "../game/types";

/** Przewidywany przebieg budowy w czasie gry (ms). null: nie ruszy albo nie skończy się w horyzoncie prognozy. */
export interface PlannedBuild {
  /** Poziom po zakończeniu tej pozycji. */
  level: number;
  startsAt: number | null;
  endsAt: number | null;
}

/** Wszystko, co ekran potrzebuje do narysowania gry. Tylko do odczytu. */
export interface GameView {
  config: GameConfig;
  state: GameState;
  castleId: number;
  /** Czas gry, w którym zacznie się głód; null, gdy nie grozi w ciągu 14 dni. Gdy głód trwa: `state.time`. */
  hungerAt: number | null;
  /** Według id: trwające budowy i pozycje kolejki. */
  plan: ReadonlyMap<number, PlannedBuild>;
  /** Raport czekający na zamknięcie przez gracza. */
  report: Report | null;
  /** Problem, o którym gracz powinien wiedzieć. */
  problem: GameProblem | null;
}

/**
 * unavailable: przeglądarka nie pozwala zapisywać;
 * corrupted: zapis był uszkodzony, jego kopia została odłożona i ruszyła nowa gra;
 * newerVersion: zapis pochodzi z nowszej wersji gry, więc nie wolno go nadpisać;
 * clockBehind: zegar urządzenia jest cofnięty, więc gra stoi, aż nadrobi.
 */
export type GameProblem = "unavailable" | "corrupted" | "newerVersion" | "clockBehind";

export type ActionFeedback =
  /** `added`: ile poziomów weszło do kolejki (przy `enqueue` może być mniej niż proszono). */
  | { ok: true; added: number; dropped: QueueItem[] }
  | { ok: false; error: ActionError };

export interface GameController {
  readonly view: GameView;
  /** Woła `listener` po każdej zmianie widoku, także co sekundę z upływem czasu. Zwraca wypisanie się. */
  subscribe(listener: (view: GameView) => void): () => void;
  /** Dodaje do `count` poziomów naraz. Błąd tylko wtedy, gdy nie wszedł żaden. */
  enqueue(place: Place, type: BuildingType, count: number): ActionFeedback;
  /** Wszystkie pozycje kolejki w nowej kolejności. */
  reorderQueue(itemIds: readonly number[]): ActionFeedback;
  cancel(itemId: number): ActionFeedback;
  dismissReport(): void;
}
