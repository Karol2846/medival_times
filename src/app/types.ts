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
  /** Czas gry, w którym zacznie się głód; null, gdy nie grozi w horyzoncie prognozy. Gdy głód trwa: `state.time`. */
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
 * notKept: gra z innego urządzenia ma zastąpić tę, ale tej nie da się odłożyć do kopii;
 * corrupted: zapis był uszkodzony, jego kopia została odłożona i ruszyła nowa gra;
 * newerVersion: zapis pochodzi z nowszej wersji gry, więc nie wolno go nadpisać;
 * clockBehind: zegar urządzenia jest cofnięty, więc gra stoi, aż nadrobi.
 */
export type GameProblem = "unavailable" | "notKept" | "corrupted" | "newerVersion" | "clockBehind";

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
  /** Przesuwa sąsiednie pozycje kolejki przed `beforeId` (null: na koniec), a gdy się nie da, najbliżej, jak można. */
  move(itemIds: readonly number[], beforeId: number | null): ActionFeedback;
  /** Zaczyna burzyć budynek w tym miejscu. Przerywa to `cancel` z id burzenia. */
  demolish(place: Place): ActionFeedback;
  /** Usuwa pozycje kolejki, przerywa budowy albo burzenia. Podane razem to jedna decyzja. */
  cancel(itemIds: readonly number[]): ActionFeedback;
  dismissReport(): void;
  /**
   * Bieżąca gra jako tekst zapisu, razem z decyzjami, których przeglądarka nie przyjęła. Gdy w magazynie leży
   * nowsza gra albo zapis z nowszej wersji, to jego tekst. Niczego nie zmienia.
   */
  current(): string;
  /** Zastępuje grę wcześniejszą kopią zapisu. false: tekst nie jest zdrowym zapisem albo obecnej gry nie wolno nadpisać. */
  restore(text: string): boolean;
}

/** Miejsce na jeden tekst w przeglądarce. Obie metody mogą rzucić wyjątkiem. */
export interface TextSlot {
  read(): string | null;
  write(text: string): void;
}

/**
 * local: gra działa bez konta Claude i zapisuje się tylko na tym urządzeniu;
 * saving: zmiany są w drodze do sieci; saved: sieć ma wszystko;
 * offline: sieć nie odpowiada, próbujemy dalej;
 * notKept: jak w `GameProblem`, do sieci nic nie idzie;
 * unavailable: przeglądarka nie pozwala zapisywać na urządzeniu, a do sieci zapis też nie trafia.
 */
export type SyncStatus = "local" | "saving" | "saved" | "offline" | "notKept" | "unavailable";

/**
 * daily: zdrowy zapis sprzed kolejnego dnia gry; replaced: ustąpił zapisowi z innego urządzenia;
 * beforeRestore: gra sprzed przywrócenia kopii.
 */
export type CopyReason = "daily" | "replaced" | "beforeRestore";

export interface SaveCopy {
  /** Zegar urządzenia przy odłożeniu kopii. */
  at: number;
  reason: CopyReason;
  text: string;
}

export type SaveFile = (filename: string, text: string) => Promise<"saved" | "declined" | "failed">;

/** notKept: obecnej gry nie udało się odłożyć do kopii, więc nic się nie zmieniło; failed: tej kopii nie da się przywrócić. */
export type RestoreResult = "restored" | "notKept" | "failed";

/** Wszystko, co gracz może zrobić ze swoim zapisem. */
export interface SaveCenter {
  status(): SyncStatus;
  /** Kopie z tego urządzenia, od najnowszej. */
  copies(): SaveCopy[];
  current(): string | null;
  /** Najpierw odkłada obecną grę do kopii. */
  restore(text: string): RestoreResult;
  /** null: w tym miejscu nie da się pobrać pliku. */
  download(): Promise<SaveFile | null>;
}
