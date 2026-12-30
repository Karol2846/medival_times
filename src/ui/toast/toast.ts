import type { Notify } from "../component";
import { el } from "../dom";
import { toastDuration } from "./duration";
import "./toast.css";

/** Komunikat nad grą, zawsze tylko najnowszy. Dotknięcie zamyka komunikat od razu, żeby odsłonić to, co pod nim. */
export function createToast(): { el: HTMLElement; notify: Notify } {
  const root = el("div", "toasts");
  root.setAttribute("role", "status");
  root.setAttribute("aria-live", "polite");
  root.setAttribute("aria-atomic", "false");
  const timers = new Map<Element, number>();

  const remove = (toast: Element) => {
    clearTimeout(timers.get(toast));
    timers.delete(toast);
    toast.remove();
  };

  return {
    el: root,
    notify(message) {
      for (const toast of [...root.children]) remove(toast);
      const toast = el("p", "toast", message);
      toast.addEventListener("click", () => remove(toast));
      root.append(toast);
      timers.set(toast, window.setTimeout(() => remove(toast), toastDuration(message)));
    },
  };
}
