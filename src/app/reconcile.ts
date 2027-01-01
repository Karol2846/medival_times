import { defaultConfig } from "../game/config";
import { decodeSave, type Loaded, type Save } from "./save";

/** Wskazuje konkretną decyzję gracza w konkretnej grze. Sam upływ czasu go nie zmienia. */
export interface Mark {
  startedAt: number;
  revision: number;
  decisions: number;
  decidedAt: number;
}

/** Ostatni zapis z sieci, który gra na tym urządzeniu już uwzględnia. */
export interface Base extends Mark {
  /** `startedAt` gry na urządzeniu, gdy zapis z sieci trwa w niej pod innym numerem. */
  continuedAs?: number;
  /** Zapis wysłany stąd, na który sieć jeszcze nie odpowiedziała: mógł dojść albo nie. */
  sent?: Mark;
}

export interface Merge {
  /** Zapis, który ma trafić na to urządzenie; null, gdy lokalny jest aktualny. */
  local: string | null;
  /** Zapis, który ma trafić do sieci; null, gdy w sieci jest aktualny. */
  remote: string | null;
  /** Gra, która przegrała, choć były w niej zmiany gracza. Nie może zniknąć bez śladu. */
  lost: string | null;
}

export const markOf = ({ startedAt, revision, decisions, decidedAt }: Mark): Mark => ({ startedAt, revision, decisions, decidedAt });
/** Starsza wersja gry gubi `decidedAt`, więc jego brak nie świadczy o różnicy. */
export const sameMark = (a: Mark | null, b: Mark | null): boolean =>
  a?.startedAt === b?.startedAt && a?.revision === b?.revision && (!a?.decidedAt || !b?.decidedAt || a.decidedAt === b.decidedAt);

/**
 * Sam upływ czasu da się doliczyć na każdym urządzeniu. Wysyłamy go rzadko, żeby drugie urządzenie
 * nie brało czasu spędzonego w grze za nieobecność, a dwa otwarte ekrany nie pisały na zmianę.
 * Musi być krótszy od nieobecności, po której gracz dostaje raport.
 */
export const TIME_PUSH_INTERVAL = 0.8 * defaultConfig.reportAfter;

const KEEP: Merge = { local: null, remote: null, lost: null };

/**
 * Uzgadnia zapis z urządzenia z zapisem z sieci. `base` to ostatni zapis z sieci,
 * który to urządzenie już zna. Dzięki niemu wiadomo, która strona coś zmieniła. Gdy zmieniły obie, wygrywa ta z większą
 * liczbą decyzji gracza, a przy remisie sieć, bo jej stan mógł już zobaczyć inny ekran.
 */
export function reconcile(localText: string | null, remoteText: string | null, known: Base | null): Merge {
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
      : { ...KEEP, local: remoteText, lost: localText };
  }
  if (!usable(local)) return { ...KEEP, local: remoteText, lost: localText };

  const ours = local.save;
  const theirs = remote.save;
  // Tu brak `decidedAt` musi się zgadzać: lepiej odłożyć zbędną kopię, niż wziąć cudzy zapis za własny.
  const landed = known?.sent && sameMark(known.sent, theirs) && known.sent.decidedAt === theirs.decidedAt;
  const base: Base | null = landed ? known.sent! : known;
  if (sameMark(ours, theirs) && sameMark(base, theirs)) {
    // Te same decyzje: różni je tylko czas, który i tak da się doliczyć.
    const ahead = ours.session.state.time - theirs.session.state.time;
    if (ahead >= TIME_PUSH_INTERVAL) return { ...KEEP, remote: localText };
    return ahead < 0 ? { ...KEEP, local: remoteText } : KEEP;
  }
  // Dalszy ciąg gry nie cofa ani rewizji, ani decyzji. Cofnięty zapis albo inny
  // o tym samym numerze wysłało urządzenie, które się spóźniło.
  const isLate = (known: Mark | null) =>
    known?.startedAt === theirs.startedAt && (theirs.revision <= known.revision || theirs.decisions < known.decisions);
  const decidedSinceBase = (save: Save) => save.decisions > (base?.startedAt === save.startedAt ? base.decisions : 0);
  if (sameMark(base, ours)) {
    const sameGame = ours.startedAt === theirs.startedAt;
    // Inna gra to nie dalszy ciąg naszej. Mogła powstać od nowa po uszkodzeniu zapisu w sieci.
    if (!isLate(ours)) return takeRemote(ours, theirs, remoteText, !sameGame && ours.decisions > 0 ? localText : null);
    if (theirs.decisions > ours.decisions) return takeRemote(ours, theirs, remoteText, ours.decisions > 0 ? localText : null);
    return takeLocal(ours, theirs, localText!, theirs.decisions > 0 ? remoteText : null);
  }
  const isBase = sameMark(base, theirs);
  if (isBase && base?.continuedAs === ours.startedAt) return { ...KEEP, remote: localText };
  // Druga gra powstaje tylko z konieczności: na nowym urządzeniu bez sieci albo po uszkodzeniu zapisu.
  if (ours.startedAt !== theirs.startedAt) return takeRemote(ours, theirs, remoteText, ours.decisions > 0 ? localText : null);
  if (isBase) {
    // Niższa rewizja od znanej znaczy, że urządzenie zgubiło nowsze zapisy, więc jego gra jest przestarzała.
    return ours.revision > theirs.revision ? { ...KEEP, remote: localText } : takeRemote(ours, theirs, remoteText, localText);
  }

  if (ours.decisions > theirs.decisions) {
    const lost = decidedSinceBase(theirs) || (isLate(base) && theirs.decisions > 0);
    return takeLocal(ours, theirs, localText!, lost ? remoteText : null);
  }
  // Spóźniony zapis nie zna decyzji, które już stąd wyszły, chyba że ostatnia jest w obu ta sama.
  const sameDecision = ours.decisions === theirs.decisions && ours.decidedAt > 0 && ours.decidedAt === theirs.decidedAt;
  const lost = decidedSinceBase(ours) || (isLate(base) && ours.decisions > 0 && !sameDecision);
  return takeRemote(ours, theirs, remoteText, lost ? localText : null);
}

/**
 * Otwarta gra przyjmuje tylko zapis nowszy od swojego. Gdy zwycięzca na taki nie wygląda,
 * podbijamy mu numer i zapisujemy go po obu stronach, żeby wszystkie urządzenia miały ten sam.
 */
function takeRemote(ours: Save, theirs: Save, remoteText: string, lost: string | null): Merge {
  const sameGame = theirs.startedAt === ours.startedAt;
  if (sameGame ? theirs.revision > ours.revision : theirs.startedAt > ours.startedAt) {
    return { local: remoteText, remote: null, lost };
  }
  const text = sameGame
    ? withMark(remoteText, { ...markOf(theirs), revision: ours.revision + 1 })
    : withMark(remoteText, { ...markOf(theirs), startedAt: ours.startedAt + 1 });
  return { local: text, remote: text, lost };
}

function takeLocal(ours: Save, theirs: Save, localText: string, lost: string | null): Merge {
  if (ours.revision > theirs.revision) return { local: null, remote: localText, lost };
  const text = withMark(localText, { ...markOf(ours), revision: theirs.revision + 1 });
  return { local: text, remote: text, lost };
}

const withMark = (text: string, mark: Mark): string => JSON.stringify({ ...(JSON.parse(text) as object), ...mark });

const read = (text: string | null): Loaded => (text === null ? { kind: "none" } : decodeSave(text));
const usable = (loaded: Loaded): loaded is Extract<Loaded, { kind: "ok" }> => loaded.kind === "ok";
