<script lang="ts">
  // A panel sliding in from the right (the phone's bottom sheets, laid out for a laptop).
  import type { Snippet } from "svelte";
  import SnackbarHost from "./SnackbarHost.svelte";
  import { layers } from "./snackbar.svelte";
  import Icon from "./Icon.svelte";

  let { open = $bindable(false), title, header, children }: { open?: boolean; title: string; header?: Snippet; children: Snippet } = $props();
  let el: HTMLDialogElement | undefined = $state();

  let layer = $state(0);
  $effect(() => {
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      layer = layers.open();
    }
    if (!open && el.open) el.close();
    if (!open && layer) {
      layers.close(layer);
      layer = 0;
    }
  });
  // Closed by unmounting while open
  $effect(() => () => {
    if (layer) layers.close(layer);
  });
</script>

<dialog
  bind:this={el}
  class="panel"
  aria-label={title}
  onclose={() => (open = false)}
  onclick={(e) => {
    // A click on the dimmed backdrop (outside the panel box) closes it
    if (e.target === el) open = false;
  }}>
  {#if open}
    <div class="inner">
      <header>
        <h2>{title}</h2>
        {@render header?.()}
        <button class="icon-btn" aria-label="Close" onclick={() => (open = false)}><Icon name="close" /></button>
      </header>
      <div class="body">{@render children()}</div>
    </div>
    {#if layer}<SnackbarHost {layer} />{/if}
  {/if}
</dialog>

<style>
  .panel {
    margin: 0 0 0 auto;
    height: 100vh;
    max-height: 100vh;
    width: min(640px, 100vw);
    max-width: 100vw;
    padding: 0;
    border: none;
    border-radius: 24px 0 0 24px;
    background: var(--surface-container-low);
    color: var(--on-surface);
  }
  .panel::backdrop {
    background: var(--scrim);
  }
  .inner {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 20px 20px 8px 24px;
  }
  h2 {
    flex: 1;
    font-size: 1.35rem;
    font-weight: 700;
  }
  .body {
    flex: 1;
    overflow-y: auto;
    padding: 8px 24px 32px;
  }
</style>
