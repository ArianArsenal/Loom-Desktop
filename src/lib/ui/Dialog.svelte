<script lang="ts">
  // The phone's dialog format: bold title, content, Cancel + filled confirm on the right.
  import type { Snippet } from "svelte";
  import SnackbarHost from "./SnackbarHost.svelte";
  import { layers } from "./snackbar.svelte";

  let {
    open = $bindable(false),
    title,
    confirmText = "Save",
    dismissText = "Cancel",
    confirmEnabled = true,
    destructive = false,
    onconfirm,
    onclose,
    extra,
    actions,
    children,
    width = 460,
    guard,
  }: {
    open?: boolean;
    title: string;
    confirmText?: string | null;
    dismissText?: string;
    confirmEnabled?: boolean;
    destructive?: boolean;
    onconfirm?: () => void | Promise<void>;
    onclose?: () => void;
    /** Left-aligned extra button (e.g. a red Delete) */
    extra?: Snippet;
    /** Replaces the whole button row (Cancel stays available through Esc) */
    actions?: Snippet;
    children?: Snippet;
    width?: number;
    /** True when closing would lose changes: Cancel and Esc ask first */
    guard?: () => boolean;
  } = $props();
  let asking = $state(false);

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

  function close() {
    if (guard?.() && !asking) return void (asking = true);
    discard();
  }
  function discard() {
    asking = false;
    open = false;
    onclose?.();
  }
  async function confirm(e: SubmitEvent) {
    e.preventDefault();
    if (!confirmEnabled) return;
    await onconfirm?.();
  }
</script>

<dialog bind:this={el} oncancel={(e) => { if (guard?.()) { e.preventDefault(); asking = true; } }} onclose={() => open && discard()} style:width="{width}px">
  {#if open}
    <form onsubmit={confirm}>
      <h2>{title}</h2>
      <div class="content">{@render children?.()}</div>
      {#if asking}
        <div class="ask" role="alert">
          <span class="spacer">Discard your changes?</span>
          <button type="button" class="btn text" onclick={() => (asking = false)}>Keep editing</button>
          <button type="button" class="btn danger" onclick={discard}>Discard</button>
        </div>
      {/if}
      <div class="actions">
        {#if actions}
          {@render actions()}
        {:else}
          {@render extra?.()}
          <div class="spacer"></div>
          <button type="button" class={["btn", "text", { neutral: destructive }]} onclick={close}>{dismissText}</button>
          {#if confirmText}
            <button type="submit" class={["btn", { danger: destructive }]} disabled={!confirmEnabled}>{confirmText}</button>
          {/if}
        {/if}
      </div>
    </form>
    {#if layer}<SnackbarHost {layer} />{/if}
  {/if}
</dialog>

<style>
  .ask {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--error) 12%, transparent);
  }
  dialog {
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 48px);
    border: none;
    border-radius: 28px;
    padding: 24px;
    background: var(--surface-container-high);
    color: var(--on-surface);
    overflow: hidden;
  }
  /* A tall dialog in a short window: only its content scrolls, the buttons stay in view */
  form {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 96px);
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  h2 {
    font-size: 1.35rem;
    font-weight: 700;
    margin-bottom: 16px;
  }
  .content {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    overflow-y: auto;
    /* Room for focus rings at the edges of the scrolling area */
    padding: 3px;
    margin: -3px;
  }
  h2,
  .actions,
  .ask {
    flex: none;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 24px;
  }
</style>
