import { writable } from "svelte/store";

/** A recently opened folder or standalone file. */
export interface RecentEntry {
  path: string;
  kind: "folder" | "file";
  /** epoch ms of last open */
  ts: number;
}

const KEY = "mdv.recents";
const MAX = 8;

function load(): RecentEntry[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e) => e && typeof e.path === "string" && (e.kind === "folder" || e.kind === "file")
    );
  } catch {
    return [];
  }
}

function persist(entries: RecentEntry[]) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    // storage full/unavailable: recents just won't persist
  }
}

export const recents = writable<RecentEntry[]>(load());

/** Record an opened folder/file at the top of the recents list. */
export function addRecent(path: string, kind: "folder" | "file") {
  recents.update((list) => {
    const next = list.filter((e) => !(e.path === path && e.kind === kind));
    next.unshift({ path, kind, ts: Date.now() });
    if (next.length > MAX) next.length = MAX;
    persist(next);
    return next;
  });
}

/** Drop an entry (e.g. the folder no longer exists). */
export function removeRecent(path: string, kind: "folder" | "file") {
  recents.update((list) => {
    const next = list.filter((e) => !(e.path === path && e.kind === kind));
    persist(next);
    return next;
  });
}
