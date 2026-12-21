<script lang="ts">
  // The phone's HomeCard: rounded container, quiet title, one action on the right.
  import type { Snippet } from "svelte";
  let { title, action, children, wide = false }: { title?: string; action?: Snippet; children: Snippet; wide?: boolean } =
    $props();
</script>

<section class={["card", { wide }]}>
  {#if title || action}
    <header>
      {#if title}<h2>{title}</h2>{/if}
      <div class="spacer"></div>
      {@render action?.()}
    </header>
  {/if}
  {@render children()}
</section>

<style>
  .card {
    background: var(--surface-container);
    border-radius: 24px;
    padding: 20px;
    min-width: 0;
    break-inside: avoid;
    margin-bottom: 16px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    margin-bottom: 12px;
  }
  h2 {
    font-size: 1.05rem;
    font-weight: 500;
    color: var(--on-surface-variant);
  }
</style>
