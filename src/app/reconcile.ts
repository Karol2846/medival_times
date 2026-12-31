import { MINUTE } from "../game/units";
import { decodeSave, type Loaded, type Save } from "./save";

/** Wskazuje konkretną decyzję gracza w konkretnej grze. Sam upływ czasu go nie zmienia. */
export interface Mark {
  startedAt: number;
  revision: number;
}

export interface Merge {
  /** Zapis, który ma trafić na to urządzenie; null, gdy lokalny jest aktualny. */
  local: string | null;
  /** Zapis, który ma trafić do sieci; null, gdy w sieci jest aktualny. */
  remote: string | null;
  /** Gra, która przegrała, choć były w niej zmiany gracza. Nie może zniknąć bez śladu. */
  lost: string | null;
}

export const markOf = ({ startedAt, revision }: Mark): Mark => ({ startedAt, revision });
export const sameMark = (a: Mark | null, b: Mark | null): boolean =>
  a?.startedAt === b?.startedAt && a?.revision === b?.revision;

/**
 * Sam upływ czasu da się doliczyć na każdym urządzeniu. Wysyłamy go rzadko, żeby drugie urządzenie
 * nie brało czasu spędzonego w grze za nieobecność, a dwa otwarte ekrany nie pisały na zmianę.
 */
export const TIME_PUSH_INTERVAL = 4 * MINUTE;

const KEEP: Merge = { local: null, remote: null, lost: null };

/**
 * Uzgadnia zapis z urządzenia z zapisem z sieci. `base` to ostatni zapis wspólny dla obu,
 * dzięki niemu wiadomo, która strona coś zmieniła. Gdy zmieniły obie, wygrywa ta z większą
 * liczbą decyzji gracza, a przy remisie sieć, bo jej stan mógł już zobaczyć inny ekran.
 */
export function reconcile(localText: string | null, remoteText: string | null, base: Mark | null): Merge {
  if (remoteText === null) return usable(read(localText)) ? { ...KEEP, remote: localText } : KEEP;
  if (localText === remoteText) return KEEP;
  const local = read(localText);
  const remote = read(remoteText);

  // Nowszej wersji gry nie wolno nadpisać, ani tu, ani tam.
  if (local.kind === "newerVersion") return KEEP;
  if (remote.kind === "newerVersion") return { ...KEEP, local: remoteText, lost: usable(local) ? localText : null };
  if (!usable(remote)) {
    return usable(local)
      ? { ...KEEP, remote: localText, lost: remoteText }
      : { ...KEEP, local: remoteText };
  }
  if (!usable(local)) return { ...KEEP, local: remoteText, lost: localText };

  const ours = local.save;
  const theirs = remote.save;
  if (sameMark(ours, theirs) && sameMark(base, theirs)) {
    // Te same decyzje: różni je tylko czas, który i tak da się doliczyć.
    const ahead = ours.session.state.time - theirs.session.state.time;
    if (ahead >= TIME_PUSH_INTERVAL) return { ...KEEP, remote: localText };
    return ahead < 0 ? { ...KEEP, local: remoteText } : KEEP;
  }
  if (sameMark(base, ours)) return takeRemote(ours, theirs, remoteText, null);
  // Druga gra powstaje tylko z konieczności: na nowym urządzeniu bez sieci albo po uszkodzeniu zapisu.
  if (ours.startedAt !== theirs.startedAt) return takeRemote(ours, theirs, remoteText, localText);
  if (sameMark(base, theirs)) return { ...KEEP, remote: localText };
  if (ours.revision > theirs.revision) return { ...KEEP, remote: localText, lost: remoteText };
  // Równe rewizje przy innej bazie to dwie różne decyzje podjęte niezależnie.
  // Sam powrót do gry podnosi rewizję o jeden (raport), więc taka różnica to zwykle żadna strata.
  const realLoss = base === null || ours.revision - base.revision > 1;
  return takeRemote(ours, theirs, remoteText, realLoss ? localText : null);
}

/**
 * Otwarta gra przyjmuje tylko zapis nowszy od swojego. Gdy zwycięzca z sieci na taki nie wygląda,
 * podbijamy mu numer i odsyłamy go, żeby wszystkie urządzenia miały ten sam.
 */
function takeRemote(ours: Save, theirs: Save, remoteText: string, lost: string | null): Merge {
  const newer =
    theirs.startedAt === ours.startedAt ? theirs.revision > ours.revision : theirs.startedAt > ours.startedAt;
  if (newer) return { local: remoteText, remote: null, lost };
  const mark: Mark =
    theirs.startedAt === ours.startedAt
      ? { startedAt: ours.startedAt, revision: ours.revision + 1 }
      : { startedAt: ours.startedAt + 1, revision: theirs.revision };
  const text = JSON.stringify({ ...(JSON.parse(remoteText) as object), ...mark });
  return { local: text, remote: text, lost };
}

const read = (text: string | null): Loaded => (text === null ? { kind: "none" } : decodeSave(text));
const usable = (loaded: Loaded): loaded is Extract<Loaded, { kind: "ok" }> => loaded.kind === "ok";
