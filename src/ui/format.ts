import { DAY, HOUR, MINUTE, toItems } from "../game/units";

const number = new Intl.NumberFormat("pl-PL");

/** Pełna liczba sztuk, np. „12 345”. */
export const formatNumber = (items: number): string => number.format(items);

/** Jednostki wewnętrzne jako sztuki. */
export const formatUnits = (units: number): string => formatNumber(toItems(units));

/** Skrót na ciasne miejsca: „9850”, „12,3 tys.”, „1,2 mln”. Zaokrągla w dół, żeby nie obiecywać za dużo. */
export function formatShort(items: number): string {
  const short = (value: number) => number.format(Math.floor(value * 10) / 10);
  if (items < 10_000) return formatNumber(items);
  return items < 1_000_000 ? `${short(items / 1000)} tys.` : `${short(items / 1_000_000)} mln`;
}

/** Skrót kosztu. Zaokrągla w górę, żeby zapas wyglądający tak samo jak koszt zawsze na niego wystarczał. */
export function formatCost(items: number): string {
  if (items < 10_000) return formatNumber(items);
  const step = items < 1_000_000 ? 100 : 100_000;
  return formatShort(Math.ceil(items / step) * step);
}

/** Dwie największe jednostki: „2 d 5 godz.”, „3 godz. 10 min”, „4 min 20 s”, „15 s”. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const pair = (big: number, bigUnit: string, small: number, smallUnit: string) =>
    small > 0 ? `${big} ${bigUnit} ${small} ${smallUnit}` : `${big} ${bigUnit}`;
  const total = s * 1000;
  if (total >= DAY) return pair(Math.floor(total / DAY), "d", Math.floor((total % DAY) / HOUR), "godz.");
  if (total >= HOUR) return pair(Math.floor(total / HOUR), "godz.", Math.floor((total % HOUR) / MINUTE), "min");
  if (total >= MINUTE) return pair(Math.floor(total / MINUTE), "min", s % 60, "s");
  return `${s} s`;
}

/** Polska odmiana: plural(5, "poziom", "poziomy", "poziomów"). */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const tens = n % 100;
  const units = n % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? few : many;
}

/** Jaka część trwającej budowy albo burzenia już minęła, od 0 do 1. */
export const buildProgress = ({ startedAt, endsAt }: { startedAt: number; endsAt: number }, time: number): number =>
  Math.min(1, Math.max(0, (time - startedAt) / (endsAt - startedAt)));
