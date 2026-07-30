import { writable } from "svelte/store";

/** Small helper: a writable store persisted to localStorage as JSON. */
function persisted<T>(key: string, initial: T, validate?: (v: unknown) => v is T) {
  let value = initial;
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (!validate || validate(parsed)) value = parsed as T;
      }
    } catch {
      // corrupted entry — fall back to the default
    }
  }
  const store = writable<T>(value);
  store.subscribe((v) => {
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        // storage unavailable — prefs just won't persist
      }
    }
  });
  return store;
}

// ---- Zoom (content scale) ----

export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 2.0;
const ZOOM_STEP = 0.1;

export const zoom = persisted<number>(
  "mdv.zoom",
  1,
  (v): v is number => typeof v === "number" && v >= ZOOM_MIN && v <= ZOOM_MAX
);

export function zoomIn() {
  zoom.update((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 10) / 10));
}
export function zoomOut() {
  zoom.update((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 10) / 10));
}
export function zoomReset() {
  zoom.set(1);
}

// ---- Layout prefs ----

export const sidebarWidthPref = persisted<number>(
  "mdv.sidebarWidth",
  260,
  (v): v is number => typeof v === "number" && v >= 160 && v <= 560
);

export const sidebarCollapsedPref = persisted<boolean>(
  "mdv.sidebarCollapsed",
  false,
  (v): v is boolean => typeof v === "boolean"
);

export const outlineOpenPref = persisted<boolean>(
  "mdv.outlineOpen",
  false,
  (v): v is boolean => typeof v === "boolean"
);
