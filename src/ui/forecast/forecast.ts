import type { Component } from "../component";
import { el, icon, setAttr, setText } from "../dom";
import "./forecast.css";
import { forecastText, type HungerLevel } from "./level";

const BOWL = '<path d="M3 12h18a9 9 0 0 1-18 0zM9 8c0-2 2-2 2-4M14 8c0-2 2-2 2-4"/>';
const HOURGLASS = '<path d="M6 3h12M6 21h12M7 3c0 5 10 13 10 18M17 3c0 5-10 13-10 18"/>';
const ALERT = '<path d="M12 3 2.5 20h19zM12 10v4M12 17v.1"/>';
const EMPTY_BOWL = '<path d="M3 12h18a9 9 0 0 1-18 0zM8 3l8 5M16 3 8 8"/>';
const ICONS: Record<HungerLevel, string> = {
  calm: BOWL,
  far: HOURGLASS,
  near: HOURGLASS,
  urgent: ALERT,
  hungry: EMPTY_BOWL,
};

/** Prognoza żywności: jedna lub dwie linijki z radą. */
export function createForecast(): Component {
  const picture = el("span", "forecast-icon");
  const title = el("strong", "num");
  const advice = el("span");
  // Odlicza co sekundę, więc czytnik ekranu słyszy tylko zmianę stopnia zagrożenia.
  const announcement = el("span", "sr-only");
  announcement.setAttribute("role", "status");
  const text = el("p", "forecast-text", title, " ", advice);
  const root = el("section", "forecast", picture, text, announcement);
  root.setAttribute("aria-label", "Prognoza żywności");
  let shown: HungerLevel | null = null;

  return {
    el: root,
    update(view) {
      const next = forecastText(view);
      setText(title, next.title);
      setText(advice, next.advice);
      if (next.level === shown) return;
      if (shown !== null) announcement.textContent = `${next.title} ${next.advice}`;
      shown = next.level;
      setAttr(root, "data-level", next.level);
      picture.replaceChildren(icon(ICONS[next.level]));
    },
  };
}
