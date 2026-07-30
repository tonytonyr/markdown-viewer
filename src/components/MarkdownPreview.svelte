<script lang="ts">
  import { renderMarkdown, renderMermaid, renderPlainText, slugify } from "$lib/render";
  import {
    currentContent,
    tree,
    currentPath,
    loadError,
    dirty,
    status,
    outline,
    activeSlug,
    navigateTo,
    saveScrollPosition,
    takeScrollRestore,
    setPendingAnchor,
    takePendingAnchor,
  } from "$lib/state/app";
  import { theme } from "$lib/state/theme";
  import { fileKind } from "$lib/state/types";
  import { resolveWikilink } from "$lib/tree/resolve";
  import { ipc } from "$lib/ipc";
  import { get } from "svelte/store";

  let container: HTMLDivElement;

  let kind = $derived(fileKind($currentPath));

  function escapeHtml(s: string): string {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function placeholder(icon: string, title: string, detail: string): string {
    return (
      `<div class="file-placeholder">` +
      `<div class="ph-icon">${icon}</div>` +
      `<div class="ph-title">${escapeHtml(title)}</div>` +
      `<div class="ph-detail">${escapeHtml(detail)}</div>` +
      `</div>`
    );
  }

  let html = $derived.by(() => {
    const p = $currentPath;
    if ($loadError) {
      return placeholder(
        "🚫",
        "This file can't be displayed",
        "It appears to be binary or unreadable. " + $loadError
      );
    }
    if (kind === "image") {
      // src is resolved asynchronously (asset protocol) in the effect below.
      const name = (p ?? "").replace(/\\/g, "/").split("/").pop() ?? "";
      return `<div class="image-view"><img data-image-pending="1" alt="${escapeHtml(name)}"></div>`;
    }
    if (kind === "binary") {
      return placeholder(
        "📦",
        "Binary file",
        "This file type isn't viewable in mdv."
      );
    }
    if (kind === "markdown") return renderMarkdown($currentContent);
    return renderPlainText($currentContent);
  });

  /** Nearest scrollable ancestor (the .content pane). */
  function scrollHost(): HTMLElement | null {
    let el: HTMLElement | null = container;
    while (el && el !== document.body) {
      if (getComputedStyle(el).overflowY !== "visible") return el;
      el = el.parentElement;
    }
    return null;
  }

  function scrollToSlug(slug: string): boolean {
    if (!container || !slug) return false;
    let el: Element | null = null;
    try {
      el = container.querySelector("#" + CSS.escape(slug));
    } catch {
      el = null;
    }
    if (!el) return false;
    el.scrollIntoView({ block: "start" });
    return true;
  }

  // The path whose content is currently displayed; scroll events are recorded
  // against this (not $currentPath, which flips before the new render lands).
  let displayedPath: string | null = null;

  /** Heading elements of the current render (for the outline scroll spy). */
  let headingEls: HTMLElement[] = [];

  // Render pipeline: inject HTML, restore/reset scroll, honor pending anchors,
  // hydrate Mermaid, resolve image sources, decorate code blocks, extract the
  // outline. Re-runs on theme change so Mermaid re-renders with the new theme.
  $effect(() => {
    if (!container) return;
    void $theme; // dependency: re-render diagrams when the theme flips

    const host0 = scrollHost();
    const prevY = host0?.scrollTop ?? 0;
    // Same-document re-render (live edit keystroke, theme toggle): keep the
    // reading position instead of jumping to the top.
    const samePath = displayedPath === $currentPath && displayedPath !== null;

    container.innerHTML = html;
    displayedPath = $currentPath;
    hover = null;

    const host = scrollHost();
    const anchorSlug = takePendingAnchor();
    const restoreY = takeScrollRestore(displayedPath);
    if (anchorSlug && scrollToSlug(anchorSlug)) {
      // scrolled to the heading
    } else if (host && restoreY !== null) {
      host.scrollTop = restoreY;
    } else if (host && samePath) {
      host.scrollTop = prevY;
    } else {
      if (host) host.scrollTop = 0;
      container.scrollTop = 0;
    }

    if (kind === "markdown" && !$loadError) {
      void renderMermaid(container);
      void resolveRelativeImages();
      addCopyButtons();
      extractOutline();
    } else {
      outline.set([]);
      activeSlug.set(null);
    }
    if (kind === "image" && !$loadError) void resolveImage();
    updateActiveSlug();
  });

  // ---- Outline (headings) + scroll spy ----

  function extractOutline() {
    headingEls = Array.from(
      container.querySelectorAll<HTMLElement>(
        "h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]"
      )
    );
    outline.set(
      headingEls.map((h) => ({
        level: Number(h.tagName[1]),
        text: h.textContent ?? "",
        slug: h.id,
      }))
    );
  }

  function updateActiveSlug() {
    if (headingEls.length === 0) {
      activeSlug.set(null);
      return;
    }
    const host = scrollHost();
    if (!host) return;
    const hostTop = host.getBoundingClientRect().top;
    let current: string | null = headingEls[0]?.id ?? null;
    for (const h of headingEls) {
      if (h.getBoundingClientRect().top - hostTop <= 24) current = h.id;
      else break;
    }
    activeSlug.set(current);
  }

  // ---- Task-list checkboxes: click to toggle + persist ----

  const TASK_RE = /^([ \t]*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])(\])/gm;

  function setTaskInSource(src: string, index: number, checked: boolean): string | null {
    let i = -1;
    let changed = false;
    const out = src.replace(TASK_RE, (m, pre, _mark, post) => {
      i++;
      if (i !== index) return m;
      changed = true;
      return pre + (checked ? "x" : " ") + post;
    });
    return changed ? out : null;
  }

  async function onTaskToggle(input: HTMLInputElement, ev: Event) {
    const p = displayedPath;
    if (!p || kind !== "markdown") {
      ev.preventDefault();
      return;
    }
    if (get(dirty)) {
      ev.preventDefault();
      status.set("Save or discard your edits before toggling tasks in the preview.");
      return;
    }
    const boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>("input.task-list-item-checkbox")
    );
    const index = boxes.indexOf(input);
    if (index < 0) return;
    const updated = setTaskInSource(get(currentContent), index, input.checked);
    if (updated === null) return;
    try {
      await ipc.writeFile(p, updated);
      currentContent.set(updated);
      status.set("");
    } catch (e) {
      input.checked = !input.checked; // revert
      status.set("Error saving task: " + (e as Error).message);
    }
  }

  // ---- Copy buttons on code blocks ----

  function addCopyButtons() {
    for (const pre of Array.from(container.querySelectorAll<HTMLElement>("pre.hljs"))) {
      if (pre.querySelector(".code-copy")) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "code-copy";
      btn.title = "Copy code";
      btn.textContent = "📋";
      pre.appendChild(btn);
    }
  }

  async function onCopyClick(btn: HTMLButtonElement) {
    const code = btn.closest("pre")?.querySelector("code")?.textContent ?? "";
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = "✓";
      setTimeout(() => (btn.textContent = "📋"), 1200);
    } catch (e) {
      status.set("Copy failed: " + (e as Error).message);
    }
  }

  // ---- Wikilink hover preview ----

  interface HoverCard {
    x: number;
    y: number;
    html: string;
  }
  let hover: HoverCard | null = $state(null);
  let hoverShowTimer: ReturnType<typeof setTimeout> | undefined;
  let hoverAnchor: HTMLElement | null = null;

  const HOVER_MAX_CHARS = 2500;

  async function showHover(a: HTMLElement) {
    const target = a.getAttribute("data-target") ?? "";
    if (!target) return;
    const resolved = resolveWikilink($tree, target);
    if (!resolved) return;
    let content: string;
    try {
      content = await ipc.readFile(resolved);
    } catch {
      return;
    }
    if (hoverAnchor !== a) return; // pointer moved on while reading
    if (content.length > HOVER_MAX_CHARS) {
      content = content.slice(0, HOVER_MAX_CHARS) + "\n\n…";
    }
    const rect = a.getBoundingClientRect();
    const CARD_W = 380;
    let x = rect.left;
    if (x + CARD_W > window.innerWidth - 12) x = Math.max(12, window.innerWidth - CARD_W - 12);
    hover = { x, y: rect.bottom + 6, html: renderMarkdown(content) };
  }

  function onMouseOver(ev: MouseEvent) {
    const a = (ev.target as HTMLElement).closest?.("a.wikilink") as HTMLElement | null;
    if (!a || a === hoverAnchor) return;
    hoverAnchor = a;
    clearTimeout(hoverShowTimer);
    hoverShowTimer = setTimeout(() => void showHover(a), 350);
  }

  function onMouseOut(ev: MouseEvent) {
    const a = (ev.target as HTMLElement).closest?.("a.wikilink");
    if (!a) return;
    clearTimeout(hoverShowTimer);
    hoverAnchor = null;
    hover = null;
  }

  // ---- Image handling ----

  async function resolveImage() {
    const p = displayedPath;
    if (!p) return;
    const img = container?.querySelector<HTMLImageElement>("img[data-image-pending]");
    if (!img) return;
    let src = p;
    if (ipc.isTauri) {
      const { convertFileSrc } = await import("@tauri-apps/api/core");
      src = convertFileSrc(p);
    }
    img.removeAttribute("data-image-pending");
    img.src = src;
  }

  /** Rewrite relative <img> sources in rendered markdown so they load from the
   *  document's directory via the Tauri asset protocol. */
  async function resolveRelativeImages() {
    const p = displayedPath;
    if (!p || !container) return;
    const imgs = Array.from(container.querySelectorAll<HTMLImageElement>("img"));
    const relative = imgs.filter((img) => {
      const src = img.getAttribute("src") ?? "";
      return src !== "" && !PROTOCOL_RE.test(src) && !src.startsWith("data:");
    });
    if (relative.length === 0) return;

    const docDir = p.replace(/\\/g, "/").replace(/[^/]*$/, "");
    let convert: ((s: string) => string) | null = null;
    if (ipc.isTauri) {
      const { convertFileSrc } = await import("@tauri-apps/api/core");
      convert = convertFileSrc;
    }
    for (const img of relative) {
      const src = decodeURIComponent(img.getAttribute("src") ?? "");
      // resolve ./ and ../ segments against the document directory
      const parts = (docDir + src).split("/");
      const out: string[] = [];
      for (const part of parts) {
        if (part === "" && out.length > 0) continue;
        if (part === ".") continue;
        if (part === "..") out.pop();
        else out.push(part);
      }
      const abs = out.join("/");
      img.src = convert ? convert(abs) : abs;
    }
  }

  // ---- Scroll memory + spy ----

  function scrollMemoryAction(node: HTMLElement) {
    let host: HTMLElement | null = null;
    const onScroll = () => {
      if (host) saveScrollPosition(displayedPath, host.scrollTop);
      hover = null; // a moving page under a hover card looks broken
      updateActiveSlug();
    };
    queueMicrotask(() => {
      host = node.parentElement;
      while (host && host !== document.body) {
        if (getComputedStyle(host).overflowY !== "visible") break;
        host = host.parentElement;
      }
      host?.addEventListener("scroll", onScroll, { passive: true });
    });
    return {
      destroy() {
        host?.removeEventListener("scroll", onScroll);
      },
    };
  }

  const EXT_RE = /\.(md|markdown)$/i;
  const PROTOCOL_RE = /^[a-z][a-z0-9+.-]*:/i;

  async function openExternal(href: string) {
    // In Tauri, delegate to the OS opener so it launches the user's browser;
    // in a plain browser dev session, fall back to window.open.
    if (ipc.isTauri) {
      try {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(href);
      } catch {
        window.open(href, "_blank", "noopener,noreferrer");
      }
    } else {
      window.open(href, "_blank", "noopener,noreferrer");
    }
  }

  function onClick(ev: MouseEvent) {
    const target = ev.target as HTMLElement;

    // Code-block copy button
    const copyBtn = target.closest("button.code-copy") as HTMLButtonElement | null;
    if (copyBtn) {
      ev.preventDefault();
      void onCopyClick(copyBtn);
      return;
    }

    // Task-list checkbox: persist the toggle back to the file.
    if (
      target instanceof HTMLInputElement &&
      target.classList.contains("task-list-item-checkbox")
    ) {
      void onTaskToggle(target, ev);
      return;
    }

    const anchor = target.closest("a") as HTMLAnchorElement | null;
    if (!anchor) return;

    // Wikilink: data-target holds the file target, data-heading a heading.
    if (anchor.classList.contains("wikilink")) {
      ev.preventDefault();
      const wlTarget = anchor.getAttribute("data-target") ?? "";
      const heading = anchor.getAttribute("data-heading") ?? "";
      if (!wlTarget && heading) {
        // [[#heading]] — same-document anchor
        scrollToSlug(slugify(heading));
        return;
      }
      const resolved = resolveWikilink($tree, wlTarget);
      if (resolved) {
        if (heading) setPendingAnchor(slugify(heading));
        navigateTo(resolved);
      } else {
        anchor.classList.add("wikilink-missing");
      }
      return;
    }

    const href = anchor.getAttribute("href") ?? "";

    // In-page anchor (headings via markdown-it-anchor, footnotes).
    if (href.startsWith("#")) {
      ev.preventDefault();
      scrollToSlug(href.slice(1));
      return;
    }

    // External link (http(s) or other protocol): open outside the app.
    if (PROTOCOL_RE.test(href)) {
      ev.preventDefault();
      void openExternal(href);
      return;
    }

    // Internal markdown link whose href points at a .md/.markdown file.
    const [hrefPath, hrefAnchor] = href.split("#");
    if (EXT_RE.test(hrefPath)) {
      ev.preventDefault();
      const base = ($currentPath ?? "").replace(/[^/\\]*$/, "");
      const candidate = normalizePath(base + hrefPath);
      const resolved = resolveWikilink($tree, candidate.split("/").pop()!);
      if (resolved) {
        if (hrefAnchor) setPendingAnchor(hrefAnchor);
        navigateTo(resolved);
      } else {
        anchor.classList.add("wikilink-missing");
      }
    }
  }

  function normalizePath(p: string): string {
    return p.replace(/\\/g, "/").replace(/\/+/g, "/");
  }

  // Attach handlers imperatively so the (non-interactive) document region
  // doesn't trigger a11y warnings for declarative event attributes.
  function navAction(node: HTMLElement) {
    node.addEventListener("click", onClick);
    node.addEventListener("mouseover", onMouseOver);
    node.addEventListener("mouseout", onMouseOut);
    const scrollMem = scrollMemoryAction(node);
    return {
      destroy() {
        node.removeEventListener("click", onClick);
        node.removeEventListener("mouseover", onMouseOver);
        node.removeEventListener("mouseout", onMouseOut);
        scrollMem.destroy();
      },
    };
  }
</script>

<div class="md-preview" bind:this={container} use:navAction></div>

{#if hover}
  <div class="hover-card" style="left: {hover.x}px; top: {hover.y}px">
    {@html hover.html}
  </div>
{/if}

<style>
  .md-preview {
    max-width: 820px;
    margin: 0 auto;
    padding: 32px 40px 64px;
  }
  .md-preview :global(.file-placeholder) {
    text-align: center;
    padding: 96px 24px;
    color: var(--muted);
    font-family: var(--font-ui);
  }
  .md-preview :global(.ph-icon) {
    font-size: 42px;
    margin-bottom: 12px;
  }
  .md-preview :global(.ph-title) {
    font-size: 16px;
    font-weight: 600;
    color: var(--fg);
    margin-bottom: 6px;
  }
  .md-preview :global(.ph-detail) {
    font-size: 13px;
  }
  .md-preview :global(.image-view) {
    text-align: center;
  }
  .md-preview :global(.image-view img) {
    max-width: 100%;
    border-radius: 4px;
  }

  /* code-block copy button */
  .md-preview :global(pre.hljs) {
    position: relative;
  }
  .md-preview :global(button.code-copy) {
    position: absolute;
    top: 6px;
    right: 6px;
    background: var(--btn-bg);
    color: var(--btn-fg);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 2px 7px;
    font-size: 12px;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.12s;
  }
  .md-preview :global(pre.hljs:hover button.code-copy) {
    opacity: 1;
  }
  .md-preview :global(button.code-copy:hover) {
    background: var(--btn-hover);
  }

  /* clickable task checkboxes */
  .md-preview :global(input.task-list-item-checkbox) {
    cursor: pointer;
  }

  /* wikilink hover preview card */
  .hover-card {
    position: fixed;
    z-index: 500;
    width: 380px;
    max-height: 320px;
    overflow: hidden;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
    padding: 14px 18px;
    pointer-events: none;
    font-size: 13px;
  }
  .hover-card :global(img) {
    display: none;
  }
  .hover-card :global(h1),
  .hover-card :global(h2) {
    font-size: 1.1em;
    margin-top: 0.4em;
  }
</style>
