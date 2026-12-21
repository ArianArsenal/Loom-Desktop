<script lang="ts">
  // Math, written the phone's way: x^2 raises and a_1 lowers (until a space), with a palette of
  // symbols. Shown typeset; click it to edit.
  import type { Block } from "../../data/spaces";
  import { useEditor } from "../editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const SYMBOLS = ["∫", "∬", "√", "∞", "≈", "≠", "≤", "≥", "±", "×", "÷", "π", "θ", "α", "β", "Δ", "λ", "μ", "σ", "°"];
  const locked = $derived(ed.readOnly || block.isLocked);
  let editing = $state(false);
  let input: HTMLInputElement | undefined = $state();
  /** The text in pieces: normal, raised or lowered (as the phone's MathVisualTransformation). */
  const parts = $derived.by(() => {
    const out: { t: string; k: "n" | "sup" | "sub" }[] = [];
    let k: "n" | "sup" | "sub" = "n";
    for (const ch of block.content) {
      if (ch === "^") k = "sup";
      else if (ch === "_") k = "sub";
      else {
        if (ch === " ") k = "n";
        const last = out.at(-1);
        if (last && last.k === k) last.t += ch;
        else out.push({ t: ch, k });
      }
    }
    return out;
  });
  function insert(sym: string) {
    if (!input) return;
    input.focus();
    document.execCommand("insertText", false, sym);
  }
</script>

<div class="math-block">
  {#if editing && !locked}
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:this={input}
      class="src"
      aria-label="Equation"
      placeholder="e.g. E = mc^2  or  x_1 + x_2"
      value={block.content}
      autofocus
      onblur={(e) => {
        if (!(e.relatedTarget as Element | null)?.closest?.(".symbols")) editing = false;
      }}
      onkeydown={(e) => e.key === "Enter" && (editing = false)}
      oninput={(e) => ed.update(block.id, { content: e.currentTarget.value }, `math:${block.id}`)} />
    <div class="symbols" role="toolbar" aria-label="Math Symbols">
      {#each SYMBOLS as s}<button type="button" onmousedown={(e) => e.preventDefault()} onclick={() => insert(s)}>{s}</button>{/each}
    </div>
  {:else}
    <button type="button" class="view" aria-label="Equation {block.content || 'empty'}" disabled={locked && !block.content} onclick={() => (editing = true)}>
      <span class="sigma" aria-hidden="true">∑</span>
      {#if block.content}
        <span class="eq">{#each parts as p}{#if p.k === "sup"}<sup>{p.t}</sup>{:else if p.k === "sub"}<sub>{p.t}</sub>{:else}{p.t}{/if}{/each}</span>
      {:else}<span class="muted">Click to write an equation</span>{/if}
    </button>
  {/if}
</div>

<style>
  .math-block {
    margin: 6px 0;
    padding: 10px 14px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 4%, transparent);
  }
  .view {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    border: none;
    background: transparent;
    text-align: start;
    padding: 0;
    color: var(--on-surface);
  }
  .sigma {
    font: 1.4rem serif;
    color: var(--primary);
  }
  .eq {
    font: italic 1.15rem "Cambria Math", "Times New Roman", serif;
  }
  .src {
    width: 100%;
    border: none;
    border-bottom: 1px solid var(--primary);
    background: transparent;
    font: 1rem Consolas, monospace;
    color: var(--on-surface);
    padding: 4px 0;
    outline: none;
  }
  .symbols {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 8px;
  }
  .symbols button {
    width: 32px;
    height: 32px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
    border-radius: 8px;
    background: transparent;
    font: 1rem serif;
  }
</style>
