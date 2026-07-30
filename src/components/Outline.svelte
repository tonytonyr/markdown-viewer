<script lang="ts">
  import { outline, activeSlug } from "$lib/state/app";

  function jump(slug: string) {
    let el: Element | null = null;
    try {
      el = document.querySelector(".md-preview #" + CSS.escape(slug));
    } catch {
      el = null;
    }
    el?.scrollIntoView({ block: "start" });
  }

  // Indent relative to the shallowest heading in the document, so a doc that
  // only uses h2/h3 doesn't start pre-indented.
  let minLevel = $derived($outline.reduce((m, e) => Math.min(m, e.level), 6));
</script>

<aside class="outline" aria-label="Document outline">
  <div class="outline-title">Outline</div>
  <nav>
    {#each $outline as e (e.slug + e.text)}
      <button
        class="outline-item"
        class:active={$activeSlug === e.slug}
        style="padding-left: {(e.level - minLevel) * 12 + 10}px"
        title={e.text}
        onclick={() => jump(e.slug)}
      >
        {e.text}
      </button>
    {/each}
  </nav>
</aside>

<style>
  .outline {
    width: 220px;
    flex-shrink: 0;
    border-left: 1px solid var(--border);
    background: var(--sidebar-bg);
    overflow-y: auto;
    padding: 10px 6px;
    font-family: var(--font-ui);
  }
  .outline-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
    padding: 0 10px 8px;
  }
  nav {
    display: flex;
    flex-direction: column;
  }
  .outline-item {
    background: none;
    border: none;
    border-left: 2px solid transparent;
    color: var(--muted);
    text-align: left;
    font-family: inherit;
    font-size: 12px;
    line-height: 1.5;
    padding: 3px 8px;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border-radius: 0 3px 3px 0;
  }
  .outline-item:hover {
    color: var(--fg);
    background: var(--row-hover);
  }
  .outline-item.active {
    color: var(--fg);
    border-left-color: var(--fg);
    font-weight: 500;
  }
</style>
