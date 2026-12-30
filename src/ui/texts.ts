import type { ActionError } from "../game/actions";
import type { GameProblem } from "../app/types";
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
  unknownCastle: "Nie ma takiego zamku.",
  unknownItem: "Tej budowy nie ma już w kolejce.",
};

export const PROBLEMS: Record<GameProblem, string> = {
  unavailable: "Przeglądarka nie pozwala zapisać gry. Po zamknięciu strony postęp zniknie.",
  corrupted: "Zapis gry był uszkodzony. Jego kopia została odłożona, a gra ruszyła od nowa.",
  newerVersion: "Zapis pochodzi z nowszej wersji gry. Odśwież stronę. Do tego czasu nic się nie zapisuje.",
  clockBehind: "Zegar urządzenia jest cofnięty. Gra ruszy, gdy nadrobi różnicę. Sprawdź datę i godzinę.",
};
