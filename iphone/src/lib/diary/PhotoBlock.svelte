<script lang="ts">
  import { thisDevice } from "$lib/flavor";
  // A photo in an entry, shown from Loom's media folder. Drag it to move it between lines (the editor shows
  // where it lands), drag its corner to any size. Left / right let the text flow beside it (two photos
  // side by side too); centre gives it a line of its own. Selected, a small bar under it aligns it,
  // switches crop / fit or removes it.
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { backupApi } from "../api";
  import type { NoteBlock } from "../data/journal";
  import { rightClick } from "../ui/rightClick.svelte";
  import { laptop } from "../prefs.svelte";

  let {
    block,
    selected = false,
    onselect,
    onchange,
    onmove,
    ondrag,
    ondelete,
    first = false,
    last = false,
  }: {
    block: NoteBlock;
    selected?: boolean;
    onselect: () => void;
    onchange: (b: NoteBlock) => void;
    onmove: (by: number) => void;
    /** Dragging the photo: where the pointer is ("end": dropped there; "cancel": put back) */
    ondrag: (phase: "move" | "end" | "cancel", x: number, y: number) => void;
    ondelete: () => void;
    first?: boolean;
    last?: boolean;
  } = $props();

  let src = $state<string | null>(null);
  let missing = $state(false);
  $effect(() => {
    const url = block.content;
    backupApi.mediaPath(url).then((p) => {
      src = p ? convertFileSrc(p) : null;
      missing = !p;
    });
  });
  // A caption under the photo (laptop only, kept by photo)
  const caption = $derived(laptop.json<Record<string, string>>("photo_captions", {})[block.id] ?? "");
  const setCaption = (t: string) => {
    const all = { ...laptop.json<Record<string, string>>("photo_captions", {}) };
    if (t.trim()) all[block.id] = t.trim();
    else delete all[block.id];
    laptop.setJson("photo_captions", all);
  };
  const MIN = 80;
  // While the corner is dragged the new size shows at once and is saved when let go
  let live = $state<{ w: number; h: number } | null>(null);
  const width = $derived(live?.w ?? block.width ?? 250);
  const height = $derived(live?.h ?? block.height ?? 250);
  const align = $derived(block.alignment ?? "Center");

  // ---- Moving: press and drag the photo (a press without moving selects it)
  let press: { x: number; y: number } | null = null;
  let dragging = $state(false);
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    press = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function moved(e: PointerEvent) {
    if (!press) return;
    if (!dragging && Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 6) dragging = true;
    if (dragging) ondrag("move", e.clientX, e.clientY);
  }
  function up(e: PointerEvent) {
    if (!press) return;
    press = null;
    if (dragging) {
      dragging = false;
      ondrag("end", e.clientX, e.clientY);
    } else onselect();
  }
  function cancel(e: PointerEvent) {
    if (!press) return;
    press = null;
    if (dragging) ondrag("cancel", e.clientX, e.clientY);
    dragging = false;
  }

  // ---- Resizing: drag the corner (keeps the shape; with Shift, any shape)
  let frame: HTMLDivElement | undefined = $state();
  let grab: { x: number; y: number; w: number; h: number; max: number } | null = null;
  function gripDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const room = frame?.closest(".blocks")?.clientWidth ?? 800;
    grab = { x: e.clientX, y: e.clientY, w: width, h: height, max: Math.max(MIN, room) };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function gripMove(e: PointerEvent) {
    if (!grab) return;
    const w = Math.round(Math.min(grab.max, Math.max(MIN, grab.w + e.clientX - grab.x)));
    const h = e.shiftKey ? Math.round(Math.max(MIN, grab.h + e.clientY - grab.y)) : Math.round((w * grab.h) / grab.w);
    live = { w, h };
  }
  function gripUp() {
    if (!grab) return;
    grab = null;
    if (live && (live.w !== block.width || live.h !== block.height)) onchange({ ...block, width: live.w, height: live.h });
    live = null;
  }
  /** Keyboard: Shift+arrows on a selected photo make it smaller / bigger */
  function key(e: KeyboardEvent) {
    if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const w = Math.max(MIN, width + (e.key === "ArrowRight" ? 40 : -40));
    onchange({ ...block, width: w, height: Math.round((w * height) / width) });
  }
</script>

<div class={["photo", align.toLowerCase(), { dragging }]} data-bid={block.id}>
  <div class={["frame", { selected }]} bind:this={frame} style:width="{width}px" style:height="{height}px">
    <button type="button" class="pick" aria-label="Photo" aria-pressed={selected} title="Drag to move · drag the corner to resize"
      onpointerdown={down} onpointermove={moved} onpointerup={up} onpointercancel={cancel} onkeydown={key}
      onclick={(e) => e.detail === 0 && onselect()}
      {@attach rightClick(() => [
        !first && { label: "Move up", run: () => onmove(-1) },
        !last && { label: "Move down", run: () => onmove(1) },
        { label: "Remove photo", danger: true, run: ondelete },
      ], "Photo options")}>
      {#if src}
        <img {src} alt="" draggable="false" style:object-fit={block.isCropped === false ? "contain" : "cover"} />
      {:else if missing}
        <span class="small muted">Photo not on {thisDevice}</span>
      {/if}
    </button>
    {#if selected}
      <span class="grip" aria-hidden="true" title="Drag to resize" onpointerdown={gripDown} onpointermove={gripMove} onpointerup={gripUp} onpointercancel={gripUp}></span>
    {/if}
  </div>
  {#if selected}
    <div class="tools" role="toolbar" aria-label="Photo options">
      {#each [["Start", "⇤", "Left, text beside"], ["Center", "↔", "Centre, on its own line"], ["End", "⇥", "Right, text beside"]] as [a, glyph, tip]}
        <button type="button" title={tip} aria-label="Align {a === 'Start' ? 'left' : a === 'End' ? 'right' : 'center'}" aria-pressed={align === a} onclick={() => onchange({ ...block, alignment: a })}>{glyph}</button>
      {/each}
      <span class="sep"></span>
      <button type="button" title={block.isCropped === false ? "Fill the frame" : "Show the whole photo"} onclick={() => onchange({ ...block, isCropped: block.isCropped === false })}>{block.isCropped === false ? "Crop" : "Fit"}</button>
      <button type="button" class="del" onclick={ondelete}>Delete</button>
    </div>
  {/if}
  {#if caption || selected}
    <input class="caption small" placeholder="Add a caption" aria-label="Photo caption" value={caption} dir="auto" style:width="{width}px" onchange={(e) => setCaption(e.currentTarget.value)} />
  {/if}
</div>

<style>
  .photo {
    display: flex;
    flex-direction: column;
    margin: 6px 0;
    max-width: 100%;
  }
  /* Left / right: the text that follows flows beside the photo */
  .photo.start {
    float: left;
    align-items: flex-start;
    margin-right: 14px;
  }
  .photo.end {
    float: right;
    align-items: flex-end;
    margin-left: 14px;
  }
  .photo.center {
    clear: both;
    align-items: center;
  }
  .photo.dragging {
    opacity: 0.45;
  }
  .caption {
    max-width: 100%;
    margin-top: 4px;
    border: none;
    background: transparent;
    text-align: center;
    color: var(--on-surface-variant);
    font-style: italic;
  }
  .frame {
    position: relative;
    max-width: 100%;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .frame.selected {
    outline: 3px solid var(--primary);
  }
  .pick {
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    border-radius: 12px;
    overflow: hidden;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: grab;
    touch-action: none;
  }
  .dragging .pick {
    cursor: grabbing;
  }
  img {
    width: 100%;
    height: 100%;
    display: block;
    pointer-events: none;
  }
  /* The bar sits just under the photo, so it hides neither the picture nor the text */
  .tools {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 10px;
    background: var(--surface-container-highest);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
    white-space: nowrap;
  }
  .tools button {
    min-width: 30px;
    height: 28px;
    padding: 0 6px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--on-surface);
    font-size: 0.8rem;
  }
  .tools button:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .tools button[aria-pressed="true"] {
    background: color-mix(in srgb, var(--primary) 22%, transparent);
  }
  .tools .del {
    color: var(--error);
  }
  .sep {
    width: 1px;
    height: 16px;
    background: var(--outline-variant);
    margin: 0 2px;
  }
  .grip {
    position: absolute;
    right: -7px;
    bottom: -7px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--primary);
    border: 2px solid var(--surface-container);
    cursor: nwse-resize;
    touch-action: none;
  }
</style>
