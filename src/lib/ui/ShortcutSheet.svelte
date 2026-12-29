<script lang="ts">
  // "?" (or Settings): every keyboard shortcut in one place.
  import Dialog from "./Dialog.svelte";
  import { snackbar } from "./snackbar.svelte";
  let { open = $bindable(false) }: { open?: boolean } = $props();
  const ROWS: [string, string][] = [
    ["Ctrl K", "Go to anything: pages, spaces, journal, tasks, habits, foods"],
    ["Ctrl N", "New: a task on Home or Tasks, an entry in Journal, a space in Spaces, a meal on Health, a task for the day in Calendar"],
    ["Ctrl F", "Find: in a space (with replace), or the page's search box"],
    ["Ctrl 1–6", "Home, Health, Calendar, Journal, Spaces, Settings"],
    ["Ctrl + / Ctrl − / Ctrl 0", "Zoom in, out, back to normal"],
    ["Shift F10 or Menu key", "The right-click menu of what has the focus"],
    ["← / →", "Previous / next month in Calendar"],
    ["Ctrl Z / Ctrl Y", "Undo / redo in a space"],
    ["F11", "Full screen"],
    ["?", "This list"],
  ];
</script>

<Dialog bind:open title="Keyboard shortcuts" confirmText={null} dismissText="Close" width={560}>
  <table>
    <tbody>
      {#each ROWS as [k, what]}<tr><td><kbd>{k}</kbd></td><td>{what}</td></tr>{/each}
    </tbody>
  </table>
  {#if snackbar.history.length}
    <p class="small muted">Recent messages</p>
    <ul class="recent">
      {#each snackbar.history as h}<li class="small"><span class="muted">{new Date(h.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span> {h.text}</li>{/each}
    </ul>
  {/if}
</Dialog>

<style>
  table {
    border-collapse: collapse;
    width: 100%;
  }
  td {
    padding: 6px 8px;
    vertical-align: top;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  td:first-child {
    white-space: nowrap;
  }
  .recent {
    margin: 0;
    padding-left: 18px;
  }
  kbd {
    font: inherit;
    font-size: 0.85rem;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
</style>
