import type { TreeNode } from "$lib/state/types";

/** Path separator that works for both Windows and POSIX display. */
const SEP = "/";

/** Normalize a filesystem path for comparison (handles \ and /). */
function norm(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "");
}

/**
 * Resolve an Obsidian wikilink target to an absolute file path within the tree.
 *
 * Resolution order (Obsidian-like, shortest-path-first):
 *   1. Exact match by basename with a markdown extension.
 *   2. Exact match by basename without extension change.
 *   3. Subpath match (target contains a path separator) against full paths.
 *
 * Returns the matching node's path, or null if not found.
 */
export function resolveWikilink(
  tree: TreeNode | null,
  target: string
): string | null {
  if (!tree || !target) return null;

  const t = target.trim();
  const tNorm = norm(t);
  const sepInTarget = tNorm.includes("/");

  // Ensure a markdown extension for basename matching.
  const mdBase = tNorm.split("/").pop()!.replace(/\.(md|markdown)$/i, "") + ".md";

  let best: string | null = null;

  function walk(node: TreeNode) {
    for (const child of node.children ?? []) {
      if (child.kind === "file") {
        const childNorm = norm(child.path);
        const childBase = childNorm.split("/").pop()!;
        const childBaseNoExt = childBase.replace(/\.(md|markdown)$/i, "");
        if (sepInTarget) {
          // subpath match: target is a path like "notes/foo". Compare on
          // normalized (forward-slash) paths, with or without extension.
          const tWithMd = tNorm.replace(/\.(md|markdown)$/i, "") + ".md";
          if (
            childNorm === tNorm ||
            childNorm.endsWith("/" + tNorm) ||
            childNorm === tWithMd ||
            childNorm.endsWith("/" + tWithMd)
          ) {
            best ||= child.path;
          }
        } else {
          // basename match (prefer .md files)
          if (
            childBase.toLowerCase() === mdBase.toLowerCase() ||
            childBaseNoExt.toLowerCase() === tNorm.toLowerCase()
          ) {
            best ||= child.path;
          }
        }
      } else {
        walk(child);
      }
    }
  }

  walk(tree);
  return best;
}

/** Build a breadcrumb list of [name, path] for a file path relative to root. */
export function breadcrumbs(
  filePath: string | null,
  rootPath: string | null
): Array<{ name: string; path: string | null }> {
  if (!filePath) return [];
  const normed = norm(filePath);
  const parts = normed.split("/").filter(Boolean);
  if (rootPath) {
    const rootNorm = norm(rootPath).split("/").filter(Boolean);
    // drop the root prefix so breadcrumbs start under the vault root
    while (rootNorm.length && parts[0] === rootNorm[0]) {
      parts.shift();
      rootNorm.shift();
    }
  }
  const crumbs: Array<{ name: string; path: string | null }> = [];
  let acc = "";
  for (const part of parts) {
    acc = acc ? acc + SEP + part : part;
    // last part is the file itself; intermediate parts are directories
    crumbs.push({ name: part, path: acc });
  }
  return crumbs;
}