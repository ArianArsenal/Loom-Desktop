<script lang="ts">
  // A space's blocks, editable: the block list, the "/" menu, the text style bar, and a click below the
  // last block to keep writing.
  import { newBlock, TEXT_TYPES } from "../data/spaces";
  import BlockList from "./BlockList.svelte";
  import { provideEditor, type Editor } from "./editorState.svelte";
  import FormatBar from "./FormatBar.svelte";
  import SlashMenu from "./SlashMenu.svelte";

  /** `compact`: no empty area below (a card on Home or Health) */
  let { editor, compact = false }: { editor: Editor; compact?: boolean } = $props();
  // svelte-ignore state_referenced_locally
  provideEditor(editor);

  function writeAtEnd() {
    if (editor.readOnly) return;
    const last = editor.blocks.at(-1);
    if (last && last.type === "TEXT" && TEXT_TYPES.includes(last.type) && !last.content) editor.focus(last.id, 0);
    else editor.insertAfter(last?.id ?? null, newBlock("TEXT"));
  }
</script>

<div class={["editor", { compact }]} role="group" aria-label="Page content">
  <BlockList blocks={editor.blocks} />
  {#if !editor.readOnly && !compact}
    <button type="button" class="below" tabindex="-1" aria-label="Write at the end" onclick={writeAtEnd}></button>
  {/if}
</div>
<SlashMenu />
<FormatBar />

<style>
  .editor {
    display: flex;
    flex-direction: column;
    padding-left: 26px;
    min-height: 200px;
  }
  .editor.compact {
    min-height: 0;
  }
  .below {
    flex: 1;
    min-height: 140px;
    border: none;
    background: transparent;
    cursor: text;
  }
</style>
