import { startBrowserGame } from "./app/browser";
import { mountApp } from "./ui/app";

const SLOW = 10_000;

const root = document.querySelector<HTMLDivElement>("#app");
if (root) void start(root);

async function start(root: HTMLDivElement): Promise<void> {
  const loading = root.querySelector<HTMLElement>(".app-loading");
  let slow = 0;
  const { controller, saves } = await startBrowserGame(() => {
    if (!loading) return;
    loading.textContent = "Wczytuję zapis gry…";
    loading.hidden = false;
    slow = window.setTimeout(() => {
      loading.textContent = "Nie mogę jeszcze połączyć się z zapisem online. Próbuję dalej. Sprawdź internet i odśwież stronę.";
    }, SLOW);
  });
  window.clearTimeout(slow);
  mountApp(root, controller, saves);
}
