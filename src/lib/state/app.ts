import { writable, derived, get } from "svelte/store";
import type { TreeNode, ViewMode } from "./types";
import { fileKind } from "./types";

/** The root folder tree (null = standalone file mode, sidebar hidden). */
export const tree = writable<TreeNode | null>(null);

/** Currently selected file path (null = nothing selected). */
export const currentPath = writable<string | null>(null);

/** Raw markdown content of the current file. */
export const currentContent = writable<string>("");

/** Root folder path for display / mode detection. */
export const rootPath = writable<string | null>(null);

/** Preview-only (default) or split (edit + preview). */
export const viewMode = writable<ViewMode>("preview");

/** Status bar message (errors / info). */
export const status = writable<string>("");

/** True when the editor has unsaved changes. */
export const dirty = writable<boolean>(false);

/** Set when the current file could not be read (e.g. binary content); the
 *  preview shows a friendly placeholder instead of raw content. */
export const loadError = writable<string | null>(null);

/** Whether we are in standalone-file mode (no folder). */
export const standalone = derived([rootPath, tree], ([$root, $tree]) => {
  return $root === null || $tree === null;
});

/** Whether the current file should be rendered as Markdown (vs plain text). */
export const isMarkdown = derived(currentPath, ($p) => fileKind($p) === "markdown");

// ---- Unsaved-edit guard ----

/** Returns true if navigation may proceed (no unsaved edits, or user agreed
 *  to discard them). */
export function confirmDiscard(): boolean {
  if (!get(dirty)) return true;
  const ok = window.confirm("Discard unsaved changes to this file?");
  if (ok) dirty.set(false);
  return ok;
}

// ---- Directory expansion state (single source of truth for the tree UI) ----

/** Paths of directories currently expanded in the sidebar tree. */
export const expandedDirs = writable<Set<string>>(new Set());

export function toggleDir(path: string) {
  expandedDirs.update((s) => {
    const next = new Set(s);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  });
}

function normSlash(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "");
}

/** Expand every ancestor directory of `filePath` under the current root so the
 *  active file's row is visible in the tree (VS Code style reveal). */
export function revealInTree(filePath: string) {
  const root = get(rootPath);
  if (!root) return;
  const rootN = normSlash(root);
  const fileN = normSlash(filePath);
  if (!fileN.toLowerCase().startsWith(rootN.toLowerCase())) return;
  // Original-separator prefix for each ancestor: rebuild from the real path so
  // stored expansion keys match TreeNode.path exactly (which uses OS slashes).
  const sep = filePath.includes("\\") ? "\\" : "/";
  const relParts = fileN.slice(rootN.length).split("/").filter(Boolean);
  relParts.pop(); // drop the file itself
  expandedDirs.update((s) => {
    const next = new Set(s);
    next.add(get(rootPath)!.replace(/[\\/]+$/, ""));
    let acc = filePath.slice(0, rootN.length); // root prefix w/ original seps
    acc = acc.replace(/[\\/]+$/, "");
    for (const part of relParts) {
      acc = acc + sep + part;
      next.add(acc);
    }
    return next;
  });
}

/** Replace the subtree whose path matches `path` with `newNode` (used by lazy
 *  directory expansion). Triggers store reactivity with a new root reference. */
export function replaceNode(path: string, newNode: TreeNode) {
  tree.update((root) => {
    if (!root) return root;
    if (root.path === path) return newNode;
    const walk = (node: TreeNode): boolean => {
      for (let i = 0; i < node.children.length; i++) {
        if (node.children[i].path === path) {
          node.children[i] = newNode;
          return true;
        }
        if (node.children[i].kind === "dir" && walk(node.children[i])) return true;
      }
      return false;
    };
    walk(root);
    return { ...root };
  });
}

// ---- Scroll position memory (restored on back/forward only) ----

const scrollPositions = new Map<string, number>();
let restoreScrollNext = false;

export function saveScrollPosition(path: string | null, y: number) {
  if (path) scrollPositions.set(path, y);
}

/** Consumed by the preview after rendering: returns the scroll offset to
 *  restore (only right after a back/forward navigation), else null. */
export function takeScrollRestore(path: string | null): number | null {
  const doRestore = restoreScrollNext;
  restoreScrollNext = false;
  if (!doRestore || !path) return null;
  return scrollPositions.get(path) ?? null;
}

// ---- Pending anchor (scroll to #heading after cross-file navigation) ----

let pendingAnchor: string | null = null;

export function setPendingAnchor(slug: string | null) {
  pendingAnchor = slug;
}

export function takePendingAnchor(): string | null {
  const a = pendingAnchor;
  pendingAnchor = null;
  return a;
}

// ---- Tabs ----

/** Paths of files open as tabs, in strip order. The active tab is whichever
 *  equals currentPath. Any navigation ensures a tab exists for its target. */
export const openTabs = writable<string[]>([]);

currentPath.subscribe((p) => {
  if (!p) return;
  openTabs.update((tabs) => (tabs.includes(p) ? tabs : [...tabs, p]));
});

/** Close a tab. Closing the active tab activates its right neighbor (or the
 *  left one, or none — welcome screen). Guarded by the unsaved-edits check. */
export function closeTab(path: string) {
  const tabs = get(openTabs);
  const idx = tabs.indexOf(path);
  if (idx < 0) return;
  if (path === get(currentPath)) {
    if (!confirmDiscard()) return;
    const next = tabs[idx + 1] ?? tabs[idx - 1] ?? null;
    openTabs.set(tabs.filter((t) => t !== path));
    navigateTo(next);
  } else {
    openTabs.set(tabs.filter((t) => t !== path));
  }
}

/** Cycle the active tab by delta (±1), wrapping around. */
export function cycleTab(delta: number) {
  const tabs = get(openTabs);
  if (tabs.length < 2) return;
  const cur = get(currentPath);
  const idx = Math.max(0, tabs.indexOf(cur ?? ""));
  const next = tabs[(idx + delta + tabs.length) % tabs.length];
  if (next !== cur) navigateTo(next);
}

/** Clear all tabs (used when opening a new folder/file context). */
export function resetTabs() {
  openTabs.set([]);
}

// ---- Document outline (headings of the rendered document) ----

export interface OutlineEntry {
  level: number;
  text: string;
  slug: string;
}

/** Headings of the currently rendered document (set by the preview). */
export const outline = writable<OutlineEntry[]>([]);

/** Slug of the heading the viewport is currently inside (scroll spy). */
export const activeSlug = writable<string | null>(null);

// ---- Navigation history (back/forward, browser-style) ----

/** Back stack: previously-viewed paths, oldest first (top of stack = end). */
const history: Array<string | null> = [];
/** Forward stack: pages we went "back" past, nearest first at the end. */
const forward: Array<string | null> = [];
/** When true, a path change came from back/forward and must not be re-pushed. */
let suppressPush = false;

function syncHistoryStores() {
  canGoBack.set(history.length > 0);
  canGoForward.set(forward.length > 0);
  // expose a most-recent-first copy for the back menu
  historyList.set([...history].reverse());
}

function readCurrent(): string | null {
  return get(currentPath);
}

/** Navigate to a file path, recording the previous location in history. */
export function navigateTo(path: string | null) {
  const cur = readCurrent();
  if (path === cur) return; // no-op
  if (!confirmDiscard()) return;
  if (suppressPush) {
    suppressPush = false;
  } else {
    history.push(cur);
    forward.length = 0; // a fresh navigation clears the forward stack
  }
  syncHistoryStores();
  currentPath.set(path);
}

/** Go back to the previous document. No-op if history is empty. */
export function goBack() {
  if (history.length === 0) return;
  if (!confirmDiscard()) return;
  const prev = history.pop()!;
  forward.push(readCurrent());
  syncHistoryStores();
  suppressPush = true;
  restoreScrollNext = true;
  currentPath.set(prev);
}

/** Go forward again after going back. No-op if forward stack is empty. */
export function goForward() {
  if (forward.length === 0) return;
  if (!confirmDiscard()) return;
  const next = forward.pop()!;
  history.push(readCurrent());
  syncHistoryStores();
  suppressPush = true;
  restoreScrollNext = true;
  currentPath.set(next);
}

/** Jump back to a specific entry in the back history. `index` is 0-based into
 *  the most-recent-first `historyList` (0 = most recent, the same as goBack()).
 *  Entries jumped past move onto the forward stack (browser semantics). */
export function goBackTo(index: number) {
  if (index < 0 || index >= history.length) return;
  if (!confirmDiscard()) return;
  // history is oldest-first; the most-recent-first index `i` maps to
  // history[history.length - 1 - i].
  const histIdx = history.length - 1 - index;
  const target = history[histIdx]!;
  // Entries newer than the target (and the current page) become "forward".
  // forward.pop() must yield the page immediately after the target, so the
  // farthest page (current) goes in first and the nearest one last.
  const skipped = history.splice(histIdx);
  skipped.shift(); // drop the target itself
  forward.push(readCurrent());
  forward.push(...skipped.reverse());
  syncHistoryStores();
  suppressPush = true;
  restoreScrollNext = true;
  currentPath.set(target);
}

/** Clear navigation history (used when opening a new folder/file context). */
export function resetHistory() {
  history.length = 0;
  forward.length = 0;
  scrollPositions.clear();
  syncHistoryStores();
}

/** Whether there is a previous document to go back to. */
export const canGoBack = writable<boolean>(false);

/** Whether there is a next document to go forward to. */
export const canGoForward = writable<boolean>(false);

/** Back-history entries, most-recent-first (for the right-click menu). */
export const historyList = writable<Array<string | null>>([]);
