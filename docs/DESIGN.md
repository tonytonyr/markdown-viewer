# Markdown Viewer — Design Document

A focused, lightweight, cross-platform Markdown viewer. Point it at any directory
and browse/render Markdown cleanly, with optional basic editing.

## Goals

- Cross-platform: Windows and Linux, equal priority.
- Clean, high-fidelity Markdown rendering (most permissive flavor).
- Obsidian/VS Code-style UI: directory tree (left) + rendered content (main).
- Works on a single root folder (primary) or a standalone file (no folder).
- Preview-only by default; an "edit" toggle reveals a split editor.
- Light + dark themes (dark preferred/default).
- Small, accessible installers; no code-signing for v1.
- Offline-capable: Mermaid/KaTeX/highlight.js bundled.

## Non-goals (v1)

- WYSIWYG editing (future; plain-text editing is the v1 stretch).
- Note-graph, backlinks, vaults, plugins/marketplace.
- Mobile.
- Code-signing.
- Convert-folder-to-HTML export.

## Stack

- **Shell/backend:** Tauri 2 (Rust core). Small native installers; direct FS access.
- **Frontend framework:** Svelte 5 + Vite.
- **Markdown rendering:** markdown-it + plugins (isolated in one module, swappable).
  - GFM (tables, strikethrough, task lists)
  - markdown-it-footnote
  - markdown-it-texmath (KaTeX, bundled)
  - Mermaid (bundled; lazy post-process render)
  - highlight.js (bundled) for fenced code
- **Editor (stretch):** CodeMirror 6, plain-text MD with live preview.
- **File watching (nice-to-have):** tauri-plugin-fs-watch → events → re-render.
- **Packaging:** Tauri bundlers — MSI/NSIS (Windows), AppImage/deb (Linux).

## Architecture

```
┌─────────────────────────────────────────────────────┐
│ Tauri Window                                         │
│ ┌──────────────┬───────────────────────────────────┐ │
│ │ Sidebar      │ Main Pane                          │ │
│ │ ┌──────────┐ │ ┌──────────────┬─────────────────┐ │ │
│ │ │ File tree │ │ │ Editor (CM6) │ Preview (render)│ │ │
│ │ │          │ │ │  [stretch]    │  markdown-it +  │ │ │
│ │ │          │ │ │               │  KaTeX/Mermaid  │ │ │
│ │ └──────────┘ │ └──────────────┴─────────────────┘ │ │
│ │ status bar   │  preview-only ⇄ split toggle      │ │
│ └──────────────┴───────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
        ▲ IPC: Tauri commands + events
┌─────────────────────────────────────────────────────┐
│ Rust backend (src-tauri)                             │
│  list_dir / read_file / write_file                   │
│  fs-watch plugin → change events                     │
│  app config + recents store                           │
└─────────────────────────────────────────────────────┘
```

### Frontend modules

- `src/lib/tree/` — directory tree (root folder mode). Standalone-file mode hides sidebar.
- `src/lib/render/` — single Markdown renderer module. The only place rendering
  logic lives → swappable (could later switch to remark/rehype without touching UI).
- `src/lib/editor/` — CodeMirror 6 wrapper. Disabled in v1 view-only mode; toggled on.
- `src/lib/state/` — Svelte stores: current file, root folder, view mode, theme, recents.
- `src/lib/ipc/` — typed wrappers over Tauri `invoke` / `listen`.

### Backend (Rust) Tauri commands

- `open_folder(path)` → tree JSON (lazy-expandable directories).
- `read_file(path)` → `String`.
- `write_file(path, content)` → editing.
- `watch(paths)` → emits `fs-change` events (nice-to-have).
- config/recents persisted to the app data dir.

### Rendering pipeline (isolated in `src/lib/render`)

markdown-it base + GFM → footnote → texmath(KaTeX) → mermaid (lazy post-process)
→ sanitize → inject into preview pane with a GitHub-style stylesheet (light/dark).

## UX Decisions

1. **Default view:** preview-only. An "edit" toggle reveals a split with the
   CodeMirror editor on the left and live preview on the right.
2. **Themes:** light + dark from day one; **dark is the default**.
3. **Standalone file:** when a single file is opened with no folder, the sidebar is
   hidden and focus is on the preview. "Open Containing Folder" switches to folder
   mode.
4. **Assets bundled:** KaTeX, Mermaid, highlight.js are bundled for offline use
   (no CDN, no first-view network dependency).

## Prerequisites

- Node.js (present: v24.13.0) + npm (present: 11.6.2).
- Rust toolchain (NOT yet installed) — needed to build the Tauri backend.
  Install via rustup: https://rustup.rs (Windows: run rustup-init.exe; select the
  MSVC toolchain host). On Linux: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`.
- Tauri system dependencies per OS:
  - Windows: WebView2 (preinstalled on Win10/11; Tauri bundler handles runtime).
  - Linux: `webkit2gtk-4.1`, `libgtk3`, `librsvg2`, `libayatana-appindicator3`,
    plus build tools (`gcc`, `pkg-config`).

## Open items / future

- File watching: include as nice-to-have once core flows work.
- WYSIWYG editing as a future layer over the same content model.
- Tabbed multi-file view (not in v1).