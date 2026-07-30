<script lang="ts">
  import type { TreeNode } from "$lib/state/types";
  import FileTreeRow from "./FileTreeRow.svelte";

  interface Props {
    root: TreeNode;
  }

  let { root }: Props = $props();

  let treeEl: HTMLDivElement | undefined = $state();

  // ---- Keyboard navigation: arrows, Home/End, type-ahead ----

  function rows(): HTMLButtonElement[] {
    return Array.from(treeEl?.querySelectorAll<HTMLButtonElement>(".tree-row") ?? []);
  }

  function focusRow(list: HTMLButtonElement[], i: number) {
    const row = list[Math.max(0, Math.min(i, list.length - 1))];
    row?.focus();
    row?.scrollIntoView({ block: "nearest" });
  }

  /** Indentation (px) encodes depth; used to find a row's parent directory. */
  function indentOf(row: HTMLButtonElement): number {
    return parseInt(row.style.paddingLeft || "0", 10);
  }

  let typeahead = "";
  let typeaheadTimer: ReturnType<typeof setTimeout> | undefined;

  function onKeydown(e: KeyboardEvent) {
    const active = document.activeElement as HTMLButtonElement | null;
    if (!active || !active.classList.contains("tree-row")) return;
    const list = rows();
    const idx = list.indexOf(active);
    if (idx < 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusRow(list, idx + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(list, idx - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusRow(list, 0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusRow(list, list.length - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const isDir = active.classList.contains("dir");
      if (isDir && active.getAttribute("aria-expanded") === "false") {
        active.click(); // expand
      } else {
        focusRow(list, idx + 1); // into the folder / next row
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const isDir = active.classList.contains("dir");
      if (isDir && active.getAttribute("aria-expanded") === "true") {
        active.click(); // collapse
      } else {
        // jump to the parent: nearest previous row with less indentation
        const myIndent = indentOf(active);
        for (let i = idx - 1; i >= 0; i--) {
          if (indentOf(list[i]) < myIndent) {
            focusRow(list, i);
            break;
          }
        }
      }
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // type-ahead: jump to the next row whose name starts with what was typed
      typeahead += e.key.toLowerCase();
      clearTimeout(typeaheadTimer);
      typeaheadTimer = setTimeout(() => (typeahead = ""), 600);
      const names = list.map(
        (r) => r.querySelector(".label")?.textContent?.toLowerCase() ?? ""
      );
      // search after the current row first, then wrap
      for (let step = 1; step <= list.length; step++) {
        const i = (idx + step) % list.length;
        if (names[i].startsWith(typeahead)) {
          focusRow(list, i);
          break;
        }
      }
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="tree" role="tree" tabindex="-1" bind:this={treeEl} onkeydown={onKeydown}>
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
