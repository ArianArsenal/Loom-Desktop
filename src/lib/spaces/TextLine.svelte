<script lang="ts">
  // One editable line of a block, with its formatting drawn in. Typing keeps the phone's format spans in
  // step; Enter splits the line, Backspace at the start joins it to the line above, "/" on an empty line
  // opens the block menu, and the arrow keys move between lines.
  import { untrack } from "svelte";
  import { adjustFormats, insertAfter, removeBlock, splitFormats, TEXT_TYPES, toggleFormat, update, type Block } from "../data/spaces";
  import { useEditor } from "./editorState.svelte";
  import { matching } from "./blockTypes";
  import { plainText, selectionOffsets, setSelection, toHtml } from "./richText";

  let {
    block,
    placeholder = "",
    cls = "",
    /** Called instead of the usual split when Enter is pressed (toggle and card titles) */
    onenter,
  }: { block: Block; placeholder?: string; cls?: string; onenter?: () => void } = $props();

  const ed = useEditor();
  let el: HTMLDivElement | undefined = $state();
  let shown = "";

  // Draw the text when it changed from outside (load, Undo, formatting), not while it's being typed
  $effect(() => {
    const source = block.content + "\u0000" + JSON.stringify(block.textFormats);
    if (!el || source === shown) return;
    const focused = document.activeElement === el;
    const caret = focused ? selectionOffsets(el) : null;
    el.innerHTML = toHtml(block.content, block.textFormats);
    shown = source;
    if (caret) setSelection(el, Math.min(caret[0], block.content.length), Math.min(caret[1], block.content.length));
  });
  // Take the caret when asked (a new line, a join, arrow keys)
  $effect(() => {
    const f = ed.focusAt;
    if (!el || !f || f.id !== block.id) return;
    untrack(() => {
      el!.focus();
      setSelection(el!, f.at === "end" ? block.content.length : Math.min(f.at, block.content.length));
      ed.focusAt = null;
    });
  });

  function oninput() {
    if (!el) return;
    const before = block.content;
    const text = plainText(el);
    const caret = selectionOffsets(el)?.[1] ?? text.length;
    const formats = adjustFormats(block.content, text, block.textFormats, caret);
    shown = text + "\u0000" + JSON.stringify(formats);
    ed.update(block.id, { content: text, textFormats: formats }, `type:${block.id}`);
    // "/" on an empty line opens the block menu; it filters as you type
    // "/" typed on an empty line opens the menu (not "/" put in front of words already there)
    const opening = before === "" && text === "/";
    const filtering = ed.slashFor === block.id && text.startsWith("/") && (!text.includes(" ") || matching(text.slice(1)).length > 0);
    if (opening || filtering) ed.slashFor = block.id;
    else if (ed.slashFor === block.id) ed.slashFor = null;
    if (block.type === "TEXT") markdownShortcut(before, text, caret, formats);
  }

  // Markdown typed at the start of a plain line turns it into that kind of line ("# " a heading,
  // "- " a bullet, "[] " a to-do, "1. " a numbered line, "> " a quote, "---" a divider)
  const SHORTCUTS: [string, string, Partial<Block>?][] = [
    ["### ", "HEADING_3"], ["## ", "HEADING_2"], ["# ", "HEADING"], ["- ", "BULLET"], ["* ", "BULLET"],
    ["[] ", "TODO"], ["[ ] ", "TODO"], ["[x] ", "TODO", { isChecked: true }], ["1. ", "NUMBER"], ["> ", "QUOTE"],
  ];
  function markdownShortcut(before: string, text: string, caret: number, formats: Block["textFormats"]) {
    if (text === "---" && before === "--") {
      ed.update(block.id, { type: "DIVIDER", content: "", textFormats: [] }, `type:${block.id}`);
      ed.insertAfter(block.id, ed.newLine("TEXT"));
      return;
    }
    const hit = SHORTCUTS.find(([p]) => text.startsWith(p) && caret === p.length && !before.startsWith(p));
    if (!hit) return;
    const [p, type, extra] = hit;
    const shifted = formats.map((f) => ({ ...f, start: Math.max(0, f.start - p.length), end: f.end - p.length })).filter((f) => f.end > f.start);
    ed.update(block.id, { type, content: text.slice(p.length), textFormats: shifted, ...(extra ?? {}) }, `type:${block.id}`);
    ed.slashFor = null;
    ed.focus(block.id, 0);
  }

  function onkeydown(e: KeyboardEvent) {
    if (!el) return;
    if (ed.isReadOnly(block.id)) {
      // Locked: only moving between lines
      if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
    }
    if (ed.slashFor === block.id && ["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(e.key)) return; // the menu handles these
    const sel = selectionOffsets(el);
    const [start, end] = sel ?? [0, 0];
    const text = block.content;
    // Ctrl+B / I / U style the selected text (the same spans as the style bar)
    const style = { b: "BOLD", i: "ITALIC", u: "UNDERLINE" }[(e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? e.key.toLowerCase() : ""];
    if (style) {
      e.preventDefault();
      const [a, z] = [Math.min(start, end), Math.max(start, end)];
      if (a === z) return;
      ed.update(block.id, { textFormats: toggleFormat(block.textFormats, a, z, style) });
      requestAnimationFrame(() => el && setSelection(el, a, z));
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (onenter) return onenter();
      // An empty list item or to-do turns back into plain text
      if (!text && ["BULLET", "TODO", "NUMBER", "QUOTE"].includes(block.type)) return ed.update(block.id, { type: "TEXT" });
      const [left, right] = splitFormats(block.textFormats, start);
      const nextType = ["BULLET", "TODO", "NUMBER"].includes(block.type) ? block.type : "TEXT";
      ed.update(block.id, { content: text.slice(0, start), textFormats: left });
      const nb = ed.newLine(nextType);
      nb.content = text.slice(end);
      nb.textFormats = right;
      // In an open toggle, Enter on its title adds the first line inside it
      if (block.type === "TOGGLE" && block.isExpanded) ed.insertChild(block.id, nb);
      else ed.insertAfter(block.id, nb);
      return;
    }
    if (e.key === "Backspace" && start === 0 && end === 0) {
      if (block.type !== "TEXT") {
        e.preventDefault();
        return ed.update(block.id, { type: "TEXT" });
      }
      const prev = ed.previousSibling(block.id);
      if (prev && TEXT_TYPES.includes(prev.type) && !ed.isReadOnly(prev.id)) {
        e.preventDefault();
        const join = prev.content.length;
        const shifted = block.textFormats.map((f) => ({ ...f, start: f.start + join, end: f.end + join }));
        // One Undo step: the text moves up and this line goes
        ed.set(removeBlock(update(ed.blocks, prev.id, { content: prev.content + text, textFormats: [...prev.textFormats, ...shifted] }), block.id));
        ed.focus(prev.id, join);
        return;
      }
      // First line inside a toggle or card: it moves out (outdent); an empty line after a block goes away
      const parent = ed.parentOf(block.id);
      if (parent && !prev) {
        e.preventDefault();
        return ed.outdent(block.id);
      }
      if (prev && !text) {
        e.preventDefault();
        const up = ed.neighbour(block.id, -1);
        ed.remove(block.id);
        if (up) ed.focus(up.id, "end");
      }
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      // Only at the first / last line of the text: move to the line above / below
      const r = getSelection()?.getRangeAt(0)?.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const atEdge = !r || r.height === 0 || (e.key === "ArrowUp" ? r.top - box.top < 18 : box.bottom - r.bottom < 18);
      if (!atEdge) return;
      const next = ed.neighbour(block.id, e.key === "ArrowUp" ? -1 : 1);
      if (next) {
        e.preventDefault();
        ed.focus(next.id, e.key === "ArrowUp" ? "end" : 0);
      }
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) ed.outdent(block.id);
      else ed.indent(block.id);
      ed.focus(block.id, start);
    }
  }
  /** Pasted text goes in as plain text (lines become lines). */
  function onpaste(e: ClipboardEvent) {
    if (ed.isReadOnly(block.id)) return;
    const text = e.clipboardData?.getData("text/plain");
    if (text === undefined || e.clipboardData?.files.length) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, "").split("\n");
    document.execCommand("insertText", false, lines[0]);
    // The other lines go in together, so one Undo takes the whole paste back
    let tree = ed.blocks;
    let after = block.id;
    for (const line of lines.slice(1)) {
      const nb = ed.newLine("TEXT");
      nb.content = line;
      tree = insertAfter(tree, after, nb);
      after = nb.id;
    }
    if (lines.length > 1) {
      ed.set(tree, `type:${block.id}`);
      ed.focus(after, "end");
    }
  }
</script>

<div
  bind:this={el}
  class={["line", cls, { empty: !block.content }]}
  contenteditable={ed.isReadOnly(block.id) ? "false" : "plaintext-only"}
  role="textbox"
  tabindex="0"
  aria-multiline="false"
  aria-label={placeholder || "Text"}
  data-placeholder={placeholder}
  data-block-text={block.id}
  dir="auto"
  spellcheck="true"
  {oninput}
  {onkeydown}
  {onpaste}></div>

<style>
  .line {
    flex: 1;
    /* Never narrower than a few words: very deep nesting scrolls sideways instead */
    min-width: 8em;
    min-height: 1.6em;
    padding: 3px 2px;
    outline: none;
    white-space: pre-wrap;
    word-break: break-word;
    line-height: 1.55;
    border-radius: 4px;
  }
  .line.empty:focus::before,
  .line.empty.show-ph::before {
    content: attr(data-placeholder);
    color: var(--on-surface-variant);
    opacity: 0.6;
    pointer-events: none;
  }
</style>
