<script lang="ts" generics="T">
  // Cards in as many ~380 px columns as fit. Each card goes to the shortest column, in the user's
  // order, so columns stay even. Placement is only recalculated when the column count or the set of
  // cards changes, never while a card grows or shrinks, so nothing jumps under the pointer.
  // With `fill`, the columns reach the bottom of the space they're given (or the tallest column): the
  // last card of each column grows to it, its content staying at the top.
  import { untrack, type Snippet } from "svelte";

  let {
    items,
    key,
    item,
    minWidth = 380,
    fill = false,
    lastWhenSingle = [],
  }: {
    items: T[];
    key: (t: T) => string;
    item: Snippet<[T]>;
    minWidth?: number;
    fill?: boolean;
    /** Keys moved to the end when everything is in one column (a long card shouldn't push the rest down) */
    lastWhenSingle?: string[];
  } = $props();

  let width = $state(0);
  // As many columns as fit, but at most 4: on a very wide screen a few cards spread over 5+ columns
  // would each be stretched into a tall, mostly empty card
  const n = $derived(Math.max(1, Math.min(Math.floor((width + 16) / (minWidth + 16)), 4)));
  const ordered = $derived(
    n === 1 && lastWhenSingle.length ? [...items.filter((i) => !lastWhenSingle.includes(key(i))), ...items.filter((i) => lastWhenSingle.includes(key(i)))] : items,
  );
  /** Last measured height of each card (plain object: measuring must not trigger a re-layout) */
  const heights: Record<string, number> = {};
  /** Each card's cell, so a layout reads the heights as they are right then */
  const cells: Record<string, HTMLElement> = {};
  const heightOf = (k: string) => (cells[k] ? (heights[k] = naturalHeight(cells[k])) : (heights[k] ?? 300));
  let placement = $state<Record<string, number>>({});

  $effect(() => {
    const cols = n;
    const keys = ordered.map(key);
    untrack(() => {
      const colHeights = Array(cols).fill(0);
      const next: Record<string, number> = {};
      for (const k of keys) {
        const c = colHeights.indexOf(Math.min(...colHeights));
        next[k] = c;
        colHeights[c] += heightOf(k) + 16;
      }
      placement = next;
    });
  });

  const columns = $derived(Array.from({ length: n }, (_, c) => ordered.filter((it) => (placement[key(it)] ?? 0) === c)));

  /**
   * A card's natural height: where its content ends, not how far a stretched last card reaches, so
   * placement never depends on the stretching.
   */
  function naturalHeight(cell: HTMLElement): number {
    const card = cell.firstElementChild as HTMLElement | null;
    // The lowest visible child (hidden ones measure as zero)
    const bottoms = card ? [...card.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.bottom) : [];
    if (!card || !bottoms.length) return cell.offsetHeight;
    return Math.ceil(Math.max(...bottoms) - card.getBoundingClientRect().top + parseFloat(getComputedStyle(card).paddingBottom || "0"));
  }

  /** Records a card's height; the first real measurements re-place the cards once. */
  function measure(k: string) {
    return (node: HTMLElement) => {
      let first = !(k in heights);
      // Measured on the next frame: changing layout inside the observer's own callback makes the
      // browser report a "ResizeObserver loop" error
      let frame = 0;
      const ro = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (!node.isConnected) return;
          heights[k] = naturalHeight(node);
          if (first) {
            first = false;
            relayoutSoon();
          }
        });
      });
      cells[k] = node;
      ro.observe(node);
      return () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        if (cells[k] === node) delete cells[k];
      };
    };
  }
  let pending = false;
  function relayoutSoon() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const colHeights = Array(n).fill(0);
      const next: Record<string, number> = {};
      for (const it of ordered) {
        const k = key(it);
        const c = colHeights.indexOf(Math.min(...colHeights));
        next[k] = c;
        colHeights[c] += heightOf(k) + 16;
      }
      if (JSON.stringify(next) !== JSON.stringify(placement)) placement = next;
    });
  }
</script>

<div class={["masonry", { fill: fill && n > 1 }]} bind:clientWidth={width} style:--n={n}>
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
  .masonry.fill {
    flex: 1;
    align-items: stretch;
  }
  .fill .cell:last-child {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .fill .cell:last-child > :global(.card) {
    flex: 1;
  }
</style>
