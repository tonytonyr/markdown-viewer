<script lang="ts">
  import { renderMarkdown, renderMermaid, renderPlainText } from "$lib/render";
  import { currentContent, tree, currentPath, isMarkdown, navigateTo } from "$lib/state/app";
  import { resolveWikilink } from "$lib/tree/resolve";

  let container: HTMLDivElement;
  let html = $derived(
    $isMarkdown ? renderMarkdown($currentContent) : renderPlainText($currentContent)
  );

  // Re-render mermaid whenever the HTML changes, and scroll the document
  // back to the top so newly-opened files start at the beginning.
  $effect(() => {
    if (!container) return;
    container.innerHTML = html;
    // Reset scroll: scroll the nearest scrollable ancestor (the .content pane)
    // to the top, and the container itself as a fallback.
    let el: HTMLElement | null = container;
    while (el && el !== document.body) {
      if (el.clientHeight < el.scrollHeight && getComputedStyle(el).overflowY !== "visible") {
        el.scrollTop = 0;
      }
      el = el.parentElement;
    }
    container.scrollTop = 0;
    if ($isMarkdown) void renderMermaid(container);
  });

  const EXT_RE = /\.(md|markdown)$/i;
  const PROTOCOL_RE = /^[a-z][a-z0-9+.-]*:/i;

  async function openExternal(href: string) {
    // In Tauri, delegate to the OS opener so it launches the user's browser;
    // in a plain browser dev session, fall back to window.open.
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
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
    const anchor = target.closest("a") as HTMLAnchorElement | null;
    if (!anchor) return;

    // Wikilink: data-target holds the file target
    const wlTarget = anchor.getAttribute("data-target");
    if (wlTarget) {
      ev.preventDefault();
      const resolved = resolveWikilink($tree, wlTarget);
      if (resolved) {
        navigateTo(resolved);
      } else {
        anchor.classList.add("wikilink-missing");
      }
      return;
    }

    const href = anchor.getAttribute("href") ?? "";

    // External link (http(s) or other protocol): open outside the app.
    if (PROTOCOL_RE.test(href)) {
      ev.preventDefault();
      void openExternal(href);
      return;
    }

    // Internal markdown link whose href points at a .md/.markdown file.
    const hrefNoAnchor = href.split("#")[0];
    if (EXT_RE.test(hrefNoAnchor)) {
      ev.preventDefault();
      const base = ($currentPath ?? "").replace(/[^/]*$/, "");
      const candidate = normalizePath(base + hrefNoAnchor);
      const resolved = resolveWikilink($tree, candidate.split("/").pop()!);
      if (resolved) navigateTo(resolved);
      else anchor.classList.add("wikilink-missing");
    }
  }

  function normalizePath(p: string): string {
    return p.replace(/\\/g, "/").replace(/\/+/g, "/");
  }

  // Attach the click handler imperatively so the (non-interactive) document
  // region doesn't trigger a11y warnings for declarative event attributes.
  function navAction(node: HTMLElement) {
    node.addEventListener("click", onClick);
    return {
      destroy() {
        node.removeEventListener("click", onClick);
      },
    };
  }
</script>

<div class="md-preview" bind:this={container} use:navAction></div>

<style>
  .md-preview {
    max-width: 820px;
    margin: 0 auto;
    padding: 32px 40px 64px;
  }
</style>