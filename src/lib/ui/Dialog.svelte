<script lang="ts">
  // The phone's dialog format: bold title, content, Cancel + filled confirm on the right.
  import type { Snippet } from "svelte";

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
    children,
    width = 460,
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
    children?: Snippet;
    width?: number;
  } = $props();

  let el: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  });

  function close() {
    open = false;
    onclose?.();
  }
  async function confirm(e: SubmitEvent) {
    e.preventDefault();
    if (!confirmEnabled) return;
    await onconfirm?.();
  }
</script>

<dialog bind:this={el} onclose={() => open && close()} style:width="{width}px">
  {#if open}
    <form onsubmit={confirm}>
      <h2>{title}</h2>
      <div class="content">{@render children?.()}</div>
      <div class="actions">
        {@render extra?.()}
        <div class="spacer"></div>
        <button type="button" class="btn text" onclick={close}>{dismissText}</button>
        {#if confirmText}
          <button type="submit" class={["btn", { danger: destructive }]} disabled={!confirmEnabled}>{confirmText}</button>
        {/if}
      </div>
    </form>
  {/if}
</dialog>

<style>
  dialog {
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 48px);
    border: none;
    border-radius: 28px;
    padding: 24px;
    background: var(--surface-container-high);
    color: var(--on-surface);
    overflow: auto;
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
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 24px;
  }
</style>
