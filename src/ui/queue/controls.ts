import { button, setAttr } from "../dom";
import type { Direction } from "./moves";

export const ICONS = {
  up: '<path d="M12 19V6M6 12l6-6 6 6"/>',
  down: '<path d="M12 5v13M6 12l6 6 6-6"/>',
  top: '<path d="M5 4h14M12 20V9M6 15l6-6 6 6"/>',
  remove: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
};
export type RowAction = Direction | "remove";
export type Action = RowAction | "toggle" | "interrupt";

export const ACTION_NAMES: Record<RowAction, string> = {
  up: "przesuń wyżej",
  down: "przesuń niżej",
  top: "przesuń na początek",
  remove: "usuń",
};

export function actionButton(action: Action, className: string, ...children: (Node | string)[]): HTMLButtonElement {
  const node = button(className, ...children);
  node.dataset.action = action;
  return node;
}

/** aria-disabled zamiast disabled: przycisk na końcu listy nie może zgubić focusu. */
export function setButton(node: HTMLElement, label: string, enabled = true): void {
  setAttr(node, "aria-label", label);
  setAttr(node, "aria-disabled", String(!enabled));
}

/** Wkłada pytanie do wiersza albo je z niego zabiera. */
export function showQuestion(parent: HTMLElement, question: HTMLElement | null): void {
  const current = parent.querySelector(":scope > .question");
  if (question && current !== question) parent.append(question);
  else if (!question) current?.remove();
}
