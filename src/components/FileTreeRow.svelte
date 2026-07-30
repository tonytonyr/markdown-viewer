<script lang="ts">
  import type { TreeNode } from "$lib/state/types";
  import { currentPath, navigateTo } from "$lib/state/app";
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
  let expanded = $state(isRoot);

  function select(ev: MouseEvent) {
    ev.stopPropagation();
    if (node.kind === "file") {
      navigateTo(node.path);
    } else {
      expanded = !expanded;
    }
  }
</script>

{#if node.kind === "dir"}
  <button
    class="tree-row dir"
    style="padding-left:{depth * 14 + 8}px"
    onclick={select}
    aria-expanded={expanded}
  >
    <span class="chevron">{expanded ? "▾" : "▸"}</span>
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
    class="tree-row file"
    class:active={$currentPath === node.path}
    style="padding-left:{depth * 14 + 8 + 14}px"
    onclick={select}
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