<script lang="ts">
  // Code: monospace text with its language (shown, and kept for the phone) and a copy button. Tab
  // indents by two spaces.
  import { autosize } from "$lib/ui/autosize";
  import type { Block } from "../../data/spaces";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { useEditor } from "../editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const LANGUAGES = ["Plain text", "Kotlin", "Java", "Python", "JavaScript", "TypeScript", "C", "C++", "C#", "Go", "Rust", "Swift", "SQL", "HTML", "CSS", "JSON", "Shell"];
  const locked = $derived(ed.readOnly || block.isLocked);
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    document.execCommand("insertText", false, "  ");
  }
</script>

<div class="code-block">
  <div class="bar">
    <select aria-label="Language" value={block.secondaryContent || "Plain text"} disabled={locked} onchange={(e) => ed.update(block.id, { secondaryContent: e.currentTarget.value === "Plain text" ? "" : e.currentTarget.value })}>
      {#each LANGUAGES as l}<option value={l}>{l}</option>{/each}
    </select>
    <button type="button" class="btn text small-btn" onclick={async () => { await navigator.clipboard.writeText(block.content); snackbar.show("Code copied"); }}>Copy</button>
  </div>
  <textarea
    aria-label="Code"
    rows="2"
    use:autosize={block.content}
    spellcheck="false"
    placeholder="// write code here"
    value={block.content}
    readonly={locked}
    {onkeydown}
    oninput={(e) => ed.update(block.id, { content: e.currentTarget.value }, `code:${block.id}`)}></textarea>
</div>

<style>
  .code-block {
    margin: 6px 0;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 7%, transparent);
    overflow: hidden;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 8px;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  select {
    border: none;
    background: transparent;
    color: var(--on-surface-variant);
    font-family: var(--mono);
    font-size: 0.78rem;
  }
  .small-btn {
    min-height: 26px;
    font-size: 0.78rem;
  }
  textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    min-height: 3.4em;
    field-sizing: content;
    resize: none;
    border: none;
    background: transparent;
    padding: 10px 14px;
    font: 0.88rem/1.5 var(--mono);
    color: var(--on-surface);
    outline: none;
    white-space: pre;
    overflow-x: auto;
    tab-size: 2;
  }
</style>
