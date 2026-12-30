import type { Resource } from "../game/types";
import type { SceneArt } from "./art/types";
import "./dom.css";
import { RESOURCE_NAMES } from "./texts";

/** Tworzy element z klasą i zawartością. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** Zmienia tekst tylko wtedy, gdy jest inny, bo `update` przychodzi co sekundę. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function setAttr(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

/** Ustawia dzieci w podanej kolejności, ruszając tylko te, które stoją gdzie indziej. */
export function syncChildren(parent: HTMLElement, wanted: readonly HTMLElement[]): void {
  const keep = new Set<Element>(wanted);
  for (const child of [...parent.children]) if (!keep.has(child)) child.remove();
  wanted.forEach((node, i) => {
    if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null);
  });
}

/** Ikona 24 x 24 rysowana linią, dla czytników niewidoczna. */
export function icon(paths: string, className = "icon"): HTMLElement {
  const node = el("span", className);
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return node;
}

const shown = new WeakMap<Element, string>();

/**
 * Podmienia zawartość tylko wtedy, gdy się zmieniła. Ekran odświeża się co sekundę,
 * a zbędna podmiana psuje zaznaczenie tekstu i czytniki ekranu. `html` pochodzi wyłącznie z kodu gry.
 */
export function setHtml(el: Element, html: string): void {
  if (shown.get(el) === html) return;
  shown.set(el, html);
  el.innerHTML = html;
}

export const iconSvg = (art: SceneArt, resource: Resource): string =>
  `<svg class="res-icon" viewBox="0 0 24 24" aria-hidden="true">${art.resourceIcon(resource)}</svg>` +
  `<span class="sr-only">${RESOURCE_NAMES[resource]}: </span>`;
