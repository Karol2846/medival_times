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

export function button(className: string, ...children: (Node | string)[]): HTMLButtonElement {
  const node = el("button", className, ...children);
  node.type = "button";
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

/** Tworzy brakujące wiersze, usuwa zbędne i ustawia kolejność, nie ruszając pozostałych. */
export function syncRows<Item, Row extends { el: HTMLElement }>(
  rows: Map<number, Row>,
  parent: HTMLElement,
  items: readonly Item[],
  keyOf: (item: Item) => number,
  create: () => Row,
  update: (row: Row, item: Item) => void,
): void {
  const keys = new Set(items.map(keyOf));
  for (const key of [...rows.keys()]) if (!keys.has(key)) rows.delete(key);
  const wanted = items.map((item) => {
    const key = keyOf(item);
    let row = rows.get(key);
    if (!row) rows.set(key, (row = create()));
    setAttr(row.el, "data-key", String(key));
    update(row, item);
    return row.el;
  });
  syncChildren(parent, wanted);
}

/** Przewija tak, żeby przycisk został pod palcem: drugie dotknięcie ma trafić w ten sam budynek. */
export function keepUnderFinger(button: HTMLElement, top: number): void {
  let scroller: Element | null = button.parentElement;
  while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) {
    scroller = scroller.parentElement;
  }
  (scroller ?? document.scrollingElement)?.scrollBy(0, button.getBoundingClientRect().top - top);
  button.scrollIntoView({ block: "nearest" });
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

/** Ikona surowca stojąca obok jego widocznej nazwy, dla czytników niewidoczna. */
export function resourcePicture(art: SceneArt, resource: Resource, className: string): HTMLElement {
  const node = el("span", className);
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = `<svg viewBox="0 0 24 24">${art.resourceIcon(resource)}</svg>`;
  return node;
}
