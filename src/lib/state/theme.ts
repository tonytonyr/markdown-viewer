import { writable } from "svelte/store";
import type { Theme } from "./types";

const THEME_KEY = "mdv.theme";

function initialTheme(): Theme {
  if (typeof localStorage !== "undefined") {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  }
  return "dark"; // dark is the default per design
}

function createThemeStore() {
  const { subscribe, set } = writable<Theme>(initialTheme());

  function apply(theme: Theme) {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
    }
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_KEY, theme);
    }
  }

  // apply on first load
  apply(initialTheme());

  return {
    subscribe,
    set(theme: Theme) {
      apply(theme);
      set(theme);
    },
    toggle() {
      let current: Theme = "dark";
      const unsub = subscribe((t) => (current = t));
      unsub();
      const next: Theme = current === "dark" ? "light" : "dark";
      apply(next);
      set(next);
    },
  };
}

export const theme = createThemeStore();