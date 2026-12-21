<script lang="ts">
  // A space's cover: a colour ("#RRGGBB") or a photo across the top, with Add / Change / Remove Cover.
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "../api";
  import Dialog from "../ui/Dialog.svelte";
  import MediaImage from "../ui/MediaImage.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  let { banner, onchange }: { banner: string; onchange: (banner: string) => void } = $props();
  const isColor = $derived(/^#[0-9a-f]{6,8}$/i.test(banner));
  const COLORS = ["#E68917", "#6B8E76", "#5B7FA6", "#8E6BA8", "#C0705A", "#C49A3A", "#4E9A9A", "#37474F", "#AD1457", "#1B5E20"];
  let pickOpen = $state(false);
  let color = $state("#6B8E76");
  async function photo() {
    const path = await pickFile({ multiple: false, filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "gif", "webp", "bmp"] }] });
    if (typeof path !== "string") return;
    try {
      onchange(await backupApi.mediaAdd(path));
      pickOpen = false;
    } catch (e) {
      snackbar.show(String(e));
    }
  }
</script>

{#if banner}
  <div class="cover" style:background={isColor ? banner : undefined}>
    {#if !isColor}<MediaImage url={banner} />{/if}
    <div class="actions">
      <button type="button" class="pill" onclick={() => (pickOpen = true)}>Change Cover</button>
      <button type="button" class="pill" onclick={() => onchange("")}>Remove Cover</button>
    </div>
  </div>
{:else}
  <div class="no-cover">
    <button type="button" class="btn text add" onclick={() => (pickOpen = true)}>Add Cover</button>
  </div>
{/if}

<Dialog bind:open={pickOpen} title="Select Cover Color" confirmText="Use colour" onconfirm={() => { onchange(color.toUpperCase()); pickOpen = false; }}>
  <div class="swatches">
    {#each COLORS as c}
      <button type="button" aria-label="Cover {c}" class={{ on: color.toLowerCase() === c.toLowerCase() }} style:background={c} onclick={() => (color = c)}></button>
    {/each}
    <input type="color" aria-label="Any colour" bind:value={color} />
  </div>
  <button type="button" class="btn tonal" onclick={photo}>Choose a photo…</button>
</Dialog>

<style>
  .cover {
    position: relative;
    height: 170px;
    margin: 0 -48px;
    overflow: hidden;
    background: var(--surface-container-highest);
  }
  .actions {
    position: absolute;
    right: 16px;
    bottom: 12px;
    display: flex;
    gap: 6px;
    opacity: 0;
    transition: opacity 120ms;
  }
  .cover:hover .actions,
  .actions:focus-within {
    opacity: 1;
  }
  .pill {
    padding: 6px 12px;
    border: none;
    border-radius: 16px;
    background: rgba(0, 0, 0, 0.55);
    color: #fff;
    font-size: 0.8rem;
  }
  .no-cover {
    height: 44px;
    display: flex;
    align-items: flex-end;
  }
  .add {
    opacity: 0.5;
    font-size: 0.85rem;
  }
  .no-cover:hover .add,
  .add:focus-visible {
    opacity: 1;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .swatches button {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: 3px solid transparent;
  }
  .swatches button.on {
    border-color: var(--on-surface);
  }
  .swatches input {
    width: 40px;
    height: 36px;
    border: none;
    background: transparent;
  }
</style>
