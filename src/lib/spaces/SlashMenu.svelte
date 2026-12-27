<script lang="ts">
  // The "/" menu: opens under a line that starts with "/", filters by what's typed after it, and turns
  // the line into the picked block (arrows + Enter, or click; Esc closes).
  import { untrack } from "svelte";
  import { newBlock, type Block } from "../data/spaces";
  import { LINE_TYPES, matching, type BlockChoice } from "./blockTypes";
  import BlockIcon from "./BlockIcon.svelte";
  import { useEditor } from "./editorState.svelte";

  const ed = useEditor();
  const block = $derived(ed.slashFor ? ed.get(ed.slashFor) : null);
  const query = $derived(block?.content.startsWith("/") ? block.content.slice(1) : "");
  const options = $derived(matching(query));
  let active = $state(0);
  let pos = $state({ top: 0, left: 0 });

  $effect(() => {
    void query;
    active = 0;
  });
  // Closes on a click anywhere else, or when the caret moves to another field
  $effect(() => {
    const id = ed.slashFor;
    if (!id) return;
    const inside = (t: EventTarget | null) => t instanceof Element && (!!t.closest(".slash") || t.closest("[data-block-text]")?.getAttribute("data-block-text") === id);
    const away = (e: Event) => {
      if (!inside(e.target)) ed.slashFor = null;
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("focusin", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("focusin", away, true);
    };
  });
  // Under the line, kept on screen
  $effect(() => {
    const id = ed.slashFor;
    if (!id) return;
    untrack(() => {
      const line = document.querySelector(`[data-block-text="${id}"]`);
      const r = line?.getBoundingClientRect();
      if (r) pos = { top: Math.min(r.bottom + 4, innerHeight - 390), left: Math.min(r.left, innerWidth - 300) };
    });
  });

  function pick(c: BlockChoice) {
    const id = ed.slashFor;
    if (!id) return;
    ed.slashFor = null;
    if (LINE_TYPES.includes(c.type)) {
      ed.update(id, { type: c.type, content: "", textFormats: [], isExpanded: c.type === "TOGGLE" });
      ed.focus(id, 0);
      return;
    }
    // Other blocks replace the line, with a fresh line after them to keep typing
    // A new timeline starts at 8:00 (the night hours are still there, further left)
    const extra: Partial<Block> = c.type === "CARD" ? { children: [newBlock("TEXT")] } : c.type === "TIMELINE" ? { secondaryContent: JSON.stringify({ startHour: 8, endHour: 24 }) } : {};
    const nb = newBlock(c.type, extra);
    ed.update(id, () => nb);
    const after = newBlock("TEXT");
    ed.insertAfter(nb.id, after, c.type !== "CARD");
    if (c.type === "CARD") ed.focus(nb.id, 0);
  }

  function onkeydown(e: KeyboardEvent) {
    if (!ed.slashFor) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const n = options.length || 1;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      requestAnimationFrame(() => document.querySelector(".slash [aria-selected=true]")?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (options[active]) pick(options[active]);
      else ed.slashFor = null;
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      ed.slashFor = null;
    }
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

{#if ed.slashFor && block}
  <div class="slash" role="listbox" aria-label="Add a block" style:top="{pos.top}px" style:left="{pos.left}px">
    {#each options as c, i (c.type)}
      {#if !query.trim() && c.group !== options[i - 1]?.group}<p class="group">{c.group}</p>{/if}
      <button
        type="button"
        role="option"
        aria-selected={i === active}
        class={{ on: i === active }}
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (active = i)}
        onclick={() => pick(c)}>
        <BlockIcon type={c.type} />
        <span class="txt"><b>{c.label}</b><span class="small muted">{c.hint}</span></span>
      </button>
    {:else}
      <p class="small muted none">No block called “{query}”</p>
    {/each}
  </div>
{/if}

<style>
  .slash {
    position: fixed;
    z-index: 50;
    width: 290px;
    max-height: 380px;
    overflow-y: auto;
    padding: 6px;
    border-radius: 14px;
    background: var(--surface-container-highest);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25);
  }
  button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px 8px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
    color: var(--on-surface);
  }
  button.on {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
  .txt {
    display: flex;
    flex-direction: column;
  }
  .group {
    margin: 8px 8px 2px;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--on-surface-variant);
  }
  .none {
    padding: 8px;
  }
</style>
