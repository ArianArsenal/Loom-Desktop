<script lang="ts">
  // Code: monospace text with its language (shown, and kept for the phone) and a copy button. Tab
  // indents by two spaces. Keywords, strings, numbers and comments are coloured like on the phone: the
  // typed text is see-through over a coloured copy of it.
  import { autosize } from "$lib/ui/autosize";
  import type { Block } from "../../data/spaces";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { useEditor } from "../editorState.svelte";
  import { highlight } from "../syntax";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const LANGUAGES = ["Plain text", "Kotlin", "Java", "Python", "JavaScript", "TypeScript", "C", "C++", "C#", "Go", "Rust", "Swift", "SQL", "HTML", "CSS", "JSON", "Shell"];
  const locked = $derived(ed.isReadOnly(block.id));
  const html = $derived(highlight(block.content, block.secondaryContent));
  let pre: HTMLPreElement | undefined = $state();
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
  <div class="area">
  <pre aria-hidden="true" bind:this={pre}>{@html html}</pre>
  <textarea
    aria-label="Code"
    onscroll={(e) => pre && (pre.scrollLeft = e.currentTarget.scrollLeft)}
    rows="2"
    use:autosize={block.content}
    spellcheck="false"
    placeholder="// write code here"
    value={block.content}
    readonly={locked}
    {onkeydown}
    oninput={(e) => ed.update(block.id, { content: e.currentTarget.value }, `code:${block.id}`)}></textarea>
  </div>
</div>

<style>
  /* The phone's code surface: dark in both themes */
  .code-block {
    margin: 6px 0;
    border-radius: 12px;
    background: #1e1e1e;
    color: #d4d4d4;
    overflow: hidden;
  }
  .area {
    position: relative;
  }
  pre {
    position: absolute;
    inset: 0;
    margin: 0;
    overflow: hidden;
    pointer-events: none;
  }
  pre,
  textarea {
    padding: 10px 14px;
    font: 0.88rem/1.5 var(--mono);
    white-space: pre;
    tab-size: 2;
    word-wrap: normal;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  select {
    border: none;
    background: transparent;
    color: #9e9e9e;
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
    color: transparent;
    caret-color: #fff;
    outline: none;
    overflow-x: auto;
    overflow-y: hidden;
    position: relative;
  }
  textarea::placeholder {
    color: #7a7a7a;
  }
  textarea::selection {
    background: rgba(97, 175, 239, 0.35);
    color: transparent;
  }
</style>
