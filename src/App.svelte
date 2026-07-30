<script lang="ts">
  import { ipc, type SearchHit } from "$lib/ipc";
  import {
    tree,
    currentPath,
    currentContent,
    rootPath,
    standalone,
    viewMode,
    status,
    dirty,
    loadError,
    outline,
    navigateTo,
    goBack,
    goForward,
    goBackTo,
    canGoBack,
    canGoForward,
    historyList,
    resetHistory,
    confirmDiscard,
    expandedDirs,
    revealInTree,
    openTabs,
    closeTab,
    cycleTab,
    resetTabs,
  } from "$lib/state/app";
  import { fileKind } from "$lib/state/types";
  import { theme, themePref, cycleTheme } from "$lib/state/theme";
  import {
    zoom,
    zoomIn,
    zoomOut,
    zoomReset,
    sidebarWidthPref,
    sidebarCollapsedPref,
    outlineOpenPref,
  } from "$lib/state/prefs";
  import { addRecent, removeRecent, type RecentEntry } from "$lib/state/recents";
  import { breadcrumbs } from "$lib/tree/resolve";
  import FileTree from "$components/FileTree.svelte";
  import TabStrip from "$components/TabStrip.svelte";
  import MarkdownPreview from "$components/MarkdownPreview.svelte";
  import FindBar from "$components/FindBar.svelte";
  import QuickOpen from "$components/QuickOpen.svelte";
  import SearchPanel from "$components/SearchPanel.svelte";
  import Outline from "$components/Outline.svelte";
  import Welcome from "$components/Welcome.svelte";
  import { onMount } from "svelte";
  import { get } from "svelte/store";

  // ---- Sidebar resize + collapse (persisted) ----
  const MIN_SIDEBAR = 160;
  const MAX_SIDEBAR = 560;
  let dragging = $state(false);

  function startDrag(ev: MouseEvent) {
    ev.preventDefault();
    dragging = true;
    const onMove = (e: MouseEvent) => {
      let w = e.clientX;
      if (w < MIN_SIDEBAR) w = MIN_SIDEBAR;
      if (w > MAX_SIDEBAR) w = MAX_SIDEBAR;
      $sidebarWidthPref = w;
    };
    const onUp = () => {
      dragging = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function toggleSidebar() {
    $sidebarCollapsedPref = !$sidebarCollapsedPref;
  }

  // ---- Overlays ----
  let findOpen = $state(false);
  let findQuery = $state("");
  let quickOpenOpen = $state(false);
  let searchOpen = $state(false);

  function onSearchPick(hit: SearchHit, query: string) {
    searchOpen = false;
    navigateTo(hit.path);
    findQuery = query;
    findOpen = true;
  }

  // ---- Back-button right-click history menu ----
  let backMenuOpen = $state(false);
  let backMenuX = $state(0);
  let backMenuY = $state(0);

  function openBackMenu(ev: MouseEvent) {
    // Only show if there's something to go back to.
    if (!$canGoBack) return;
    ev.preventDefault();
    ev.stopPropagation();
    const MENU_W = 280;
    const MENU_H_MAX = 320; // approx; actual is clamped by max-height CSS
    let x = ev.clientX;
    let y = ev.clientY;
    // keep on-screen
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (x + MENU_W > vw) x = Math.max(0, vw - MENU_W);
    if (y + MENU_H_MAX > vh) y = Math.max(0, ev.clientY - MENU_H_MAX);
    backMenuX = x;
    backMenuY = y;
    backMenuOpen = true;
    // close on any later click / escape / scroll
    setTimeout(() => {
      const close = () => {
        backMenuOpen = false;
        window.removeEventListener("click", close);
        window.removeEventListener("contextmenu", close);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("blur", close);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") close();
      };
      window.addEventListener("click", close);
      window.addEventListener("contextmenu", close);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("blur", close);
    }, 0);
  }

  function pickBack(index: number) {
    backMenuOpen = false;
    goBackTo(index);
  }

  function shortName(p: string | null): string {
    if (!p) return "(start)";
    const parts = p.replace(/\\/g, "/").split("/").filter(Boolean);
    return parts[parts.length - 1] || p;
  }

  /** Parent directory of a path, shortened for the back menu's secondary text. */
  function parentDir(p: string | null): string {
    if (!p) return "";
    const parts = p.replace(/\\/g, "/").split("/").filter(Boolean);
    parts.pop();
    if (parts.length === 0) return "";
    return parts.length > 2 ? "…/" + parts.slice(-2).join("/") : parts.join("/");
  }

  // Open a folder: load its tree and enter folder mode.
  async function openFolderPath(path: string): Promise<boolean> {
    try {
      const node = await ipc.openFolder(path);
      rootPath.set(path);
      tree.set(node);
      currentPath.set(null);
      currentContent.set("");
      loadError.set(null);
      status.set("");
      expandedDirs.set(new Set());
      resetHistory();
      resetTabs();
      addRecent(path, "folder");
      return true;
    } catch (e) {
      status.set("Error opening folder: " + (e as Error).message);
      return false;
    }
  }

  // Open a single file: enter standalone mode focused on that file.
  async function openFilePath(path: string): Promise<boolean> {
    try {
      const content = await ipc.readFile(path);
      rootPath.set(null);
      tree.set(null);
      resetTabs();
      currentPath.set(path);
      currentContent.set(content);
      loadError.set(null);
      status.set("");
      resetHistory();
      addRecent(path, "file");
      return true;
    } catch (e) {
      status.set("Error opening file: " + (e as Error).message);
      return false;
    }
  }

  async function openFolder() {
    if (!confirmDiscard()) return;
    if (ipc.isTauri) {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({ directory: true, multiple: false });
      if (!selected) return;
      await openFolderPath(selected as string);
    } else {
      await openFolderPath("/demo");
    }
  }

  async function openFile() {
    if (!confirmDiscard()) return;
    if (ipc.isTauri) {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        directory: false,
        multiple: false,
        filters: [
          { name: "Markdown / text", extensions: ["md", "markdown", "txt"] },
          { name: "All files", extensions: ["*"] },
        ],
      });
      if (!selected) return;
      await openFilePath(selected as string);
    } else {
      await openFilePath("/demo/notes/intro.md");
    }
  }

  /** Standalone mode: open the current file's parent folder and keep the file
   *  selected (what the button label promises). */
  async function openContainingFolder() {
    const p = $currentPath;
    if (!p) {
      await openFolder();
      return;
    }
    const dir = p.replace(/[\\/][^\\/]*$/, "");
    if (!dir || dir === p) return;
    const file = p;
    if (await openFolderPath(dir)) {
      navigateTo(file);
    }
  }

  async function openRecent(entry: RecentEntry) {
    if (!confirmDiscard()) return;
    const ok =
      entry.kind === "folder"
        ? await openFolderPath(entry.path)
        : await openFilePath(entry.path);
    if (!ok) {
      // target no longer exists — drop it from the list
      removeRecent(entry.path, entry.kind);
    }
  }

  /** Heuristic for launch/drop targets: an extension we can display => file. */
  function looksLikeFile(path: string): boolean {
    return /\.[^\\/]+$/.test(path) && fileKind(path) !== "binary";
  }

  // Launch: if a path was passed on the command line, open it directly.
  onMount(() => {
    let unlistenDrop: (() => void) | undefined;

    void (async () => {
      if (!ipc.isTauri) return;
      try {
        const path = await ipc.getInitialTarget();
        if (path) {
          if (looksLikeFile(path)) await openFilePath(path);
          else await openFolderPath(path);
        }
      } catch {
        // ignore — command unavailable
      }
      // Drag & drop: folders and files dropped onto the window open directly.
      try {
        const { getCurrentWebview } = await import("@tauri-apps/api/webview");
        unlistenDrop = await getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type !== "drop") return;
          const paths = event.payload.paths;
          if (!paths || paths.length === 0) return;
          const p = paths[0];
          if (!confirmDiscard()) return;
          if (looksLikeFile(p)) void openFilePath(p);
          else void openFolderPath(p);
        });
      } catch {
        // drag & drop unavailable — non-fatal
      }
    })();

    return () => {
      unlistenDrop?.();
    };
  });

  // ---- Load file content whenever the selected path changes ----
  let savedContent = ""; // content as last loaded/saved (dirty baseline)
  let lastPath: string | null = null;
  $effect(() => {
    const p = $currentPath;
    if (p === lastPath) return;
    lastPath = p;
    dirty.set(false);
    if (!p) {
      currentContent.set("");
      loadError.set(null);
      return;
    }
    // Reveal the file in the tree (expand ancestors; row scrolls itself).
    if ($tree) revealInTree(p);

    const kind = fileKind(p);
    if (kind === "image" || kind === "binary") {
      // not text — the preview handles these without file content
      currentContent.set("");
      loadError.set(null);
      return;
    }
    void (async () => {
      try {
        const content = await ipc.readFile(p);
        currentContent.set(content);
        savedContent = content;
        loadError.set(null);
        status.set("");
      } catch (e) {
        loadError.set((e as Error).message);
        currentContent.set("");
      }
    })();
  });

  // ---- Watch the open file for external changes (live re-render) ----
  $effect(() => {
    const p = $currentPath;
    if (!p || !ipc.isTauri) return;
    const kind = fileKind(p);
    if (kind === "image" || kind === "binary") return;

    let cancelled = false;
    let unwatch: (() => void) | undefined;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      try {
        const { watchImmediate } = await import("@tauri-apps/plugin-fs");
        const un = await watchImmediate(
          p,
          () => {
            clearTimeout(debounce);
            debounce = setTimeout(async () => {
              if (cancelled) return;
              if (get(dirty)) {
                status.set("File changed on disk — not reloaded (you have unsaved edits).");
                return;
              }
              try {
                const content = await ipc.readFile(p);
                if (!cancelled && content !== get(currentContent)) {
                  currentContent.set(content);
                  savedContent = content;
                  status.set("Reloaded — file changed on disk");
                }
              } catch {
                // file removed/renamed — keep showing the last content
              }
            }, 250);
          },
          {}
        );
        if (cancelled) un();
        else unwatch = un;
      } catch {
        // watching unavailable (permission/scope) — feature degrades silently
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(debounce);
      unwatch?.();
    };
  });

  // ---- Editing ----
  function toggleEdit() {
    viewMode.update((m) => (m === "preview" ? "split" : "preview"));
  }

  function onEditorInput() {
    dirty.set($currentContent !== savedContent);
  }

  async function save() {
    const p = $currentPath;
    if (!p || !$dirty) return;
    try {
      await ipc.writeFile(p, $currentContent);
      savedContent = $currentContent;
      dirty.set(false);
      status.set("Saved " + shortName(p));
    } catch (e) {
      status.set("Error saving: " + (e as Error).message);
    }
  }

  // ---- Print / Export ----

  function printDoc() {
    if (!$currentPath) return;
    window.print();
  }

  /** Export the rendered document as a standalone HTML file. Styles are
   *  inlined from the app's stylesheets; Mermaid diagrams export as SVG. */
  async function exportHtml() {
    const p = $currentPath;
    if (!p || kindCur !== "markdown") return;
    const containerEl = document.querySelector(".md-preview");
    if (!containerEl) return;

    const clone = containerEl.cloneNode(true) as HTMLElement;
    // strip viewer-only artifacts
    for (const b of Array.from(clone.querySelectorAll("button.code-copy"))) b.remove();
    for (const m of Array.from(clone.querySelectorAll("mark.find-match"))) {
      m.replaceWith(document.createTextNode(m.textContent ?? ""));
    }
    // asset-protocol image URLs only resolve inside the app; point exported
    // images back at the files on disk.
    for (const img of Array.from(clone.querySelectorAll("img"))) {
      const src = img.getAttribute("src") ?? "";
      const m = /^https?:\/\/asset\.localhost\/(.+)$/i.exec(src);
      if (m) {
        const abs = decodeURIComponent(m[1]).replace(/\\/g, "/").replace(/^\/+/, "");
        img.setAttribute("src", "file:///" + abs);
      }
    }

    // Inline every rule from the app's stylesheets (markdown styles, themes,
    // KaTeX, highlight.js) so the file is self-contained apart from images.
    let css = "";
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules)) css += rule.cssText + "\n";
      } catch {
        // cross-origin sheet (none expected) — skip
      }
    }

    const themeAttr = document.documentElement.getAttribute("data-theme") ?? "dark";
    const title = shortName(p).replace(/\.(md|markdown)$/i, "");
    const html =
      `<!DOCTYPE html>\n<html data-theme="${themeAttr}">\n<head>\n<meta charset="utf-8">\n` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
      `<title>${title}</title>\n<style>\n${css}</style>\n</head>\n` +
      `<body style="background: var(--bg); margin: 0">\n` +
      `<div class="md-preview" style="max-width: 820px; margin: 0 auto; padding: 32px 40px 64px">\n` +
      clone.innerHTML +
      `\n</div>\n</body>\n</html>\n`;

    if (ipc.isTauri) {
      const { save: saveDialog } = await import("@tauri-apps/plugin-dialog");
      const target = await saveDialog({
        defaultPath: p.replace(/\.(md|markdown)$/i, "") + ".html",
        filters: [{ name: "HTML", extensions: ["html"] }],
      });
      if (!target) return;
      try {
        await ipc.writeFile(target, html);
        status.set("Exported " + target);
      } catch (e) {
        status.set("Export failed: " + (e as Error).message);
      }
    } else {
      const blob = new Blob([html], { type: "text/html" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = title + ".html";
      a.click();
      URL.revokeObjectURL(a.href);
    }
  }

  // ---- Window title follows the current document ----
  $effect(() => {
    const file = $currentPath ? shortName($currentPath) : null;
    const folder = $rootPath ? shortName($rootPath) : null;
    const parts = [];
    if (file) parts.push(($dirty ? "● " : "") + file);
    if (folder) parts.push(folder);
    parts.push("mdv");
    const title = parts.join(" — ");
    document.title = title;
    if (ipc.isTauri) {
      void (async () => {
        try {
          const { getCurrentWindow } = await import("@tauri-apps/api/window");
          await getCurrentWindow().setTitle(title);
        } catch {
          // permission missing — document.title still set
        }
      })();
    }
  });

  // ---- Status bar: word count / reading time ----
  let kindCur = $derived(fileKind($currentPath));
  let wordStats = $derived.by(() => {
    if (!$currentPath || $loadError) return null;
    if (kindCur !== "markdown" && kindCur !== "text") return null;
    const words = ($currentContent.match(/\S+/g) ?? []).length;
    if (words === 0) return null;
    const minutes = Math.max(1, Math.round(words / 220));
    return { words, minutes };
  });

  let showOutline = $derived(
    $outlineOpenPref && !!$currentPath && kindCur === "markdown" && $outline.length > 0
  );

  // ---- Keyboard shortcuts + mouse back/forward buttons ----
  function onGlobalKeydown(e: KeyboardEvent) {
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.altKey && e.key === "ArrowLeft") {
      e.preventDefault();
      goBack();
    } else if (e.altKey && e.key === "ArrowRight") {
      e.preventDefault();
      goForward();
    } else if (ctrl && e.shiftKey && (e.key === "o" || e.key === "O")) {
      e.preventDefault();
      void openFolder();
    } else if (ctrl && !e.shiftKey && e.key === "o") {
      e.preventDefault();
      void openFile();
    } else if (ctrl && e.shiftKey && (e.key === "f" || e.key === "F")) {
      e.preventDefault();
      if ($tree) searchOpen = !searchOpen;
    } else if (ctrl && e.key === "b") {
      e.preventDefault();
      if (!$standalone) toggleSidebar();
    } else if (ctrl && e.key === "e") {
      e.preventDefault();
      toggleEdit();
    } else if (ctrl && e.key === "s") {
      e.preventDefault();
      void save();
    } else if (ctrl && e.shiftKey && (e.key === "p" || e.key === "P")) {
      e.preventDefault();
      printDoc();
    } else if (ctrl && e.shiftKey && (e.key === "e" || e.key === "E")) {
      e.preventDefault();
      void exportHtml();
    } else if (ctrl && !e.shiftKey && e.key === "p") {
      e.preventDefault();
      if ($tree) quickOpenOpen = !quickOpenOpen;
    } else if (ctrl && e.key === "w") {
      e.preventDefault();
      if ($currentPath) closeTab($currentPath);
    } else if (ctrl && e.key === "Tab") {
      e.preventDefault();
      cycleTab(e.shiftKey ? -1 : 1);
    } else if (ctrl && e.key === "PageDown") {
      e.preventDefault();
      cycleTab(1);
    } else if (ctrl && e.key === "PageUp") {
      e.preventDefault();
      cycleTab(-1);
    } else if (ctrl && !e.shiftKey && e.key === "f") {
      e.preventDefault();
      findQuery = "";
      findOpen = true;
    } else if (ctrl && (e.key === "=" || e.key === "+")) {
      e.preventDefault();
      zoomIn();
    } else if (ctrl && e.key === "-") {
      e.preventDefault();
      zoomOut();
    } else if (ctrl && e.key === "0") {
      e.preventDefault();
      zoomReset();
    } else if (e.key === "Escape") {
      if (quickOpenOpen) quickOpenOpen = false;
      else if (searchOpen) searchOpen = false;
    }
  }

  function onGlobalMouseUp(e: MouseEvent) {
    // Mouse "back" (button 3) and "forward" (button 4) buttons.
    if (e.button === 3) {
      e.preventDefault();
      goBack();
    } else if (e.button === 4) {
      e.preventDefault();
      goForward();
    }
  }

  // Dynamic breadcrumb of the current file path relative to the root.
  let crumbs = $derived(breadcrumbs($currentPath, $rootPath));

  function selectCrumb(c: { name: string; path: string | null }) {
    if (!c.path) return;
    const node = $tree;
    if (!node) return;
    const abs = resolveCrumbPath($rootPath, c.path);
    if (abs) navigateTo(abs);
  }

  function resolveCrumbPath(root: string | null, rel: string): string | null {
    if (!root) return rel;
    const rootNorm = root.replace(/\\/g, "/").replace(/\/+$/, "");
    return rootNorm + "/" + rel;
  }

  function themeButtonIcon(pref: string): string {
    return pref === "light" ? "☀️" : pref === "dark" ? "🌙" : "🖥️";
  }
</script>

<svelte:window onkeydown={onGlobalKeydown} onmouseup={onGlobalMouseUp} />

<div
  class="app"
  class:standalone={$standalone}
  class:split={$viewMode === "split"}
  class:sidebar-collapsed={$sidebarCollapsedPref}
  style="--sidebar-w: {$sidebarCollapsedPref ? 0 : $sidebarWidthPref}px"
>
  {#if !$standalone}
    <aside class="sidebar" class:collapsed={$sidebarCollapsedPref}>
      {#if !$sidebarCollapsedPref}
        <div class="toolbar">
          <button class="btn" onclick={openFolder} title="Open folder (Ctrl+Shift+O)">📂 Folder</button>
          <button class="btn" onclick={openFile} title="Open file (Ctrl+O)">📄 File</button>
        </div>
        {#if $tree}
          <div class="tree-scroll">
            <FileTree root={$tree} />
          </div>
        {/if}
      {/if}
    </aside>
    <button
      class="sidebar-resizer"
      onmousedown={startDrag}
      ondblclick={toggleSidebar}
      onkeydown={(e) => {
        if (e.key === "ArrowLeft") $sidebarWidthPref = Math.max(MIN_SIDEBAR, $sidebarWidthPref - 16);
        else if (e.key === "ArrowRight") $sidebarWidthPref = Math.min(MAX_SIDEBAR, $sidebarWidthPref + 16);
        else if (e.key === "Enter" || e.key === " ") toggleSidebar();
      }}
      aria-label="Resize sidebar: drag or use arrow keys; double-click or Enter to toggle"
      title="Drag to resize; double-click to collapse"
    ></button>
  {/if}

  <main class="main">
    <div class="topbar">
      {#if !$standalone}
        <button
          class="btn icon-btn"
          onclick={toggleSidebar}
          title={($sidebarCollapsedPref ? "Show sidebar" : "Hide sidebar") + " (Ctrl+B)"}
        >
          ☰
        </button>
      {/if}
      <button
        class="btn icon-btn"
        onclick={goBack}
        oncontextmenu={openBackMenu}
        disabled={!$canGoBack}
        title="Back (Alt+←) — right-click for history"
      >
        ←
      </button>
      <button
        class="btn icon-btn"
        onclick={goForward}
        disabled={!$canGoForward}
        title="Forward (Alt+→)"
      >
        →
      </button>
      <nav class="breadcrumb" aria-label="File path">
        {#each crumbs as c, i}
          {#if i > 0}<span class="sep">/</span>{/if}
          <button
            class="crumb"
            class:last={i === crumbs.length - 1}
            onclick={() => selectCrumb(c)}
            disabled={!$tree}
          >{c.name}</button>
        {/each}
        {#if $dirty}<span class="dirty-dot" title="Unsaved changes">●</span>{/if}
      </nav>
      <div class="spacer"></div>
      {#if $viewMode === "split"}
        <button class="btn" onclick={save} disabled={!$dirty} title="Save (Ctrl+S)">
          💾 Save
        </button>
      {/if}
      {#if $currentPath && kindCur === "markdown"}
        <button
          class="btn icon-btn"
          class:toggled={$outlineOpenPref}
          onclick={() => ($outlineOpenPref = !$outlineOpenPref)}
          title="Toggle outline"
        >
          📑
        </button>
        <button class="btn icon-btn" onclick={exportHtml} title="Export HTML (Ctrl+Shift+E)">
          📤
        </button>
      {/if}
      {#if $currentPath}
        <button class="btn icon-btn" onclick={printDoc} title="Print / save as PDF (Ctrl+Shift+P)">
          🖨️
        </button>
      {/if}
      <button
        class="btn icon-btn"
        onclick={cycleTheme}
        title="Theme: {$themePref} (click to change)"
      >
        {themeButtonIcon($themePref)}
      </button>
      <button class="btn" onclick={toggleEdit} title="Toggle edit (Ctrl+E)">
        {$viewMode === "preview" ? "✏️ Edit" : "👁️ Preview"}
      </button>
    </div>

    {#if $standalone && $currentPath}
      <div class="toolbar standalone-bar">
        <button class="btn" onclick={openContainingFolder}>📂 Open Containing Folder</button>
        <button class="btn" onclick={openFile}>📄 Open File</button>
      </div>
    {/if}

    {#if !$standalone && $openTabs.length > 0}
      <TabStrip />
    {/if}

    <div class="content-wrap">
      {#if findOpen}
        {#key findQuery}
          <FindBar initialQuery={findQuery} onclose={() => (findOpen = false)} />
        {/key}
      {/if}
      <div class="content-row">
        <div class="content" style="zoom: {$zoom}">
          {#if !$currentPath}
            <Welcome
              onOpenFolder={openFolder}
              onOpenFile={openFile}
              onOpenRecent={openRecent}
            />
          {:else}
            {#if $viewMode === "split"}
              <div class="editor">
                <textarea
                  bind:value={$currentContent}
                  oninput={onEditorInput}
                  spellcheck="false"
                  placeholder="Edit markdown here..."
                ></textarea>
              </div>
            {/if}
            <MarkdownPreview />
          {/if}
        </div>
        {#if showOutline}
          <Outline />
        {/if}
      </div>
    </div>

    <div class="status" class:hidden={!$status && !wordStats && $zoom === 1}>
      <span class="status-msg">{$status}</span>
      <span class="status-spacer"></span>
      {#if $zoom !== 1}
        <span class="status-item">{Math.round($zoom * 100)}%</span>
      {/if}
      {#if wordStats}
        <span class="status-item">
          {wordStats.words.toLocaleString()} words · ~{wordStats.minutes} min
        </span>
      {/if}
    </div>
  </main>
</div>

{#if quickOpenOpen}
  <QuickOpen onclose={() => (quickOpenOpen = false)} />
{/if}

{#if searchOpen}
  <SearchPanel onclose={() => (searchOpen = false)} onpick={onSearchPick} />
{/if}

{#if backMenuOpen}
  <div
    class="back-menu"
    style="left: {backMenuX}px; top: {backMenuY}px"
    role="menu"
    aria-label="Back history"
  >
    {#each $historyList as entry, i}
      <button class="back-menu-item" role="menuitem" onclick={() => pickBack(i)}>
        <span class="back-menu-idx">{i + 1}</span>
        <span class="back-menu-name">{shortName(entry)}</span>
        <span class="back-menu-dir">{parentDir(entry)}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .app {
    display: grid;
    grid-template-columns: var(--sidebar-w) 6px 1fr;
    height: 100vh;
    overflow: hidden;
    background: var(--bg);
    color: var(--fg);
  }
  .app.standalone {
    grid-template-columns: 1fr;
  }
  .app.sidebar-collapsed {
    grid-template-columns: 0 6px 1fr;
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--border);
    background: var(--sidebar-bg);
    overflow: hidden;
    min-width: 0;
  }
  .sidebar.collapsed {
    width: 0;
    border-right: none;
  }
  .tree-scroll {
    flex: 1;
    overflow: auto; /* both x (long names) and y (long lists) */
    padding: 4px 0;
  }

  .sidebar-resizer {
    cursor: col-resize;
    background: var(--border);
    width: 6px;
    height: 100%;
    flex-shrink: 0;
    border: none;
    padding: 0;
    margin: 0;
    transition: background 0.1s;
  }
  .sidebar-resizer:hover {
    background: var(--muted);
  }

  .main {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-width: 0;
  }
  .topbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--topbar-bg);
    min-height: 40px;
  }
  .btn.toggled {
    background: var(--row-active);
  }

  /* Breadcrumb uses the app UI font (fixes the odd-font filename display). */
  .breadcrumb {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-ui);
    font-size: 13px;
  }
  .crumb {
    background: none;
    border: none;
    color: var(--muted);
    font-family: inherit;
    font-size: inherit;
    padding: 2px 4px;
    border-radius: 3px;
    cursor: pointer;
    white-space: nowrap;
  }
  .crumb:hover:not(:disabled) {
    background: var(--row-hover);
    color: var(--fg);
  }
  .crumb.last {
    color: var(--fg);
    font-weight: 600;
  }
  .crumb:disabled {
    cursor: default;
  }
  .sep {
    color: var(--muted);
    user-select: none;
  }
  .dirty-dot {
    color: var(--fg);
    margin-left: 6px;
    font-size: 10px;
  }

  .spacer {
    flex: 1;
  }
  .standalone-bar {
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }

  .content-wrap {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-height: 0;
  }
  .content-row {
    flex: 1;
    display: flex;
    min-height: 0;
    overflow: hidden;
  }
  .content {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr;
    overflow: auto;
    min-width: 0;
  }
  /* split layout: when viewMode is split, show editor + preview side by side. */
  .app.split .content {
    grid-template-columns: 1fr 1fr;
  }
  .editor textarea {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
  }

  .status {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 12px;
    font-size: 12px;
    color: var(--muted);
    border-top: 1px solid var(--border);
    background: var(--topbar-bg);
    font-family: var(--font-ui);
    min-height: 24px;
  }
  .status.hidden {
    display: none;
  }
  .status-msg {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status-spacer {
    flex: 1;
  }
  .status-item {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  /* Back-button right-click history menu */
  .back-menu {
    position: fixed;
    z-index: 1000;
    min-width: 220px;
    max-width: 400px;
    max-height: 60vh;
    overflow-y: auto;
    background: var(--topbar-bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
    padding: 4px;
    font-family: var(--font-ui);
  }
  .back-menu-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    color: var(--fg);
    padding: 6px 8px;
    border-radius: 4px;
    cursor: pointer;
    font-family: inherit;
    font-size: 13px;
  }
  .back-menu-item:hover {
    background: var(--row-hover);
  }
  .back-menu-idx {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    min-width: 18px;
    flex-shrink: 0;
  }
  .back-menu-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .back-menu-dir {
    color: var(--muted);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin-left: auto;
    padding-left: 12px;
  }
</style>
