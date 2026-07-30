import { writable, derived } from "svelte/store";
import type { TreeNode, ViewMode } from "./types";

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

/** Whether we are in standalone-file mode (no folder). */
export const standalone = derived([rootPath, tree], ([$root, $tree]) => {
  return $root === null || $tree === null;
});

const MD_EXT = /\.(md|markdown)$/i;

/** Whether the current file should be rendered as Markdown (vs plain text). */
export const isMarkdown = derived(currentPath, ($p) => {
  if (!$p) return true; // empty/no file: render whatever (no content anyway)
  return MD_EXT.test($p);
});

// ---- Navigation history (for the Back button) ----

/** Stack of previously-viewed paths (excluding the current one). Most-recent
 *  last is at the END of the array (top of stack). For a browser-style back
 *  menu we display it most-recent-first. */
const history: Array<string | null> = [];
/** When true, a path change came from goBack()/goBackTo() and must not be
 *  re-pushed. */
let suppressPush = false;

function syncHistoryStores() {
  canGoBack.set(history.length > 0);
  // expose a most-recent-first copy for the back menu
  historyList.set([...history].reverse());
}

/** Navigate to a file path, recording the previous location in history. */
export function navigateTo(path: string | null) {
  let cur: string | null = null;
  const unsub = currentPath.subscribe((v) => (cur = v));
  unsub();
  if (path === cur) return; // no-op
  if (suppressPush) {
    suppressPush = false;
  } else {
    history.push(cur);
  }
  syncHistoryStores();
  currentPath.set(path);
}

/** Go back to the previous document. No-op if history is empty. */
export function goBack() {
  if (history.length === 0) return;
  const prev = history.pop()!;
  syncHistoryStores();
  suppressPush = true;
  currentPath.set(prev);
}

/** Jump back to a specific entry in the back history. `index` is 0-based into
 *  the most-recent-first `historyList` (0 = most recent, the same as goBack()).
 *  Discards any entries newer than the chosen one (browser semantics). */
export function goBackTo(index: number) {
  if (index < 0 || index >= history.length) return;
  // history is oldest-first; the most-recent-first index `i` maps to
  // history[history.length - 1 - i].
  const histIdx = history.length - 1 - index;
  const target = history[histIdx]!;
  // drop everything from histIdx onward (the entries we're going back past)
  history.splice(histIdx);
  syncHistoryStores();
  suppressPush = true;
  currentPath.set(target);
}

/** Clear navigation history (used when opening a new folder/file context). */
export function resetHistory() {
  history.length = 0;
  syncHistoryStores();
}

/** Whether there is a previous document to go back to. */
export const canGoBack = writable<boolean>(false);

/** Back-history entries, most-recent-first (for the right-click menu). */
export const historyList = writable<Array<string | null>>([]);