<script lang="ts" generics="T">
  // Cards in as many ~380 px columns as fit. Each card goes to the shortest column, in the user's
  // order, so columns stay even. Placement is only recalculated when the column count or the set of
  // cards changes, never while a card grows or shrinks, so nothing jumps under the pointer.
  import { untrack, type Snippet } from "svelte";

  let { items, key, item, minWidth = 380 }: { items: T[]; key: (t: T) => string; item: Snippet<[T]>; minWidth?: number } =
    $props();

  let width = $state(0);
  const n = $derived(Math.max(1, Math.floor((width + 16) / (minWidth + 16))));
  /** Last measured height of each card (plain object: measuring must not trigger a re-layout) */
  const heights: Record<string, number> = {};
  let placement = $state<Record<string, number>>({});

  $effect(() => {
    const cols = n;
    const keys = items.map(key);
    untrack(() => {
      const fill = Array(cols).fill(0);
      const next: Record<string, number> = {};
      for (const k of keys) {
        const c = fill.indexOf(Math.min(...fill));
        next[k] = c;
        fill[c] += (heights[k] ?? 300) + 16;
      }
      placement = next;
    });
  });

  const columns = $derived(Array.from({ length: n }, (_, c) => items.filter((it) => (placement[key(it)] ?? 0) === c)));

  /** Records a card's height; the first real measurements re-place the cards once. */
  function measure(k: string) {
    return (node: HTMLElement) => {
      let first = !(k in heights);
      const ro = new ResizeObserver(() => {
        heights[k] = node.offsetHeight;
        if (first) {
          first = false;
          relayoutSoon();
        }
      });
      ro.observe(node);
      return () => ro.disconnect();
    };
  }
  let pending = false;
  function relayoutSoon() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const fill = Array(n).fill(0);
      const next: Record<string, number> = {};
      for (const it of items) {
        const k = key(it);
        const c = fill.indexOf(Math.min(...fill));
        next[k] = c;
        fill[c] += (heights[k] ?? 300) + 16;
      }
      if (JSON.stringify(next) !== JSON.stringify(placement)) placement = next;
    });
  }
</script>

<div class="masonry" bind:clientWidth={width} style:--n={n}>
  {#each columns as col, c (c)}
    <div class="col">
      {#each col as it (key(it))}
        <div class="cell" {@attach measure(key(it))}>{@render item(it)}</div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .masonry {
    display: grid;
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    gap: 16px;
    align-items: start;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .cell :global(.card) {
    margin-bottom: 0;
  }
</style>
