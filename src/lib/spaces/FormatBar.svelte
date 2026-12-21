<script lang="ts">
  // Select text in a line and this bar appears above it: bold, italic, underline, strike-through, text
  // colour and highlight. It writes the phone's format spans, so the phone shows the same styling.
  import { toggleFormat } from "../data/spaces";
  import { useEditor } from "./editorState.svelte";
  import { selectionOffsets, setSelection } from "./richText";

  const ed = useEditor();
  let target = $state<{ id: string; start: number; end: number } | null>(null);
  let pos = $state({ top: 0, left: 0 });
  let colorsOpen = $state(false);

  $effect(() => {
    const onSel = () => {
      const sel = getSelection();
      const node = sel?.anchorNode;
      const line = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-block-text]");
      if (!sel || sel.isCollapsed || !line || line.getAttribute("contenteditable") === "false") {
        // Clicking the bar itself keeps it (the selection is kept by preventDefault)
        if (!document.activeElement?.closest?.(".format-bar")) target = null;
        return;
      }
      // Only lines of this editor (Home can show several pinned cards, each its own editor)
      if (!ed.get(line.dataset.blockText!)) return;
      const off = selectionOffsets(line);
      if (!off || off[0] === off[1]) return void (target = null);
      const r = sel.getRangeAt(0).getBoundingClientRect();
      target = { id: line.dataset.blockText!, start: Math.min(...off), end: Math.max(...off) };
      pos = { top: Math.max(8, r.top - 46), left: Math.max(8, Math.min(r.left, innerWidth - 330)) };
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  });

  function apply(type: string, value?: string) {
    if (!target) return;
    const t = target;
    const b = ed.get(t.id);
    if (!b) return;
    const spans = type === "COLOR" || type === "HIGHLIGHT" ? b.textFormats.filter((f) => !(f.type === type && f.start >= t.start && f.end <= t.end)) : b.textFormats;
    ed.update(t.id, { textFormats: value === "" ? spans : toggleFormat(spans, t.start, t.end, type, value) });
    colorsOpen = false;
    // Keep the same text selected for more styling
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-block-text="${t.id}"]`);
      if (el) {
        el.focus();
        setSelection(el, t.start, t.end);
      }
    });
  }
  const has = (type: string) => {
    if (!target) return false;
    const t = target;
    return !!ed.get(t.id)?.textFormats.some((f) => f.type === type && f.start <= t.start && f.end >= t.end);
  };
  const COLORS = ["#E53935", "#FB8C00", "#43A047", "#1E88E5", "#8E24AA", "#757575"];
  const HIGHLIGHTS = ["#FFF17680", "#A5D6A780", "#90CAF980", "#F48FB180"];
</script>

{#if target && !ed.readOnly}
  <div class="format-bar" role="toolbar" tabindex="-1" aria-label="Text style" style:top="{pos.top}px" style:left="{pos.left}px" onmousedown={(e) => e.preventDefault()}>
    <button type="button" aria-label="Bold" aria-pressed={has("BOLD")} onclick={() => apply("BOLD")}><b>B</b></button>
    <button type="button" aria-label="Italic" aria-pressed={has("ITALIC")} onclick={() => apply("ITALIC")}><i>I</i></button>
    <button type="button" aria-label="Underline" aria-pressed={has("UNDERLINE")} onclick={() => apply("UNDERLINE")}><u>U</u></button>
    <button type="button" aria-label="Strike-through" aria-pressed={has("STRIKE")} onclick={() => apply("STRIKE")}><s>S</s></button>
    <span class="sep"></span>
    <button type="button" aria-label="Colour" aria-expanded={colorsOpen} onclick={() => (colorsOpen = !colorsOpen)}><span class="a">A</span></button>
    {#if colorsOpen}
      <div class="colors">
        {#each COLORS as c}<button type="button" aria-label="Text colour {c}" style:color={c} onclick={() => apply("COLOR", c)}>A</button>{/each}
        <button type="button" aria-label="Default colour" onclick={() => apply("COLOR", "")}>⊘</button>
        <span class="sep"></span>
        {#each HIGHLIGHTS as c}<button type="button" aria-label="Highlight {c}" class="hl" style:background={c} onclick={() => apply("HIGHLIGHT", c)}></button>{/each}
        <button type="button" aria-label="No highlight" onclick={() => apply("HIGHLIGHT", "")}>⊘</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .format-bar {
    position: fixed;
    z-index: 55;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    max-width: 320px;
    padding: 4px;
    border-radius: 10px;
    background: var(--surface-container-highest);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  }
  button {
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--on-surface);
  }
  button:hover,
  button[aria-pressed="true"] {
    background: color-mix(in srgb, var(--primary) 18%, transparent);
  }
  .a {
    text-decoration: underline 3px var(--primary);
    font-weight: 700;
  }
  .sep {
    width: 1px;
    height: 18px;
    margin: 0 3px;
    background: color-mix(in srgb, var(--on-surface) 20%, transparent);
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    width: 100%;
    padding-top: 4px;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .colors button {
    font-weight: 700;
  }
  .hl {
    border: 1px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
  }
</style>
