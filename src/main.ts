import { startBrowserGame } from "./app/browser";
import { mountApp } from "./ui/app";

const root = document.querySelector<HTMLDivElement>("#app");
if (root) mountApp(root, startBrowserGame());
