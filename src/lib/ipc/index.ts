import type { TreeNode } from "$lib/state/types";

/** One match from a folder-wide content search. */
export interface SearchHit {
  path: string;
  line: number;
  text: string;
}

/**
 * Typed wrappers over Tauri IPC.
 * In dev (running outside Tauri, e.g. `vite` in a browser), falls back to
 * stubs so the UI can still be exercised without the Rust backend.
 */

const isTauri =
  typeof window !== "undefined" &&
  // @ts-ignore Tauri injects this global
  "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>(cmd, args);
  }
  // dev fallback
  return stubInvoke<T>(cmd, args);
}

async function stubInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  switch (cmd) {
    case "open_folder": {
      const node: TreeNode = {
        name: "(demo)",
        path: "/demo",
        kind: "dir",
        children: [
          {
            name: "README.md",
            path: "/demo/README.md",
            kind: "file",
            children: [],
          },
          {
            name: "notes",
            path: "/demo/notes",
            kind: "dir",
            children: [
              {
                name: "intro.md",
                path: "/demo/notes/intro.md",
                kind: "file",
                children: [],
              },
              {
                name: "linked.md",
                path: "/demo/notes/linked.md",
                kind: "file",
                children: [],
              },
            ],
          },
        ],
      };
      return node as unknown as T;
    }
    case "read_file": {
      const path = String(args?.path ?? "");
      if (path.endsWith("README.md") || path.endsWith("intro.md")) {
        return demoMarkdown as unknown as T;
      }
      if (path.endsWith("linked.md")) {
        return demoLinked as unknown as T;
      }
      return ("# Empty\n\nNo content for `" + path + "`") as unknown as T;
    }
    case "expand_dir": {
      const node: TreeNode = {
        name: "(lazy)",
        path: String(args?.path ?? "/demo/lazy"),
        kind: "dir",
        children: [
          {
            name: "loaded-on-demand.md",
            path: String(args?.path ?? "/demo/lazy") + "/loaded-on-demand.md",
            kind: "file",
            children: [],
          },
        ],
      };
      return node as unknown as T;
    }
    case "write_file":
      return undefined as unknown as T;
    case "search_files": {
      const q = String(args?.query ?? "").toLowerCase();
      const hits: SearchHit[] = [];
      for (const [path, content] of [
        ["/demo/README.md", demoMarkdown],
        ["/demo/notes/intro.md", demoMarkdown],
        ["/demo/notes/linked.md", demoLinked],
      ] as const) {
        content.split("\n").forEach((line, i) => {
          if (q && line.toLowerCase().includes(q)) {
            hits.push({ path, line: i + 1, text: line.trim() });
          }
        });
      }
      return hits as unknown as T;
    }
    case "get_initial_target":
      return null as unknown as T;
    default:
      throw new Error(`Unknown command: ${cmd}`);
  }
}

const demoMarkdown = `---
title: Demo Document
tags: [markdown, demo]
created: 2026-07-29
---

# Demo Markdown

This is the **mdv** demo document rendered with \`markdown-it\`.

## Features

- Task lists
  - [x] Render GFM task lists
  - [ ] File watching
- [ ] WYSIWYG editing (future)

## Math

Inline $E = mc^2$ and block:

$$\\int_0^1 x^2 \\, dx = \\frac{1}{3}$$

## Mermaid

\`\`\`mermaid
flowchart LR
  A[Tree] --> B{Markdown?}
  B -- yes --> C[Render]
  B -- no --> D[Icon]
\`\`\`

## Footnote

Here is a statement.[^1]

[^1]: This is the footnote text.

## Links

A wikilink to [[linked|the linked note]] and one by name [[linked]].

| a | b |
|---|---|
| 1 | 2 |

\`\`\`ts
const x: number = 42;
console.log(x);
\`\`\`
`;

const demoLinked = `# Linked Note

This is the target of a wikilink. Back to [[README]].
`;

export const ipc = {
  openFolder: (path: string) => invoke<TreeNode>("open_folder", { path }),
  expandDir: (path: string) => invoke<TreeNode>("expand_dir", { path }),
  readFile: (path: string) => invoke<string>("read_file", { path }),
  writeFile: (path: string, content: string) =>
    invoke<void>("write_file", { path, content }),
  searchFiles: (root: string, query: string) =>
    invoke<SearchHit[]>("search_files", { root, query }),
  getInitialTarget: () => invoke<string | null>("get_initial_target"),
  isTauri,
};