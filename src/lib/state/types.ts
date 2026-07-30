export type NodeType = "dir" | "file";

export interface TreeNode {
  name: string;
  path: string;
  kind: NodeType;
  children: TreeNode[];
  /** True when a directory's children were not listed (depth cap); the UI
   *  loads them on demand via ipc.expandDir. */
  capped?: boolean;
}

export type ViewMode = "preview" | "split";

export type Theme = "light" | "dark";

/** How a file should be displayed in the main pane. */
export type FileKind = "markdown" | "text" | "image" | "binary";

const MD_RE = /\.(md|markdown)$/i;
const IMAGE_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico|avif)$/i;
const BINARY_RE =
  /\.(exe|dll|so|dylib|bin|o|a|class|zip|tar|gz|tgz|bz2|xz|7z|rar|iso|img|pdf|docx?|xlsx?|pptx?|odt|ods|mp3|mp4|m4a|avi|mkv|mov|wav|flac|ogg|webm|ttf|otf|woff2?|eot|db|sqlite3?|dat|pyc|wasm)$/i;

/** Classify a path by extension for display purposes. Unknown extensions are
 *  treated as text — read_file fails on non-UTF-8 content and the preview
 *  shows a friendly placeholder instead. */
export function fileKind(path: string | null): FileKind {
  if (!path) return "markdown";
  const base = path.replace(/\\/g, "/").split("/").pop() ?? "";
  if (MD_RE.test(base)) return "markdown";
  if (IMAGE_RE.test(base)) return "image";
  if (BINARY_RE.test(base)) return "binary";
  return "text";
}

/** Whether the viewer can display this file at all (used to dim tree rows). */
export function isViewable(path: string): boolean {
  return fileKind(path) !== "binary";
}
