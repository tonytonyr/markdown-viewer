<script lang="ts">
  import type { TreeNode } from "$lib/state/types";
  import { isViewable } from "$lib/state/types";
  import { tree, rootPath, navigateTo } from "$lib/state/app";

  interface Props {
    onclose: () => void;
  }
  let { onclose }: Props = $props();

  let query = $state("");
  let selected = $state(0);
  let input: HTMLInputElement | undefined = $state();
  let listEl: HTMLDivElement | undefined = $state();

  $effect(() => {
    input?.focus();
  });

  interface Entry {
    name: string;
    rel: string;
    path: string;
  }

  function flatten(root: TreeNode | null, rootDir: string | null): Entry[] {
    if (!root) return [];
    const rootN = (rootDir ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
    const out: Entry[] = [];
    const walk = (node: TreeNode) => {
      for (const child of node.children ?? []) {
        if (child.kind === "file") {
          if (!isViewable(child.path)) continue;
          const norm = child.path.replace(/\\/g, "/");
          const rel = norm.toLowerCase().startsWith(rootN.toLowerCase())
            ? norm.slice(rootN.length).replace(/^\//, "")
            : norm;
          out.push({ name: child.name, rel, path: child.path });
        } else {
          walk(child);
        }
      }
    };
    walk(root);
    return out;
  }

  let allFiles = $derived(flatten($tree, $rootPath));

  /** Filter + rank: name prefix > name substring > path substring. */
  let results = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFiles.slice(0, 50);
    const scored: Array<[number, Entry]> = [];
    for (const e of allFiles) {
      const name = e.name.toLowerCase();
      const rel = e.rel.toLowerCase();
      let score = -1;
      if (name.startsWith(q)) score = 0;
      else if (name.includes(q)) score = 1;
      else if (rel.includes(q)) score = 2;
      if (score >= 0) scored.push([score, e]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1].rel.localeCompare(b[1].rel));
    return scored.slice(0, 50).map(([, e]) => e);
  });

  // Clamp selection when the result list changes.
  $effect(() => {
    if (selected >= results.length) selected = Math.max(0, results.length - 1);
  });

  function pick(e: Entry) {
    onclose();
    navigateTo(e.path);
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      selected = Math.min(selected + 1, results.length - 1);
      scrollSelectedIntoView();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      selected = Math.max(selected - 1, 0);
      scrollSelectedIntoView();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[selected]) pick(results[selected]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onclose();
    }
  }

  function scrollSelectedIntoView() {
    queueMicrotask(() => {
      listEl
        ?.querySelector(".qo-item.selected")
        ?.scrollIntoView({ block: "nearest" });
    });
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="qo-backdrop" onclick={onclose}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="qo-panel" onclick={(e) => e.stopPropagation()}>
    <input
      bind:this={input}
      bind:value={query}
      placeholder="Go to file… (↑↓ to navigate, Enter to open)"
      onkeydown={onKeydown}
      oninput={() => (selected = 0)}
    />
    <div class="qo-list" bind:this={listEl}>
      {#each results as e, i}
        <button
          class="qo-item"
          class:selected={i === selected}
          onclick={() => pick(e)}
          onmousemove={() => (selected = i)}
        >
          <span class="qo-icon">{e.name.toLowerCase().endsWith(".md") ? "📝" : "📄"}</span>
          <span class="qo-name">{e.name}</span>
          <span class="qo-rel">{e.rel}</span>
        </button>
      {:else}
        <div class="qo-empty">No matching files</div>
      {/each}
    </div>
  </div>
</div>

<style>
  .qo-backdrop {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: rgba(0, 0, 0, 0.3);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding-top: 10vh;
  }
  .qo-panel {
    width: min(560px, 90vw);
    background: var(--topbar-bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.4);
    overflow: hidden;
    font-family: var(--font-ui);
  }
  input {
    width: 100%;
    box-sizing: border-box;
    background: var(--bg);
    color: var(--fg);
    border: none;
    border-bottom: 1px solid var(--border);
    padding: 12px 14px;
    font-size: 14px;
    outline: none;
  }
  .qo-list {
    max-height: 40vh;
    overflow-y: auto;
    padding: 4px;
  }
  .qo-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    color: var(--fg);
    padding: 6px 10px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
    font-family: inherit;
  }
  .qo-item.selected {
    background: var(--row-active);
  }
  .qo-icon {
    flex-shrink: 0;
  }
  .qo-name {
    flex-shrink: 0;
    font-weight: 500;
  }
  .qo-rel {
    color: var(--muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .qo-empty {
    padding: 16px;
    text-align: center;
    color: var(--muted);
    font-size: 13px;
  }
</style>
