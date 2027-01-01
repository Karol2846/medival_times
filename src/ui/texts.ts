import type { ActionError } from "../game/actions";
import type { CopyReason, GameProblem, SyncStatus } from "../app/types";
import type { BuildingType, Resource } from "../game/types";

export const RESOURCE_NAMES: Record<Resource, string> = {
  wood: "Drewno",
  stone: "Kamień",
  food: "Żywność",
  gold: "Złoto",
};

export const BUILDING_NAMES: Record<BuildingType, string> = {
  keep: "Zamek",
  walls: "Mury",
  woodcutter: "Chata drwala",
  quarry: "Kamieniarz",
  farm: "Farma",
  house: "Dom",
  storehouse: "Magazyn",
};

export const ACTION_ERRORS: Record<ActionError, string> = {
  wrongPlace: "Tego budynku nie da się tu postawić.",
  plotLocked: "Ta parcela jest jeszcze zamknięta. Odblokują ją wyższe mury.",
  plotOccupied: "Na tej parceli stoi już inny budynek.",
  maxLevel: "To już najwyższy poziom.",
  keepTooLow: "Najpierw podnieś poziom Zamku.",
  nothingToDemolish: "Nie ma tu już czego burzyć.",
  permanent: "Zamku i murów nie da się zburzyć.",
  alreadyDemolishing: "Ten budynek jest już burzony.",
  beingUpgraded: "Nie można zburzyć budynku w trakcie ulepszania. Najpierw przerwij jego budowę.",
  lastOfType: "Tego budynku nie można zburzyć, bo to ostatni taki. Bez niego zabrakłoby surowców.",
  unknownCastle: "Nie ma takiego zamku.",
  unknownItem: "Tej budowy nie ma już w kolejce.",
};

export const PROBLEMS: Record<GameProblem, string> = {
  unavailable: "Przeglądarka nie pozwala zapisać gry. Po zamknięciu strony postęp zniknie.",
  notKept:
    "Na innym urządzeniu jest inna gra, a tej nie da się odłożyć do kopii. Pobierz kopię zapisu do pliku i zwolnij miejsce w przeglądarce.",
  corrupted: "Zapis gry był uszkodzony. Gra ruszyła od nowa. Wcześniejszą kopię przywrócisz przyciskiem „Zapis gry” na dole.",
  newerVersion: "Zapis pochodzi z nowszej wersji gry. Odśwież stronę. Do tego czasu nic się nie zapisuje.",
  clockBehind: "Zegar urządzenia jest cofnięty. Gra ruszy, gdy nadrobi różnicę. Sprawdź datę i godzinę.",
};

export const SYNC_STATUS: Record<SyncStatus, string> = {
  local: "Zapis tylko na tym urządzeniu",
  saving: "Zapisuję online…",
  saved: "Zapisano online",
  offline: "Brak połączenia. Zapis czeka na tym urządzeniu",
  notKept: PROBLEMS.notKept,
  unavailable: PROBLEMS.unavailable,
};

/** Przy zapisie z nowszej wersji gra niczego nie zapisuje, cokolwiek mówi sieć. */
export const saveStatus = (status: SyncStatus, problem: GameProblem | null): string =>
  problem === "newerVersion" ? "Zapis wstrzymany. Odśwież stronę" : SYNC_STATUS[status];

export const COPY_REASONS: Record<CopyReason, string> = {
  daily: "Kopia dzienna",
  replaced: "Gra zastąpiona zapisem z innego urządzenia",
  beforeRestore: "Gra sprzed przywrócenia kopii",
};
