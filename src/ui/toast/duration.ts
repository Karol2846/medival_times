const MIN = 4000;
const MAX = 12_000;

/** Jak długo wisi komunikat: tyle, żeby zdążyć przeczytać bez pośpiechu. */
export const toastDuration = (message: string): number =>
  Math.min(MAX, Math.max(MIN, 1500 + message.length * 75));
