<script lang="ts">
  import type { TreeNode } from "$lib/state/types";
  import FileTreeRow from "./FileTreeRow.svelte";

  interface Props {
    root: TreeNode;
  }

  let { root }: Props = $props();
</script>

<div class="tree">
  <FileTreeRow node={root} />
</div>

<style>
  .tree {
    font-family: var(--font-ui);
    user-select: none;
    /* let the tree grow as wide as its content so the sidebar can scroll
       horizontally when labels exceed the panel width */
    width: max-content;
    min-width: 100%;
  }
</style>