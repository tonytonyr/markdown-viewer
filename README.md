<div align="center">

# 📄 mdv

**A lightweight, cross-platform Markdown viewer.**
Point it at any folder. Read your Markdown. That's it.

[![Release](https://img.shields.io/github/v/release/tonytonyr/markdown-viewer?include_prereleases&label=release)](https://github.com/tonytonyr/markdown-viewer/releases)
[![Build](https://github.com/tonytonyr/markdown-viewer/actions/workflows/release.yml/badge.svg)](https://github.com/tonytonyr/markdown-viewer/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](#license)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20Linux-informational)

</div>

---

## Why mdv exists

Viewing a folder of Markdown files shouldn't be hard, yet somehow it is:

- **Note-taking apps** (Obsidian and friends) render beautifully, but bury the
  simple act of *reading a directory* under vaults, indexes, and plugin
  ecosystems.
- **Static-site converters** want to transform your folder into HTML and serve
  it — you just wanted to *look* at your files, not publish them.
- **Editors** show you the source, or a preview bolted onto an editing UI you
  didn't ask for.

**mdv** does one thing: open an arbitrary directory, browse it in a familiar
tree, and render any Markdown file cleanly. No vault. No index. No server.
The filesystem is the database.

## Features

- 🗂️ **Familiar layout** — directory tree on the left, rendered document on the
  right, VS Code / Obsidian style
- 📁 **Zero ceremony** — open any folder or a single file; no setup, no config,
  no sidecar files written to your directories
- ✨ **Faithful rendering** of the Markdown people actually write:
  - GitHub-Flavored Markdown — tables, strikethrough, task lists
  - Footnotes
  - Math via **KaTeX** (`$inline$` and `$$block$$`)
  - **Mermaid** diagrams
  - Syntax-highlighted code blocks (highlight.js)
  - Obsidian-style `[[wikilinks]]` with `|alias`, `#heading`, and `^block` forms
  - YAML frontmatter shown as a tidy, collapsible **Properties** panel
- 🧭 **Browser-like navigation** — back through your reading history
- 📝 **Plain-text files** render too, not just `.md`
- 🌗 **Dark and light themes** (dark by default), remembered between sessions
- 📴 **Fully offline** — KaTeX, Mermaid, and highlight.js are bundled; nothing
  is fetched from a CDN
- 🪶 **Lightweight** — Tauri-based, ~10 MB installers, a fraction of the memory
  of Electron apps
- 🔍 **Quick open** (Ctrl+P), **find in document** (Ctrl+F), and **search
  across the folder** (Ctrl+Shift+F)
- 📑 **Outline panel** with scroll-spy, live **file watching**, and **tabs**
  for multiple open documents
- 🖨️ **Print / export** — print to PDF, or export a document as standalone HTML

## Install

Grab an installer from the **[latest release](https://github.com/tonytonyr/markdown-viewer/releases)**:

| Platform | Package |
|---|---|
| Windows | `mdv_x.y.z_x64-setup.exe` (NSIS) or `mdv_x.y.z_x64_en-US.msi` |
| Linux | `mdv_x.y.z_amd64.AppImage`, `.deb`, or `.rpm` |

> **Note (Windows):** installers are not code-signed, so SmartScreen will warn
> on first run — choose *More info → Run anyway*.

## Usage

- Launch **mdv** and pick a folder or file from the welcome screen, or drag a
  folder/file onto the window.
- Recently opened folders/files are listed on the welcome screen for quick
  reopening.
- Click through the tree; Markdown renders in the main pane, anything else
  shows as plain text.
- `[[wikilinks]]` navigate between notes; **Back**/**Forward** retrace your
  steps (right-click Back for the full history).
- If you'd like `mdv somefile.md` to work from a terminal, add the install
  directory to your PATH yourself (mdv does not modify PATH automatically).

## How it's built

| Layer | Choice |
|---|---|
| App shell | [Tauri 2](https://tauri.app) — Rust core, OS-native webview |
| UI | [Svelte 5](https://svelte.dev) + Vite |
| Rendering | [markdown-it](https://github.com/markdown-it/markdown-it) + footnote / task-list / texmath plugins |
| Math / Diagrams / Code | KaTeX · Mermaid · highlight.js (all bundled) |

The Rust backend is deliberately tiny — it lists directories and reads files;
everything Markdown-related happens in the frontend. Design notes live in
[`docs/DESIGN.md`](docs/DESIGN.md).

## Developing

Prerequisites: [Node.js](https://nodejs.org) ≥ 20, [Rust](https://rustup.rs)
(stable), and on Linux the [Tauri system deps](https://tauri.app/start/prerequisites/)
(`libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, …).

```sh
npm install
npm run tauri dev     # full app (compiles the Rust backend)
npm run dev           # UI only, in a browser, against a stubbed backend
npm run tauri build   # produce installers for the current OS
```

Releases are built automatically for Windows and Linux by GitHub Actions when
a `v*` tag is pushed.

## Roadmap

- [ ] Richer editing (CodeMirror 6: syntax highlighting, scroll-synced split view)

## License

[MIT](https://opensource.org/licenses/MIT)
