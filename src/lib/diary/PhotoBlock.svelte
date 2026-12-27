<script lang="ts">
  // A photo in an entry: shown from Loom's media folder; when selected, a toolbar moves it, aligns it,
  // switches crop / fit, changes its size, or removes it.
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
    ondelete,
    first = false,
    last = false,
  }: {
    block: NoteBlock;
    selected?: boolean;
    onselect: () => void;
    onchange: (b: NoteBlock) => void;
    onmove: (by: number) => void;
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
  const SIZES: [string, number][] = [["S", 180], ["M", 250], ["L", 400], ["XL", 600]];
  const width = $derived(block.width ?? 250);
  const height = $derived(block.height ?? 250);
</script>

<div class={["photo", (block.alignment ?? "Center").toLowerCase()]}>
  <div class={["frame", { selected }]} style:width="{width}px" style:height="{height}px">
    <button type="button" class="pick" aria-label="Photo" aria-pressed={selected} onclick={onselect}
      {@attach rightClick(() => [
        !first && { label: "Move up", run: () => onmove(-1) },
        !last && { label: "Move down", run: () => onmove(1) },
        { label: "Remove photo", danger: true, run: ondelete },
      ], "Photo options")}>
      {#if src}
        <img {src} alt="" style:object-fit={block.isCropped === false ? "contain" : "cover"} />
      {:else if missing}
        <span class="small muted">Photo not on this computer</span>
      {/if}
    </button>
    {#if selected}
      <div class="tools" role="toolbar" aria-label="Photo options">
        <button type="button" aria-label="Move photo up" disabled={first} onclick={() => onmove(-1)}>↑</button>
        <button type="button" aria-label="Move photo down" disabled={last} onclick={() => onmove(1)}>↓</button>
        <span class="sep"></span>
        {#each [["Start", "⇤"], ["Center", "↔"], ["End", "⇥"]] as [a, glyph]}
          <button type="button" aria-label="Align {a === 'Start' ? 'left' : a === 'End' ? 'right' : 'center'}" aria-pressed={(block.alignment ?? "Center") === a} onclick={() => onchange({ ...block, alignment: a })}>{glyph}</button>
        {/each}
        <span class="sep"></span>
        {#each SIZES as [label, w]}
          <button
            type="button"
            aria-label="Size {label}"
            aria-pressed={width === w}
            onclick={() => onchange({ ...block, width: w, height: Math.round((w * height) / width) })}>{label}</button>
        {/each}
        <span class="sep"></span>
        <button type="button" onclick={() => onchange({ ...block, isCropped: block.isCropped === false })}>{block.isCropped === false ? "Crop" : "Fit"}</button>
        <button type="button" class="del" onclick={ondelete}>Delete</button>
      </div>
    {/if}
  </div>
  {#if caption || selected}
    <input class="caption small" placeholder="Add a caption" aria-label="Photo caption" value={caption} dir="auto" style:width="{width}px" onchange={(e) => setCaption(e.currentTarget.value)} />
  {/if}
</div>

<style>
  .photo {
    display: flex;
    flex-direction: column;
    margin: 6px 0;
  }
  .photo.start {
    align-items: flex-start;
  }
  .photo.center {
    align-items: center;
  }
  .photo.end {
    align-items: flex-end;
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
  .photo.start {
    justify-content: flex-start;
  }
  .photo.center {
    justify-content: center;
  }
  .photo.end {
    justify-content: flex-end;
  }
  .frame {
    position: relative;
    max-width: 100%;
    border-radius: 12px;
    overflow: hidden;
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
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  img {
    width: 100%;
    height: 100%;
    display: block;
  }
  .tools {
    position: absolute;
    left: 6px;
    right: 6px;
    bottom: 6px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.7);
  }
  .tools button {
    min-width: 30px;
    height: 30px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: #fff;
    font-size: 0.8rem;
  }
  .tools button[aria-pressed="true"] {
    background: rgba(255, 255, 255, 0.2);
  }
  .tools button:disabled {
    opacity: 0.35;
  }
  .tools .del {
    color: #ff8a80;
    margin-left: auto;
  }
  .sep {
    width: 1px;
    height: 16px;
    background: rgba(255, 255, 255, 0.3);
    margin: 0 2px;
  }
</style>
