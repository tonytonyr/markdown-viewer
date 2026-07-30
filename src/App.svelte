<script lang="ts">
  import { ipc } from "$lib/ipc";
  import {
    tree,
    currentPath,
    currentContent,
    rootPath,
    standalone,
    viewMode,
    status,
    navigateTo,
    goBack,
    goBackTo,
    canGoBack,
    historyList,
    resetHistory,
  } from "$lib/state/app";
  import { theme } from "$lib/state/theme";
  import { breadcrumbs } from "$lib/tree/resolve";
  import FileTree from "$components/FileTree.svelte";
  import MarkdownPreview from "$components/MarkdownPreview.svelte";
  import { onMount } from "svelte";

  // ---- Sidebar resize + collapse ----
  const MIN_SIDEBAR = 160;
  const MAX_SIDEBAR = 560;
  const DEFAULT_SIDEBAR = 260;
  let sidebarWidth = $state(DEFAULT_SIDEBAR);
  let sidebarCollapsed = $state(false);
  let dragging = $state(false);

  function startDrag(ev: MouseEvent) {
    ev.preventDefault();
    dragging = true;
    const onMove = (e: MouseEvent) => {
      let w = e.clientX;
      if (w < MIN_SIDEBAR) w = MIN_SIDEBAR;
      if (w > MAX_SIDEBAR) w = MAX_SIDEBAR;
      sidebarWidth = w;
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
    sidebarCollapsed = !sidebarCollapsed;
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
    const MENU_W = 240;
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

  // Open a folder: load its tree and enter folder mode.
  async function openFolderPath(path: string) {
    try {
      const node = await ipc.openFolder(path);
      rootPath.set(path);
      tree.set(node);
      currentPath.set(null);
      currentContent.set("");
      status.set("");
      resetHistory();
    } catch (e) {
      status.set("Error opening folder: " + (e as Error).message);
    }
  }

  // Open a single file: enter standalone mode focused on that file.
  async function openFilePath(path: string) {
    try {
      const content = await ipc.readFile(path);
      rootPath.set(null);
      tree.set(null);
      currentPath.set(path);
      currentContent.set(content);
      status.set("");
      resetHistory();
    } catch (e) {
      status.set("Error opening file: " + (e as Error).message);
    }
  }

  async function openFolder() {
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
    if (ipc.isTauri) {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        directory: false,
        multiple: false,
        filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }],
      });
      if (!selected) return;
      await openFilePath(selected as string);
    } else {
      await openFilePath("/demo/notes/intro.md");
    }
  }

  // Launch: if a path was passed on the command line, open it directly.
  onMount(async () => {
    if (!ipc.isTauri) return;
    try {
      const path = await ipc.getInitialTarget();
      if (!path) return;
      // Decide file vs directory. A markdown/text extension => file, else folder.
      const isFile = /\.(md|markdown|txt)$/i.test(path);
      if (isFile) await openFilePath(path);
      else await openFolderPath(path);
    } catch {
      // ignore — command unavailable
    }
  });

  // Load file content whenever the selected path changes.
  let lastPath: string | null = null;
  $effect(() => {
    const p = $currentPath;
    if (p === lastPath) return;
    lastPath = p;
    if (!p) {
      currentContent.set("");
      return;
    }
    void (async () => {
      try {
        const content = await ipc.readFile(p);
        currentContent.set(content);
        status.set("");
      } catch (e) {
        status.set("Error: " + (e as Error).message);
        currentContent.set("");
      }
    })();
  });

  function toggleEdit() {
    viewMode.update((m) => (m === "preview" ? "split" : "preview"));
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
</script>

<div
  class="app"
  class:standalone={$standalone}
  class:split={$viewMode === "split"}
  class:sidebar-collapsed={sidebarCollapsed}
  style="--sidebar-w: {sidebarCollapsed ? 0 : sidebarWidth}px"
>
  {#if !$standalone}
    <aside class="sidebar" class:collapsed={sidebarCollapsed}>
      {#if !sidebarCollapsed}
        <div class="toolbar">
          <button class="btn" onclick={openFolder} title="Open folder">📂 Folder</button>
          <button class="btn" onclick={openFile} title="Open file">📄 File</button>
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
        if (e.key === "ArrowLeft") sidebarWidth = Math.max(MIN_SIDEBAR, sidebarWidth - 16);
        else if (e.key === "ArrowRight") sidebarWidth = Math.min(MAX_SIDEBAR, sidebarWidth + 16);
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
          title={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
        >
          {sidebarCollapsed ? "☰" : "⟦"}
        </button>
      {/if}
      <button
        class="btn icon-btn"
        onclick={goBack}
        oncontextmenu={openBackMenu}
        disabled={!$canGoBack}
        title="Back (right-click for history)"
      >
        ←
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
      </nav>
      <div class="spacer"></div>
      <button class="btn icon-btn" onclick={() => theme.toggle()} title="Toggle theme">
        {$theme === "dark" ? "🌙" : "☀️"}
      </button>
      <button class="btn" onclick={toggleEdit} title="Toggle edit">
        {$viewMode === "preview" ? "✏️ Edit" : "👁️ Preview"}
      </button>
    </div>

    {#if $standalone}
      <div class="toolbar standalone-bar">
        <button class="btn" onclick={openFolder}>📂 Open Containing Folder</button>
        <button class="btn" onclick={openFile}>📄 Open File</button>
      </div>
    {/if}

    <div class="content">
      {#if $viewMode === "split"}
        <div class="editor">
          <textarea
            bind:value={$currentContent}
            spellcheck="false"
            placeholder="Edit markdown here..."
          ></textarea>
        </div>
      {/if}
      <MarkdownPreview />
    </div>

    {#if $status}
      <div class="status">{$status}</div>
    {/if}
  </main>
</div>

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

  .spacer {
    flex: 1;
  }
  .standalone-bar {
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }

  .content {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr;
    overflow: auto;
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
    padding: 4px 12px;
    font-size: 12px;
    color: var(--muted);
    border-top: 1px solid var(--border);
    background: var(--topbar-bg);
    font-family: var(--font-ui);
  }

  /* Back-button right-click history menu */
  .back-menu {
    position: fixed;
    z-index: 1000;
    min-width: 220px;
    max-width: 360px;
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
</style>