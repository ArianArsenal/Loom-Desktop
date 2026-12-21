<script lang="ts">
  // Text, headings, bullets, numbered items, to-dos, quotes and callouts: one line with its marker.
  import type { Block } from "../../data/spaces";
  import { useEditor } from "../editorState.svelte";
  import TextLine from "../TextLine.svelte";

  let { block, number = 0 }: { block: Block; number?: number } = $props();
  const ed = useEditor();
  const placeholders: Record<string, string> = {
    TEXT: "Type “/” to add a block", HEADING: "Heading", HEADING_2: "Heading 2", HEADING_3: "Heading 3", HEADING_4: "Heading 4",
    BULLET: "List item", NUMBER: "List item", TODO: "To-do", QUOTE: "Quote", CALLOUT: "Callout",
  };
</script>

<div
  class={["text-block", block.type.toLowerCase(), { done: block.type === "TODO" && block.isChecked }]}
  style:--callout={block.type === "CALLOUT" && /^#[0-9a-f]{6}/i.test(block.secondaryContent) ? block.secondaryContent.slice(0, 7) : undefined}>
  {#if block.type === "BULLET"}
    <span class="marker" aria-hidden="true">•</span>
  {:else if block.type === "NUMBER"}
    <span class="marker num" aria-hidden="true">{number}.</span>
  {:else if block.type === "TODO"}
    <input
      type="checkbox"
      class="tick"
      aria-label={block.isChecked ? "Done" : "Not done"}
      checked={block.isChecked}
      disabled={ed.readOnly || block.isLocked}
      onchange={(e) => ed.update(block.id, { isChecked: e.currentTarget.checked })} />
  {:else if block.type === "CALLOUT"}
    <input
      class="call"
      aria-label="Callout icon"
      title="Type an emoji"
      value={block.icon || "💡"}
      readonly={ed.readOnly || block.isLocked}
      onfocus={(e) => e.currentTarget.select()}
      oninput={(e) => {
        const v = [...e.currentTarget.value.trim()].slice(-2).join("");
        if (v) ed.update(block.id, { icon: v });
      }} />
  {/if}
  <TextLine {block} placeholder={placeholders[block.type] ?? ""} />
</div>

<style>
  .text-block {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .marker {
    flex: none;
    width: 18px;
    text-align: center;
    line-height: 1.55;
    padding-top: 3px;
    color: var(--on-surface-variant);
  }
  .marker.num {
    width: auto;
    min-width: 18px;
  }
  .tick {
    flex: none;
    width: 18px;
    height: 18px;
    margin-top: 6px;
    accent-color: var(--primary);
  }
  .done :global(.line) {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .heading :global(.line) {
    font-size: 1.6rem;
    font-weight: 700;
    margin-top: 10px;
  }
  .heading_2 :global(.line) {
    font-size: 1.35rem;
    font-weight: 700;
    margin-top: 8px;
  }
  .heading_3 :global(.line) {
    font-size: 1.15rem;
    font-weight: 700;
    margin-top: 6px;
  }
  .heading_4 :global(.line) {
    font-size: 1.02rem;
    font-weight: 700;
  }
  .quote {
    border-left: 3px solid var(--primary);
    padding-left: 10px;
  }
  .quote :global(.line) {
    font-style: italic;
  }
  /* Its colour (secondaryContent "#RRGGBB" on the phone), faint behind the text */
  .callout {
    padding: 10px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--callout, var(--primary)) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--callout, var(--primary)) 30%, transparent);
  }
  .call {
    flex: none;
    width: 34px;
    border: none;
    background: transparent;
    font-size: 1.2rem;
    text-align: center;
    outline: none;
    padding: 0;
    cursor: pointer;
  }
</style>
