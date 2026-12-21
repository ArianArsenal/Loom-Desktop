<script lang="ts">
  // A list of blocks (the page, or what's inside a toggle or card), numbered lists counted per run.
  import type { Block } from "../data/spaces";
  import BlockRow from "./BlockRow.svelte";

  let { blocks, depth = 0 }: { blocks: Block[]; depth?: number } = $props();
  const numbers = $derived.by(() => {
    let n = 0;
    return blocks.map((b) => (b.type === "NUMBER" ? ++n : ((n = 0), 0)));
  });
</script>

{#each blocks as b, i (b.id)}
  <BlockRow block={b} {depth} number={numbers[i]} />
{/each}
