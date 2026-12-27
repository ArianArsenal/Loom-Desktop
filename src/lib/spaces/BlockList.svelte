<script lang="ts">
  // A list of blocks (the page, or what's inside a toggle or card), numbered lists counted per run.
  // A very long page draws its first 150 blocks, then more as you scroll near the end (laptop).
  import type { Block } from "../data/spaces";
  import BlockRow from "./BlockRow.svelte";
  import { useEditor } from "./editorState.svelte";

  let { blocks, depth = 0 }: { blocks: Block[]; depth?: number } = $props();
  const ed = useEditor();
  const numbers = $derived.by(() => {
    let n = 0;
    return blocks.map((b) => (b.type === "NUMBER" ? ++n : ((n = 0), 0)));
  });
  const STEP = 150;
  let limit = $state(STEP);
  // Everything is drawn while finding, picking or when the caret is past the drawn part
  const all = $derived(depth > 0 || ed.showAll || ed.selected.length > 0 || blocks.length <= limit);
  const shown = $derived(all ? blocks : blocks.slice(0, limit));
  $effect(() => {
    const id = ed.focusAt?.id;
    if (id && !all && blocks.findIndex((b) => b.id === id) >= limit) limit = blocks.length;
  });
  function more(node: HTMLElement) {
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (limit += STEP), { rootMargin: "800px" });
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }
</script>

{#each shown as b, i (b.id)}
  <BlockRow block={b} {depth} number={numbers[i]} />
{/each}
{#if !all}
  <div use:more class="more small muted" aria-hidden="true">{blocks.length - limit} more blocks…</div>
{/if}

<style>
  .more {
    padding: 12px 0;
    text-align: center;
  }
</style>
