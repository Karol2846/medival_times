/**
 * Surowce trzymamy jako liczby całkowite: 1 sztuka = 3 600 000 jednostek.
 * Produkcja „n na godzinę” to wtedy dokładnie n jednostek na ms, bez błędów zaokrągleń,
 * więc wynik nie zależy od tego, na ile kawałków podzielono czas.
 */
export const HOUR = 3_600_000;
export const MINUTE = 60_000;
export const DAY = 24 * HOUR;
const UNITS_PER_ITEM = HOUR;

export const toUnits = (items: number): number => Math.round(items * UNITS_PER_ITEM);
/** Pełne sztuki, do pokazania graczowi. */
export const toItems = (units: number): number => Math.floor(units / UNITS_PER_ITEM);
