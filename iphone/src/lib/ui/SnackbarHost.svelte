<script lang="ts">
  import { layers, snackbar } from "./snackbar.svelte";

  /** 0 = the page; otherwise the dialog layer this host lives in */
  let { layer = 0 }: { layer?: number } = $props();
</script>

{#if snackbar.current && layers.top === layer}
  {@const m = snackbar.current}
  <div class="snack" role="status">
    <span>{m.text}</span>
    {#if m.action}
      <button
        class="btn text"
        onclick={() => {
          m.action?.();
          snackbar.dismiss();
        }}>{m.actionLabel}</button>
    {/if}
  </div>
{/if}

<style>
  .snack {
    position: fixed;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 16px;
    min-width: 280px;
    max-width: calc(100vw - 32px);
    padding: 10px 10px 10px 18px;
    border-radius: 12px;
    /* In the theme's own colours (a raised card), not the reversed light-on-dark of Android */
    background: var(--surface-container-highest);
    color: var(--on-surface);
    border: 1px solid var(--outline-variant);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.28);
    z-index: 100;
  }
  span {
    flex: 1;
  }
  .btn.text {
    color: var(--primary);
    font-weight: 600;
  }
</style>
