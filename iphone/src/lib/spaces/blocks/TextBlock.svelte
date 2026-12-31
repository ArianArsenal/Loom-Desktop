<script lang="ts">
  // Text, headings, bullets, numbered items, to-dos, quotes and callouts: one line with its marker.
  import type { Block } from "../../data/spaces";
  import { useEditor } from "../editorState.svelte";
  import GlyphPicker from "../../ui/GlyphPicker.svelte";
  import Glyph from "../../ui/Glyph.svelte";
  import TextLine from "../TextLine.svelte";
  import { isRtl } from "../../ui/rtl";

  let { block, number = 0 }: { block: Block; number?: number } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  /** Locked: the cells can still be filled in, but rows and properties stay as they are */
  const use = $derived(ed.canUse(block.id));
  let emojiOpen = $state(false);
  let colorsOpen = $state(false);
  // The phone's default callout colour is green; these are quick picks, the last button takes any colour
  const CALLOUT_COLORS = ["#4CAF50", "#2196F3", "#FFC107", "#FF9800", "#F44336", "#E91E63", "#9C27B0", "#607D8B"];
  const calloutColor = $derived(/^#[0-9a-f]{6}/i.test(block.secondaryContent) ? block.secondaryContent.slice(0, 7).toUpperCase() : "#4CAF50");
  // A Persian (or other right-to-left) line puts its bullet, number or box on the right, next to the text
  const rtl = $derived(isRtl(block.content));
  const placeholders: Record<string, string> = {
    TEXT: "Type “/” to add a block", HEADING: "Heading", HEADING_2: "Heading 2", HEADING_3: "Heading 3", HEADING_4: "Heading 4",
    BULLET: "List item", NUMBER: "List item", TODO: "To-do", QUOTE: "Quote", CALLOUT: "Callout",
  };
</script>

<div
  class={["text-block", block.type.toLowerCase(), { done: block.type === "TODO" && block.isChecked }]}
  dir={rtl ? "rtl" : undefined}
  style:--callout={block.type === "CALLOUT" ? calloutColor : undefined}>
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
      disabled={!use}
      onchange={(e) => ed.update(block.id, { isChecked: e.currentTarget.checked })} />
  {:else if block.type === "CALLOUT"}
    <button type="button" class="call" aria-label="Callout icon {block.icon || '💡'}" title={locked ? "" : "Change the icon"} disabled={locked} onclick={() => (emojiOpen = true)}><Glyph value={block.icon || "💡"} size={20} /></button>
  {/if}
  <TextLine {block} placeholder={placeholders[block.type] ?? ""} />
  {#if block.type === "CALLOUT" && !locked}
    <div class="paint-wrap">
      <button type="button" class="paint" aria-label="Callout colour" title="Callout colour" aria-expanded={colorsOpen} style:color={calloutColor} onclick={() => (colorsOpen = !colorsOpen)}>●</button>
      {#if colorsOpen}
        <div class="paints" role="menu">
          {#each CALLOUT_COLORS as c}
            <button type="button" role="menuitemradio" aria-checked={calloutColor === c} aria-label="Colour {c}" class={{ on: calloutColor === c }} style:background={c} onclick={() => ((colorsOpen = false), ed.update(block.id, { secondaryContent: c }))}></button>
          {/each}
          <input type="color" aria-label="Any colour" value={calloutColor.toLowerCase()} onchange={(e) => ((colorsOpen = false), ed.update(block.id, { secondaryContent: e.currentTarget.value.toUpperCase() }))} />
        </div>
      {/if}
    </div>
  {/if}
</div>
{#if block.type === "CALLOUT"}
  <GlyphPicker bind:open={emojiOpen} value={block.icon || "💡"} onpick={(e) => ed.update(block.id, { icon: e })} title="Callout Icon" />
{/if}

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
    border-inline-start: 3px solid var(--primary);
    padding-inline-start: 10px;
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
    height: 32px;
    border: none;
    border-radius: 8px;
    background: transparent;
    font-size: 1.2rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    cursor: pointer;
  }
  .call:not(:disabled):hover {
    background: color-mix(in srgb, var(--callout) 20%, transparent);
  }
  .call:disabled {
    cursor: default;
    opacity: 1;
  }
  .paint-wrap {
    position: relative;
    flex: none;
  }
  .paint {
    width: 28px;
    height: 28px;
    border: none;
    border-radius: 50%;
    background: transparent;
    font-size: 1rem;
    opacity: 0;
  }
  .callout:hover .paint,
  .paint:focus-visible,
  .paint[aria-expanded="true"] {
    opacity: 1;
  }
  .paints {
    position: absolute;
    right: 0;
    top: 30px;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    width: 172px;
    padding: 8px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .paints button {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 2px solid transparent;
  }
  .paints button.on {
    border-color: var(--on-surface);
  }
  .paints input {
    width: 34px;
    height: 32px;
    border: none;
    background: transparent;
  }
</style>
