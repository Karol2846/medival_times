export const RESOURCES = ["wood", "stone", "food", "gold"] as const;
export type Resource = (typeof RESOURCES)[number];
export type Amounts = Record<Resource, number>;

export const mapAmounts = (value: (resource: Resource) => number): Amounts =>
  Object.fromEntries(RESOURCES.map((r) => [r, value(r)])) as Amounts;

/** `keep` to budynek „Zamek”. Nazwa `Castle` oznacza całą osadę z budynkami i kolejką. */
export const BUILDING_TYPES = [
  "keep",
  "walls",
  "woodcutter",
  "quarry",
  "farm",
  "house",
  "storehouse",
] as const;
export type BuildingType = (typeof BUILDING_TYPES)[number];

/** Zamek i mury mają stałe miejsca, reszta stoi na numerowanych parcelach (od 0). */
export type Place = "keep" | "walls" | number;

export interface BuildTarget {
  place: Place;
  type: BuildingType;
}

export interface Building extends BuildTarget {
  level: number;
}

/** Jedna pozycja kolejki = jeden poziom w górę. Poziom i koszt ustala się dopiero przy starcie. */
export interface QueueItem extends BuildTarget {
  id: number;
}

export interface Construction extends QueueItem {
  /** Poziom po zakończeniu budowy. */
  level: number;
  startedAt: number;
  endsAt: number;
  /** Zapłacony koszt, potrzebny do zwrotu także po zmianie balansu. */
  paid: Amounts;
}

/** Trwające burzenie. Do jego końca budynek stoi i działa. */
export interface Demolition extends BuildTarget {
  /** Z tej samej puli co pozycje kolejki i budowy. */
  id: number;
  /** Poziom burzonego budynku. */
  level: number;
  startedAt: number;
  endsAt: number;
  /** Ile wróci po zakończeniu, ustalone przy starcie, żeby zmiana balansu tego nie ruszyła. */
  refund: Amounts;
}

export type PopulationTrend = "growing" | "shrinking";

export interface Castle {
  id: number;
  buildings: Building[];
  constructions: Construction[];
  demolitions: Demolition[];
  queue: QueueItem[];
  population: number;
  /** Najbliższa zmiana liczby mieszkańców; null, gdy liczba jest stabilna. */
  populationChange: { trend: PopulationTrend; at: number } | null;
}

export interface GameState {
  version: 2;
  /** Czas gry w ms od jej początku, niezależny od zegara urządzenia. */
  time: number;
  nextId: number;
  /** W jednostkach wewnętrznych, patrz `units.ts`. Wspólne dla wszystkich zamków. */
  resources: Amounts;
  hungry: boolean;
  castles: Castle[];
}

export type GameEvent = { time: number } & (
  | { kind: "buildStarted"; castleId: number; type: BuildingType; place: Place; level: number; paid: Amounts }
  | { kind: "buildFinished"; castleId: number; type: BuildingType; place: Place; level: number }
  | { kind: "demolished"; castleId: number; type: BuildingType; place: Place; level: number; refund: Amounts }
  | { kind: "storageFull"; resource: Resource }
  | { kind: "hungerStarted" }
  | { kind: "hungerEnded" }
);

export interface Outcome {
  state: GameState;
  events: GameEvent[];
}
