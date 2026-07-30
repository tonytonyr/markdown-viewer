import { derived, readable, writable, get } from "svelte/store";
import type { Theme } from "./types";

/** User preference: explicit theme or follow the OS. */
export type ThemePref = Theme | "system";

const THEME_KEY = "mdv.theme";

function loadPref(): ThemePref {
  if (typeof localStorage !== "undefined") {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  }
  return "dark"; // dark is the default per design
}

/** The user's chosen preference (light / dark / system). */
export const themePref = writable<ThemePref>(loadPref());

/** Whether the OS currently prefers dark (live-updates on change). */
const systemDark = readable<boolean>(true, (set) => {
  if (typeof window === "undefined" || !window.matchMedia) return;
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  set(mql.matches);
  const onChange = (e: MediaQueryListEvent) => set(e.matches);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
});

/** The effective theme actually applied ("light" | "dark"). */
export const theme = derived([themePref, systemDark], ([$pref, $dark]): Theme => {
  return $pref === "system" ? ($dark ? "dark" : "light") : $pref;
});

// Apply the effective theme to the document and persist the preference.
theme.subscribe((t) => {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", t);
  }
});
themePref.subscribe((p) => {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(THEME_KEY, p);
  }
});

/** Cycle light → dark → system → light. */
export function cycleTheme() {
  const order: ThemePref[] = ["light", "dark", "system"];
  const cur = get(themePref);
  themePref.set(order[(order.indexOf(cur) + 1) % order.length]);
}
