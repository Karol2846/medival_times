import type { GameView } from "../app/types";

/**
 * Część ekranu. `update` przychodzi co sekundę, więc zmienia tylko to, co się zmieniło:
 * podmiana całego DOM gubiłaby focus, przewinięcie i dotknięcia w trakcie.
 */
export interface Component {
  el: HTMLElement;
  update(view: GameView): void;
}

/** Krótki komunikat dla gracza nad grą. */
export type Notify = (message: string) => void;
