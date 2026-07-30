<script lang="ts">
  import { ipc, type SearchHit } from "$lib/ipc";
  import { rootPath } from "$lib/state/app";
  import { get } from "svelte/store";

  interface Props {
    onclose: () => void;
    onpick: (hit: SearchHit, query: string) => void;
  }
  let { onclose, onpick }: Props = $props();

  let query = $state("");
  let hits: SearchHit[] = $state([]);
  let searching = $state(false);
  let searched = $state(false);
  let selected = $state(0);
  let input: HTMLInputElement | undefined = $state();
  let listEl: HTMLDivElement | undefined = $state();

  $effect(() => {
    input?.focus();
  });

  let debounce: ReturnType<typeof setTimeout> | undefined;
  function onInput() {
    selected = 0;
    clearTimeout(debounce);
    debounce = setTimeout(run, 250);
  }

  let runId = 0;
  async function run() {
    const root = get(rootPath);
    const q = query.trim();
    if (!root || q.length < 2) {
      hits = [];
      searched = false;
      return;
    }
    const id = ++runId;
    searching = true;
    try {
      const res = await ipc.searchFiles(root, q);
      if (id !== runId) return; // superseded by a newer query
      hits = res;
      searched = true;
    } catch {
      if (id === runId) hits = [];
    } finally {
      if (id === runId) searching = false;
    }
  }

  function fileName(p: string): string {
    return p.replace(/\\/g, "/").split("/").filter(Boolean).pop() ?? p;
  }

  function relDir(p: string): string {
    const root = (get(rootPath) ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
    const norm = p.replace(/\\/g, "/");
    const rel = norm.toLowerCase().startsWith(root.toLowerCase())
      ? norm.slice(root.length).replace(/^\//, "")
      : norm;
    const parts = rel.split("/");
    parts.pop();
    return parts.join("/");
  }

  /** Split a hit line into [before, match, after] for highlighting. */
  function splitMatch(text: string): [string, string, string] {
    const q = query.trim();
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0 || !q) return [text, "", ""];
    return [text.slice(0, idx), text.slice(idx, idx + q.length), text.slice(idx + q.length)];
  }

  function pick(hit: SearchHit) {
    onpick(hit, query.trim());
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      selected = Math.min(selected + 1, hits.length - 1);
      scrollSelectedIntoView();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      selected = Math.max(selected - 1, 0);
      scrollSelectedIntoView();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hits[selected]) pick(hits[selected]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onclose();
    }
  }

  function scrollSelectedIntoView() {
    queueMicrotask(() => {
      listEl
        ?.querySelector(".sp-item.selected")
        ?.scrollIntoView({ block: "nearest" });
    });
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="sp-backdrop" onclick={onclose}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="sp-panel" onclick={(e) => e.stopPropagation()}>
    <input
      bind:this={input}
      bind:value={query}
      placeholder="Search in folder… (min 2 characters)"
      onkeydown={onKeydown}
      oninput={onInput}
    />
    <div class="sp-list" bind:this={listEl}>
      {#each hits as hit, i (hit.path + ":" + hit.line + ":" + i)}
        {@const [before, match, after] = splitMatch(hit.text)}
        <button
          class="sp-item"
          class:selected={i === selected}
          onclick={() => pick(hit)}
          onmousemove={() => (selected = i)}
        >
          <span class="sp-file">{fileName(hit.path)}<span class="sp-line">:{hit.line}</span></span>
          <span class="sp-dir">{relDir(hit.path)}</span>
          <span class="sp-text">{before}<mark>{match}</mark>{after}</span>
        </button>
      {:else}
        <div class="sp-empty">
          {#if searching}
            Searching…
          {:else if searched}
            No matches
          {:else}
            Type at least 2 characters to search all markdown/text files
          {/if}
        </div>
      {/each}
      {#if hits.length >= 500}
        <div class="sp-cap">Showing the first 500 matches — refine the query.</div>
      {/if}
    </div>
  </div>
</div>

<style>
  .sp-backdrop {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: rgba(0, 0, 0, 0.3);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding-top: 10vh;
  }
  .sp-panel {
    width: min(680px, 92vw);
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
  .sp-list {
    max-height: 50vh;
    overflow-y: auto;
    padding: 4px;
  }
  .sp-item {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: 10px;
    row-gap: 1px;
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
  .sp-item.selected {
    background: var(--row-active);
  }
  .sp-file {
    font-weight: 500;
    white-space: nowrap;
  }
  .sp-line {
    color: var(--muted);
    font-weight: 400;
  }
  .sp-dir {
    color: var(--muted);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    align-self: center;
  }
  .sp-text {
    grid-column: 1 / -1;
    color: var(--muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sp-text mark {
    background: #b58900;
    color: #1e1e1e;
    border-radius: 2px;
  }
  .sp-empty,
  .sp-cap {
    padding: 16px;
    text-align: center;
    color: var(--muted);
    font-size: 13px;
  }
  .sp-cap {
    padding: 8px;
    font-size: 11px;
  }
</style>
