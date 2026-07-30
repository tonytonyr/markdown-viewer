<script lang="ts">
  import { recents, removeRecent, type RecentEntry } from "$lib/state/recents";
  import { standalone, tree } from "$lib/state/app";

  interface Props {
    onOpenFolder: () => void;
    onOpenFile: () => void;
    onOpenRecent: (entry: RecentEntry) => void;
  }
  let { onOpenFolder, onOpenFile, onOpenRecent }: Props = $props();

  let hasFolder = $derived($tree !== null && !$standalone);

  function shortPath(p: string): string {
    const norm = p.replace(/\\/g, "/");
    const parts = norm.split("/").filter(Boolean);
    if (parts.length <= 3) return p;
    return "…/" + parts.slice(-3).join("/");
  }
</script>

<div class="welcome">
  <div class="w-logo">📄</div>
  <h1>mdv</h1>
  {#if hasFolder}
    <p class="w-hint">Select a file from the sidebar — or jump anywhere with <kbd>Ctrl</kbd>+<kbd>P</kbd></p>
  {:else}
    <p class="w-hint">A lightweight Markdown viewer. Point it at a folder and read.</p>
  {/if}

  <div class="w-actions">
    <button class="btn" onclick={onOpenFolder}>📂 Open Folder <span class="w-kbd">Ctrl+Shift+O</span></button>
    <button class="btn" onclick={onOpenFile}>📄 Open File <span class="w-kbd">Ctrl+O</span></button>
  </div>

  {#if $recents.length > 0}
    <div class="w-recents">
      <h2>Recent</h2>
      {#each $recents as r (r.kind + r.path)}
        <div class="w-recent-row">
          <button class="w-recent" onclick={() => onOpenRecent(r)} title={r.path}>
            <span class="w-recent-icon">{r.kind === "folder" ? "📂" : "📄"}</span>
            <span class="w-recent-name">{r.path.replace(/\\/g, "/").split("/").filter(Boolean).pop()}</span>
            <span class="w-recent-path">{shortPath(r.path)}</span>
          </button>
          <button
            class="w-remove"
            title="Remove from recents"
            onclick={() => removeRecent(r.path, r.kind)}
          >✕</button>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .welcome {
    max-width: 560px;
    margin: 0 auto;
    padding: 10vh 24px 48px;
    text-align: center;
    font-family: var(--font-ui);
    color: var(--fg);
  }
  .w-logo {
    font-size: 48px;
  }
  h1 {
    margin: 8px 0 4px;
    font-size: 28px;
    font-weight: 700;
  }
  .w-hint {
    color: var(--muted);
    font-size: 14px;
    margin: 0 0 24px;
  }
  kbd {
    background: var(--btn-bg);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 1px 5px;
    font-size: 11px;
    font-family: var(--font-ui);
  }
  .w-actions {
    display: flex;
    gap: 10px;
    justify-content: center;
    margin-bottom: 32px;
  }
  .w-actions .btn {
    padding: 8px 14px;
    font-size: 13px;
  }
  .w-kbd {
    color: var(--muted);
    font-size: 11px;
    margin-left: 6px;
  }
  .w-recents {
    text-align: left;
  }
  .w-recents h2 {
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
    margin: 0 0 8px;
  }
  .w-recent-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .w-recent {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    background: none;
    border: none;
    color: var(--fg);
    padding: 7px 10px;
    border-radius: 5px;
    cursor: pointer;
    font-size: 13px;
    font-family: inherit;
    text-align: left;
  }
  .w-recent:hover {
    background: var(--row-hover);
  }
  .w-recent-icon {
    flex-shrink: 0;
  }
  .w-recent-name {
    flex-shrink: 0;
    font-weight: 500;
  }
  .w-recent-path {
    color: var(--muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .w-remove {
    flex-shrink: 0;
    background: none;
    border: none;
    color: var(--muted);
    cursor: pointer;
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 11px;
    visibility: hidden;
  }
  .w-recent-row:hover .w-remove {
    visibility: visible;
  }
  .w-remove:hover {
    background: var(--row-hover);
    color: var(--fg);
  }
</style>
