<script lang="ts">
  // A toggle: its title, an arrow that folds the lines inside (remembered), and those lines.
  import { newBlock, type Block } from "../../data/spaces";
  import BlockList from "../BlockList.svelte";
  import { useEditor } from "../editorState.svelte";
  import TextLine from "../TextLine.svelte";

  let { block, depth = 0 }: { block: Block; depth?: number } = $props();
  const ed = useEditor();
</script>

<div class="toggle">
  <div class="head">
    <button
      type="button"
      class={["arrow", { open: block.isExpanded }]}
      aria-expanded={block.isExpanded}
      aria-label={block.isExpanded ? "Fold" : "Unfold"}
      onclick={() => ed.update(block.id, { isExpanded: !block.isExpanded })}>▶</button>
    <TextLine {block} placeholder="Toggle" />
  </div>
  {#if block.isExpanded}
    <!-- Deep down, each level indents less, so text never squeezes to a letter per line -->
    <div class="inside" style:padding-left={depth >= 3 ? "12px" : undefined}>
      {#if block.children.length}
        <BlockList blocks={block.children} depth={depth + 1} />
      {:else if !ed.isReadOnly(block.id)}
        <button type="button" class="empty small muted" onclick={() => ed.insertChild(block.id, newBlock("TEXT"))}>Empty toggle. Click to add a line.</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .head {
    display: flex;
    align-items: flex-start;
    gap: 4px;
  }
  .arrow {
    flex: none;
    width: 22px;
    height: 26px;
    margin-top: 2px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--on-surface-variant);
    font-size: 0.7rem;
    transition: transform 120ms;
  }
  .arrow.open {
    transform: rotate(90deg);
  }
  .arrow:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .head :global(.line) {
    font-weight: 600;
  }
  .inside {
    padding-left: 26px;
  }
  .empty {
    border: none;
    background: transparent;
    padding: 4px 0;
    text-align: start;
  }
</style>
