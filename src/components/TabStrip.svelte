<script lang="ts">
  import { openTabs, currentPath, dirty, navigateTo, closeTab } from "$lib/state/app";

  let stripEl: HTMLDivElement | undefined = $state();

  function fileName(p: string): string {
    const parts = p.replace(/\\/g, "/").split("/").filter(Boolean);
    return parts[parts.length - 1] ?? p;
  }

  function parentHint(p: string): string {
    const parts = p.replace(/\\/g, "/").split("/").filter(Boolean);
    parts.pop();
    return parts[parts.length - 1] ?? "";
  }

  /** Label per tab; duplicated basenames get a parent-folder hint. */
  let labels = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const t of $openTabs) {
      const n = fileName(t).toLowerCase();
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return $openTabs.map((t) => {
      const name = fileName(t);
      const dup = (counts.get(name.toLowerCase()) ?? 0) > 1;
      return { path: t, name, hint: dup ? parentHint(t) : "" };
    });
  });

  // Keep the active tab visible when it changes.
  $effect(() => {
    void $currentPath;
    queueMicrotask(() => {
      stripEl?.querySelector(".tab.active")?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    });
  });

  function onTabAux(e: MouseEvent, path: string) {
    // middle-click closes
    if (e.button === 1) {
      e.preventDefault();
      closeTab(path);
    }
  }
</script>

<div class="tab-strip" role="tablist" bind:this={stripEl}>
  {#each labels as tab (tab.path)}
    <div
      class="tab"
      class:active={tab.path === $currentPath}
      role="tab"
      aria-selected={tab.path === $currentPath}
      tabindex="0"
      title={tab.path}
      onclick={() => navigateTo(tab.path)}
      onauxclick={(e) => onTabAux(e, tab.path)}
      onkeydown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigateTo(tab.path);
        }
      }}
    >
      <span class="tab-name">
        {#if tab.path === $currentPath && $dirty}<span class="tab-dirty">●</span>{/if}
        {tab.name}
      </span>
      {#if tab.hint}<span class="tab-hint">{tab.hint}</span>{/if}
      <button
        class="tab-close"
        title="Close (Ctrl+W)"
        aria-label="Close {tab.name}"
        onclick={(e) => {
          e.stopPropagation();
          closeTab(tab.path);
        }}
      >✕</button>
    </div>
  {/each}
</div>

<style>
  .tab-strip {
    display: flex;
    align-items: stretch;
    overflow-x: auto;
    scrollbar-width: thin;
    background: var(--sidebar-bg);
    border-bottom: 1px solid var(--border);
    font-family: var(--font-ui);
    flex-shrink: 0;
  }
  .tab {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px 6px 12px;
    font-size: 12px;
    color: var(--muted);
    border-right: 1px solid var(--border);
    cursor: pointer;
    white-space: nowrap;
    max-width: 220px;
    user-select: none;
  }
  .tab:hover {
    background: var(--row-hover);
  }
  .tab.active {
    background: var(--bg);
    color: var(--fg);
    box-shadow: inset 0 2px 0 var(--fg);
  }
  .tab-name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tab-dirty {
    font-size: 9px;
    margin-right: 3px;
  }
  .tab-hint {
    font-size: 10px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 90px;
  }
  .tab-close {
    background: none;
    border: none;
    color: var(--muted);
    font-size: 11px;
    padding: 2px 4px;
    border-radius: 3px;
    cursor: pointer;
    visibility: hidden;
    flex-shrink: 0;
  }
  .tab:hover .tab-close,
  .tab.active .tab-close {
    visibility: visible;
  }
  .tab-close:hover {
    background: var(--row-active);
    color: var(--fg);
  }
</style>
