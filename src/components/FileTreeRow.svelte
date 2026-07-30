<script lang="ts">
  import type { TreeNode } from "$lib/state/types";
  import { isViewable } from "$lib/state/types";
  import {
    currentPath,
    navigateTo,
    expandedDirs,
    toggleDir,
    replaceNode,
    status,
  } from "$lib/state/app";
  import { ipc } from "$lib/ipc";
  import { untrack } from "svelte";
  import FileTreeRow from "./FileTreeRow.svelte";

  interface Props {
    node: TreeNode;
    depth?: number;
  }

  let { node, depth = 0 }: Props = $props();

  // Root folder (depth 0) starts expanded; subdirectories collapsed.
  // Capture depth once (it's fixed per row instance) without reactivity.
  const isRoot = untrack(() => depth === 0);

  // Expansion lives in a shared store so navigation (wikilinks, back/forward,
  // quick-open) can reveal the active file by expanding its ancestors.
  let expanded = $derived(isRoot || $expandedDirs.has(node.path));

  let loading = $state(false);

  async function select(ev: MouseEvent) {
    ev.stopPropagation();
    if (node.kind === "file") {
      navigateTo(node.path);
      return;
    }
    // Depth-capped directory: fetch its subtree on first expand.
    if (!expanded && node.capped && node.children.length === 0 && !loading) {
      loading = true;
      try {
        const sub = await ipc.expandDir(node.path);
        replaceNode(node.path, sub);
      } catch (e) {
        status.set("Error expanding folder: " + (e as Error).message);
      } finally {
        loading = false;
      }
    }
    if (!isRoot) toggleDir(node.path);
  }

  // Reveal: when this row becomes the active file, scroll it into view.
  let el: HTMLButtonElement | undefined = $state();
  $effect(() => {
    if (node.kind === "file" && $currentPath === node.path && el) {
      el.scrollIntoView({ block: "nearest" });
    }
  });

  let viewable = $derived(node.kind === "dir" || isViewable(node.path));
</script>

{#if node.kind === "dir"}
  <button
    class="tree-row dir"
    style="padding-left:{depth * 14 + 8}px"
    onclick={select}
    aria-expanded={expanded}
  >
    <span class="chevron">{loading ? "⏳" : expanded ? "▾" : "▸"}</span>
    <span class="icon">📁</span>
    <span class="label">{node.name}</span>
  </button>
  {#if expanded}
    {#each node.children ?? [] as child (child.path)}
      <FileTreeRow node={child} depth={depth + 1} />
    {/each}
  {/if}
{:else}
  <button
    bind:this={el}
    class="tree-row file"
    class:active={$currentPath === node.path}
    class:dim={!viewable}
    style="padding-left:{depth * 14 + 8 + 14}px"
    onclick={select}
    title={viewable ? undefined : "Binary file — cannot be displayed"}
  >
    <span class="icon">{node.name.endsWith(".md") ? "📝" : "📄"}</span>
    <span class="label">{node.name}</span>
  </button>
{/if}

<style>
  .tree-row {
    display: flex;
    align-items: center;
    gap: 4px;
    width: max-content;
    min-width: 100%;
    background: none;
    border: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
    padding-top: 3px;
    padding-bottom: 3px;
    padding-right: 8px;
    font-size: 13px;
    line-height: 1.4;
    white-space: nowrap;
  }
  .tree-row:hover {
    background: var(--row-hover);
  }
  .tree-row.active {
    background: var(--row-active);
  }
  .tree-row.dim {
    opacity: 0.45;
  }
  .chevron {
    width: 10px;
    font-size: 9px;
    color: var(--muted);
    flex-shrink: 0;
  }
  .icon {
    flex-shrink: 0;
  }
  .label {
    /* labels render fully; horizontal scroll handled by the sidebar */
    flex: 1 1 auto;
  }
</style>
