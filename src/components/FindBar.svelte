<script lang="ts">
  import { currentContent } from "$lib/state/app";

  interface Props {
    onclose: () => void;
    /** Pre-filled query (e.g. arriving from folder-wide search). */
    initialQuery?: string;
  }
  let { onclose, initialQuery = "" }: Props = $props();

  // Deliberate: the prop seeds the query once; the component is re-keyed by
  // the parent when a new initial query should apply.
  // svelte-ignore state_referenced_locally
  let query = $state(initialQuery);
  let input: HTMLInputElement | undefined = $state();
  let matches: HTMLElement[] = $state([]);
  let idx = $state(0);

  $effect(() => {
    input?.focus();
    input?.select();
    return () => clearMarks();
  });

  // Re-run when the displayed document changes (e.g. navigation landed after
  // this bar opened with a query, or a live edit re-rendered the preview).
  $effect(() => {
    void $currentContent;
    if (query.trim()) {
      clearTimeout(debounce);
      debounce = setTimeout(run, 200);
    }
  });

  function preview(): HTMLElement | null {
    return document.querySelector(".md-preview");
  }

  function clearMarks() {
    const host = preview();
    if (!host) return;
    for (const mark of Array.from(host.querySelectorAll("mark.find-match"))) {
      const parent = mark.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(mark.textContent ?? ""), mark);
      parent.normalize();
    }
    matches = [];
    idx = 0;
  }

  /** Wrap every case-insensitive occurrence of `query` in the preview's text
   *  nodes with <mark>. Matches within a single text node only. */
  function run() {
    clearMarks();
    const host = preview();
    const q = query.trim();
    if (!host || q.length === 0) return;

    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const tag = n.parentElement?.tagName;
        if (tag === "SCRIPT" || tag === "STYLE") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const textNodes: Text[] = [];
    let n: Node | null;
    while ((n = walker.nextNode())) textNodes.push(n as Text);

    const ql = q.toLowerCase();
    const found: HTMLElement[] = [];
    for (const node of textNodes) {
      let text = node.nodeValue ?? "";
      let from = 0;
      let hit = text.toLowerCase().indexOf(ql, from);
      if (hit < 0) continue;
      // split/wrap repeatedly within this node
      let current: Text = node;
      while (hit >= 0) {
        const matchNode = current.splitText(hit);
        const rest = matchNode.splitText(q.length);
        const mark = document.createElement("mark");
        mark.className = "find-match";
        matchNode.parentNode?.replaceChild(mark, matchNode);
        mark.appendChild(matchNode);
        found.push(mark);
        current = rest;
        text = current.nodeValue ?? "";
        hit = text.toLowerCase().indexOf(ql);
      }
    }
    matches = found;
    idx = 0;
    activate();
  }

  function activate() {
    matches.forEach((m, i) => m.classList.toggle("current", i === idx));
    matches[idx]?.scrollIntoView({ block: "center" });
  }

  function step(delta: number) {
    if (matches.length === 0) return;
    idx = (idx + delta + matches.length) % matches.length;
    activate();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (matches.length === 0) run();
      else step(e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }

  function close() {
    clearMarks();
    onclose();
  }

  let debounce: ReturnType<typeof setTimeout> | undefined;
  function onInput() {
    clearTimeout(debounce);
    debounce = setTimeout(run, 150);
  }
</script>

<div class="find-bar">
  <input
    bind:this={input}
    bind:value={query}
    placeholder="Find in document…"
    onkeydown={onKeydown}
    oninput={onInput}
  />
  <span class="count">
    {matches.length === 0 ? (query ? "0" : "") : `${idx + 1}/${matches.length}`}
  </span>
  <button class="btn icon-btn" title="Previous (Shift+Enter)" onclick={() => step(-1)}>↑</button>
  <button class="btn icon-btn" title="Next (Enter)" onclick={() => step(1)}>↓</button>
  <button class="btn icon-btn" title="Close (Esc)" onclick={close}>✕</button>
</div>

<style>
  .find-bar {
    position: absolute;
    top: 8px;
    right: 20px;
    z-index: 100;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: var(--topbar-bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
    font-family: var(--font-ui);
  }
  input {
    width: 200px;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 13px;
    outline: none;
  }
  input:focus {
    border-color: var(--muted);
  }
  .count {
    font-size: 12px;
    color: var(--muted);
    min-width: 42px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  :global(mark.find-match) {
    background: #b58900;
    color: #1e1e1e;
    border-radius: 2px;
  }
  :global(mark.find-match.current) {
    background: #ff9632;
    outline: 2px solid #ff9632;
  }
</style>
