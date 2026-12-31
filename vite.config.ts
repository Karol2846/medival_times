import { defineConfig } from "vite";

// Strona w Claude nie leży w katalogu głównym domeny, więc pliki muszą mieć ścieżki względne.
export default defineConfig({ base: "./" });
