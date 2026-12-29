<script lang="ts">
  // One block with its hover gutter: a ⋮⋮ handle to drag it (or click for its menu: turn into,
  // duplicate, move, indent, colour, delete with Undo), and the block itself.
  import { CONTAINERS, indentOf, MAX_INDENT, TEXT_TYPES, toggleFormat, type Block } from "../data/spaces";
  import { snackbar } from "../ui/snackbar.svelte";
  import { holdMenu } from "../ui/hold";
  import { CHOICES, labelOf, LINE_TYPES } from "./blockTypes";
  import BlockIcon from "./BlockIcon.svelte";
  import { useEditor } from "./editorState.svelte";
  import CalendarBlock from "./blocks/CalendarBlock.svelte";
  import CardBlock from "./blocks/CardBlock.svelte";
  import GalleryBlock from "./blocks/GalleryBlock.svelte";
  import ChartBlock from "./blocks/ChartBlock.svelte";
  import CodeBlock from "./blocks/CodeBlock.svelte";
  import CountdownBlock from "./blocks/CountdownBlock.svelte";
  import DatabaseBlock from "./blocks/DatabaseBlock.svelte";
  import DividerBlock from "./blocks/DividerBlock.svelte";
  import KanbanBlock from "./blocks/KanbanBlock.svelte";
  import MathBlock from "./blocks/MathBlock.svelte";
  import MediaBlock from "./blocks/MediaBlock.svelte";
  import PhoneOnlyBlock from "./blocks/PhoneOnlyBlock.svelte";
  import SketchBlock from "./blocks/SketchBlock.svelte";
  import TimelineBlock from "./blocks/TimelineBlock.svelte";
  import TimerBlock from "./blocks/TimerBlock.svelte";
  import TocBlock from "./blocks/TocBlock.svelte";
  import WebBlock from "./blocks/WebBlock.svelte";
  import ProgressBlock from "./blocks/ProgressBlock.svelte";
  import SpaceLinkBlock from "./blocks/SpaceLinkBlock.svelte";
  import TableBlock from "./blocks/TableBlock.svelte";
  import TextBlock from "./blocks/TextBlock.svelte";
  import ToggleBlock from "./blocks/ToggleBlock.svelte";

  let { block, depth = 0, number = 0 }: { block: Block; depth?: number; number?: number } = $props();
  const ed = useEditor();
  /** Lines inside a locked card (or other locked block) can't be moved or changed either */
  const fixed = $derived(ed.isFixed(block.id));

  // ---- The menu
  let menuOpen = $state(false);
  let menuPos = $state({ top: 0, left: 0 });
  let handle: HTMLButtonElement | undefined = $state();
  function openMenu() {
    const r = handle!.getBoundingClientRect();
    menuPos = { top: Math.min(r.bottom + 4, innerHeight - 420), left: Math.max(8, Math.min(r.left, innerWidth - 250)) };
    menuOpen = true;
  }
  /** Right-click (or hold) on the block: the same menu, at the pointer */
  function openMenuAt(x: number, y: number) {
    menuPos = { top: Math.max(8, Math.min(y, innerHeight - 420)), left: Math.max(8, Math.min(x, innerWidth - 250)) };
    menuOpen = true;
  }
  $effect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => {
      if (!(e.target as Element)?.closest?.(".row-menu")) menuOpen = false;
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (menuOpen = false);
    setTimeout(() => addEventListener("pointerdown", close), 0);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", esc);
    };
  });
  const act = (f: () => void) => () => {
    menuOpen = false;
    f();
  };
  function del() {
    // Cards ask first: everything inside goes with them
    if (block.type === "CARD" && block.children.length) {
      ed.cardToDelete = block.id;
      return;
    }
    const label = labelOf(block.type);
    snackbar.undo(`${label} deleted`, ed.removeWithUndo(block.id));
  }
  /** Lines change kind in place; anything else keeps its contents (a card's lines stay inside it). */
  function turnInto(type: string) {
    ed.update(block.id, (b) => ({ ...b, type, isExpanded: type === "TOGGLE" ? true : b.isExpanded }));
    if (LINE_TYPES.includes(type)) ed.focus(block.id);
  }
  const COLORS: [string, string][] = [["Default", ""], ["Red", "#E53935"], ["Orange", "#FB8C00"], ["Green", "#43A047"], ["Blue", "#1E88E5"], ["Purple", "#8E24AA"], ["Grey", "#757575"]];
  const HIGHLIGHTS: [string, string][] = [["None", ""], ["Yellow", "#FFF17680"], ["Green", "#A5D6A780"], ["Blue", "#90CAF980"], ["Pink", "#F48FB180"]];
  function colour(type: "COLOR" | "HIGHLIGHT", value: string) {
    const len = block.content.length;
    const without = block.textFormats.filter((f) => f.type !== type);
    ed.update(block.id, { textFormats: value ? toggleFormat(without, 0, len, type, value) : without });
  }

  // ---- Dragging by the handle: a line shows where it will land
  let dragging = $state(false);
  let startY = 0;
  function down(e: PointerEvent) {
    if (fixed) return;
    startY = e.clientY;
    handle!.setPointerCapture(e.pointerId);
  }
  function moveDrag(e: PointerEvent) {
    if (!handle?.hasPointerCapture(e.pointerId)) return;
    if (!dragging && Math.abs(e.clientY - startY) < 5) return;
    dragging = true;
    const row = document.elementFromPoint(e.clientX + 60, e.clientY)?.closest<HTMLElement>("[data-row-id]");
    const id = row?.dataset.rowId;
    if (!row || !id || id === block.id || row.closest(`[data-row-id="${block.id}"]`)) return void (ed.dropAt = null);
    const r = row.getBoundingClientRect();
    ed.dropAt = { id, after: e.clientY > r.top + r.height / 2 };
  }
  function up(e: PointerEvent) {
    handle?.releasePointerCapture(e.pointerId);
    // Shift+click picks every block from the first picked one to this one
    if (!dragging && e.shiftKey) return ed.extendSelection(block.id);
    if (!dragging) return openMenu();
    dragging = false;
    const drop = ed.dropAt;
    ed.dropAt = null;
    if (drop) ed.moveTo(block.id, drop.id, drop.after);
  }
  const isText = $derived(TEXT_TYPES.includes(block.type) && block.type !== "TOGGLE");
  // Indent works under any line above (or into the toggle / card just above); outdent when indented or inside one
  const prevLine = $derived(ed.previousSibling(block.id));
  const canIndent = $derived(
    !!prevLine && ((indentOf(block) === 0 && CONTAINERS.includes(prevLine.type)) || (indentOf(block) < MAX_INDENT && indentOf(block) <= indentOf(prevLine))),
  );
  const canOutdent = $derived(indentOf(block) > 0 || !!ed.parentOf(block.id));
</script>

<div
  class={["row", { dragging, picked: ed.selected.includes(block.id), "drop-before": ed.dropAt?.id === block.id && !ed.dropAt.after, "drop-after": ed.dropAt?.id === block.id && ed.dropAt.after }]}
  data-row-id={block.id}
  style:--indent={indentOf(block)}
  {@attach !fixed && holdMenu((x, y) => openMenuAt(x, y))}>
  {#if !fixed}
    <button
      bind:this={handle}
      type="button"
      class="handle"
      aria-label="Drag to move, or click for options"
      title="Drag to move · click for options"
      onpointerdown={down}
      onpointermove={moveDrag}
      onpointerup={up}
      onkeydown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openMenu();
        }
      }}>⋮⋮</button>
  {/if}
  <div class="body">
    {#if isText}
      <TextBlock {block} {number} />
    {:else if block.type === "TOGGLE"}
      <ToggleBlock {block} {depth} />
    {:else if block.type === "CARD"}
      <CardBlock {block} {depth} />
    {:else if block.type === "PROGRESS"}
      <ProgressBlock {block} />
    {:else if block.type === "GALLERY"}
      <GalleryBlock {block} />
    {:else if block.type === "SPACE"}
      <SpaceLinkBlock {block} />
    {:else if block.type === "TABLE"}
      <TableBlock {block} />
    {:else if block.type === "CALENDAR"}
      <CalendarBlock {block} />
    {:else if block.type === "DIVIDER"}
      <DividerBlock />
    {:else if ["IMAGE", "VIDEO", "AUDIO", "FILE"].includes(block.type)}
      <MediaBlock {block} />
    {:else if block.type === "LINK" || block.type === "BOOKMARK"}
      <WebBlock {block} />
    {:else if block.type === "CODE"}
      <CodeBlock {block} />
    {:else if block.type === "MATH"}
      <MathBlock {block} />
    {:else if block.type === "TOC"}
      <TocBlock />
    {:else if block.type === "SKETCH"}
      <SketchBlock {block} />
    {:else if block.type === "KANBAN"}
      <KanbanBlock {block} />
    {:else if block.type === "CHART"}
      <ChartBlock {block} />
    {:else if block.type === "DATABASE"}
      <DatabaseBlock {block} />
    {:else if block.type === "TIMELINE"}
      <TimelineBlock {block} {depth} />
    {:else if block.type === "TIMER"}
      <TimerBlock {block} />
    {:else if block.type === "COUNTDOWN"}
      <CountdownBlock {block} />
    {:else}
      <PhoneOnlyBlock {block} name={labelOf(block.type)} />
    {/if}
  </div>
</div>

{#if menuOpen}
  <div class="row-menu" role="menu" style:top="{menuPos.top}px" style:left="{menuPos.left}px">
    <p class="small muted head">Turn into</p>
    <div class="turn">
      {#each CHOICES as c (c.type)}
        <button type="button" role="menuitem" title={c.label} aria-label="Turn into {c.label}" class={{ on: c.type === block.type }} onclick={act(() => turnInto(c.type))}><BlockIcon type={c.type} size={30} /></button>
      {/each}
    </div>
    <button type="button" role="menuitem" onclick={act(() => ed.duplicate(block.id))}>Duplicate</button>
    <button type="button" role="menuitem" onclick={act(() => ed.move(block.id, -1))}>Move up</button>
    <button type="button" role="menuitem" onclick={act(() => ed.move(block.id, 1))}>Move down</button>
    <button type="button" role="menuitem" disabled={!canIndent} title={canIndent ? "Tab" : "The first line, or a line already one step deeper than the one above, can't go further in"} onclick={act(() => ed.indent(block.id))}>Indent</button>
    <button type="button" role="menuitem" disabled={!canOutdent} title={canOutdent ? "Shift+Tab" : "This line isn't indented"} onclick={act(() => ed.outdent(block.id))}>Outdent</button>
    {#if TEXT_TYPES.includes(block.type)}
      <p class="small muted head">Colour</p>
      <div class="swatches">
        {#each COLORS as [name, hex]}
          <button type="button" role="menuitem" aria-label="Text colour {name}" title={name} style:color={hex || "var(--on-surface)"} onclick={act(() => colour("COLOR", hex))}>A</button>
        {/each}
      </div>
      <div class="swatches">
        {#each HIGHLIGHTS as [name, hex]}
          <button type="button" role="menuitem" aria-label="Highlight {name}" title="Highlight {name}" class="hl" style:background={hex || "transparent"} onclick={act(() => colour("HIGHLIGHT", hex))}>{hex ? "" : "⊘"}</button>
        {/each}
      </div>
    {/if}
    <button type="button" role="menuitem" class="danger" onclick={act(del)}>Delete</button>
  </div>
{/if}

<style>
  .row {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 2px;
    margin-left: calc(-26px + var(--indent, 0) * 28px);
  }
  .handle {
    width: 24px;
    height: 28px;
    flex: none;
    margin-top: 2px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--on-surface-variant);
    font-size: 0.7rem;
    letter-spacing: -2px;
    cursor: grab;
    opacity: 0;
    touch-action: none;
  }
  .row:hover > .handle,
  .row:focus-within > .handle,
  .handle:focus-visible {
    opacity: 0.7;
  }
  .handle:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
    opacity: 1;
  }
  .body {
    flex: 1;
    min-width: 0;
  }
  .dragging {
    opacity: 0.45;
  }
  /* Picked as a whole block (copy, cut, delete, duplicate) */
  .picked > .body {
    border-radius: 8px;
    background: color-mix(in srgb, var(--primary) 16%, transparent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 35%, transparent);
  }
  .drop-before::before,
  .drop-after::after {
    content: "";
    position: absolute;
    left: 26px;
    right: 0;
    height: 3px;
    border-radius: 2px;
    background: var(--primary);
  }
  .drop-before::before {
    top: -2px;
  }
  .drop-after::after {
    bottom: -2px;
  }
  .row-menu {
    position: fixed;
    z-index: 60;
    width: 240px;
    max-height: 420px;
    overflow-y: auto;
    padding: 6px;
    border-radius: 14px;
    background: var(--surface-container-highest);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25);
    display: flex;
    flex-direction: column;
  }
  .row-menu > button {
    padding: 8px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
    color: var(--on-surface);
  }
  .row-menu > button:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .row-menu > button:disabled {
    opacity: 0.4;
    cursor: default;
    background: transparent;
  }
  .row-menu .danger {
    color: var(--error);
  }
  .head {
    margin: 4px 8px;
  }
  .turn,
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 4px 6px;
  }
  .turn button,
  .swatches button {
    width: 30px;
    height: 30px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    border-radius: 8px;
    background: transparent;
    color: var(--on-surface);
    font-weight: 700;
  }
  /* The icon tile is the button: no frame of its own */
  .turn button {
    padding: 0;
    border: none;
    display: inline-flex;
  }
  .turn button:hover {
    filter: brightness(1.15);
  }
  .turn button.on {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .swatches .hl {
    color: var(--on-surface-variant);
  }
</style>
