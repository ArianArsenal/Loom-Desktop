<script lang="ts">
  // A gallery: a title and a grid of photos or solid colours, each with a date badge, title, comment and
  // position number (shown per the gallery's settings). Add photos from files, by pasting, or from a web
  // link (downloaded, so it works offline); click one to
  // see it large; the lock makes it read-only.
  import UiIcon from "../../ui/UiIcon.svelte";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "../../api";
  import { uuid } from "../../data/live.svelte";
  import { gallerySettings, jalaliOf, type Block, type GalleryItem } from "../../data/spaces";
  import { dateIdOf, yearDateLabel } from "../../dates.svelte";
  import DateSystemToggle from "../DateSystemToggle.svelte";
  import DatePicker from "../../ui/DatePicker.svelte";
  import Dialog from "../../ui/Dialog.svelte";
  import Icon from "../../ui/Icon.svelte";
  import { rightClick } from "../../ui/rightClick.svelte";
  import MediaImage from "../../ui/MediaImage.svelte";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { useEditor } from "../editorState.svelte";
  import TextLine from "../TextLine.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const s = $derived(gallerySettings(block));
  const locked = $derived(ed.isReadOnly(block.id));
  const isColor = (u: string) => /^#[0-9a-f]{6,8}$/i.test(u);
  const items = (f: (list: GalleryItem[]) => GalleryItem[], group = "") => ed.update(block.id, (b) => ({ ...b, galleryItems: f(b.galleryItems) }), group);
  const add = (urls: string[]) => items((l) => [...l, ...urls.map((url) => ({ id: uuid(), url, title: "", comment: "", timestamp: Date.now() }))]);

  async function addPhotos() {
    menuOpen = false;
    const picked = await pickFile({ multiple: true, filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "gif", "webp", "bmp"] }] });
    const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
    try {
      add(await Promise.all(paths.map((p) => backupApi.mediaAdd(p))));
    } catch (e) {
      snackbar.show(String(e));
    }
  }
  async function onpaste(e: ClipboardEvent) {
    if (locked) return;
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    add(await Promise.all(files.map(async (f) => backupApi.mediaAddBytes(await f.arrayBuffer(), f.type.split("/")[1].replace("jpeg", "jpg")))));
  }
  // ---- From a web link: the picture is downloaded into Loom's media folder
  let linkOpen = $state(false);
  let link = $state("");
  let fetching = $state(false);
  let linkError = $state("");
  async function addFromLink() {
    fetching = true;
    linkError = "";
    try {
      add([await backupApi.mediaAddUrl(link.trim())]);
      linkOpen = false;
      link = "";
    } catch (e) {
      linkError = String(e);
    } finally {
      fetching = false;
    }
  }
  function remove(item: GalleryItem) {
    const i = block.galleryItems.findIndex((x) => x.id === item.id);
    items((l) => l.filter((x) => x.id !== item.id));
    snackbar.undo("Removed from the gallery", () => items((l) => [...l.slice(0, i), item, ...l.slice(i)]));
  }
  const setItem = (id: string, patch: Partial<GalleryItem>) => items((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)), `gallery:${id}`);
  const setSettings = (patch: Partial<typeof s>) => ed.update(block.id, { secondaryContent: JSON.stringify({ ...s, ...patch }) });

  let menuOpen = $state(false);
  let colorOpen = $state(false);
  let color = $state("#6B8E76");
  let settingsOpen = $state(false);
  let lightbox = $state<number | null>(null);
  const shown = $derived(lightbox === null ? null : block.galleryItems[lightbox]);
  const jalali = $derived(jalaliOf(block));
  const dateOf = (t: number) => yearDateLabel(dateIdOf(new Date(t)), jalali);
  // Click a date to move the photo to any day (its time of day stays)
  let dating = $state<GalleryItem | null>(null);
  function setDate(item: GalleryItem, day: string) {
    const old = new Date(item.timestamp);
    const [y, m, d] = day.split("-").map(Number);
    setItem(item.id, { timestamp: new Date(y, m - 1, d, old.getHours(), old.getMinutes(), old.getSeconds()).getTime() });
  }
</script>

<div class="gallery" role="group" aria-label="Gallery {block.content}" tabindex="-1" {onpaste}>
  <div class="head">
    <TextLine {block} placeholder="Gallery Title..." />
    {#if !ed.isFixed(block.id)}
      <button type="button" class={["icon-btn", "mini", { on: block.isLocked }]} aria-label={block.isLocked ? "Unlock gallery" : "Lock gallery"} onclick={() => ed.update(block.id, { isLocked: !block.isLocked })}><Icon name="lock" size={16} /></button>
      <button type="button" class="icon-btn mini" aria-label="Gallery settings" onclick={() => (settingsOpen = true)}><Icon name="tune" size={16} /></button>
      {#if s.showDate}<DateSystemToggle {block} />{/if}
    {/if}
    {#if !locked}
      <div class="add-wrap">
        <button type="button" class="btn tonal small-btn" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><Icon name="add" size={16} />Add</button>
        {#if menuOpen}
          <div class="menu-pop" role="menu">
            <button type="button" role="menuitem" onclick={addPhotos}>Add Photos</button>
            <button type="button" role="menuitem" onclick={() => ((menuOpen = false), (linkError = ""), (linkOpen = true))}>Add from a Link</button>
            <button type="button" role="menuitem" onclick={() => ((menuOpen = false), (colorOpen = true))}>Add Solid Color</button>
          </div>
        {/if}
      </div>
    {/if}
  </div>
  {#if block.galleryItems.length}
    <div class="grid">
      {#each block.galleryItems as item, i (item.id)}
        <div class="tile" {@attach rightClick(() => [
          { label: "View", run: () => (lightbox = i) },
          !locked && { label: "Remove", danger: true, run: () => remove(item) },
        ], `${item.title || `Photo ${i + 1}`} options`)}>
          <button type="button" class="view" aria-label="View {item.title || `photo ${i + 1}`}" onclick={() => (lightbox = i)}>
            {#if isColor(item.url)}<span class="solid" style:background={item.url}></span>{:else}<MediaImage url={item.url} alt={item.title} />{/if}
          </button>
          {#if s.showDate}
            {#if locked}<span class="badge date">{dateOf(item.timestamp)}</span>
            {:else}<button type="button" class="badge date pick-date" title="Change the date" aria-label="Date {dateOf(item.timestamp)}, change it" onclick={() => (dating = item)}>{dateOf(item.timestamp)}</button>{/if}
          {/if}
          {#if !locked}<button type="button" class="badge del" aria-label="Remove {item.title || `photo ${i + 1}`}" onclick={() => remove(item)}><UiIcon name="close" size={16} /></button>{/if}
          {#if s.showTitle || s.showComment || s.showNumbers}
            <div class="caption">
              <div class="texts">
                {#if s.showTitle}<input class="t" placeholder={locked ? "" : "Title..."} aria-label="Title of photo {i + 1}" value={item.title} readonly={locked} oninput={(e) => setItem(item.id, { title: e.currentTarget.value })} dir="auto" />{/if}
                {#if s.showComment}<input class="c" placeholder={locked ? "" : "Add comment..."} aria-label="Comment on photo {i + 1}" value={item.comment} readonly={locked} oninput={(e) => setItem(item.id, { comment: e.currentTarget.value })} dir="auto" />{/if}
              </div>
              {#if s.showNumbers}<span class="num">{i + 1}</span>{/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {:else}
    <p class="small muted empty">{locked ? "No photos yet." : "No photos yet. Add some, or paste one here."}</p>
  {/if}
</div>

<Dialog bind:open={linkOpen} title="Add from a Link" confirmText={fetching ? "Downloading…" : "Add"} confirmEnabled={!!link.trim() && !fetching} onconfirm={addFromLink}>
  <label class="field-label" for="gallery-link-{block.id}">Picture address</label>
  <input id="gallery-link-{block.id}" class="field" type="url" bind:value={link} placeholder="https://…/photo.jpg" spellcheck="false" />
  {#if linkError}<p class="error-text">{linkError}</p>{:else}<p class="small muted">Right-click a picture on a website and copy its image address. Loom saves a copy, so it shows even offline.</p>{/if}
</Dialog>

<Dialog bind:open={colorOpen} title="Add Solid Color" confirmText="Add" onconfirm={() => { add([color.toUpperCase()]); colorOpen = false; }}>
  <input type="color" class="color" aria-label="Colour" bind:value={color} />
</Dialog>

<Dialog bind:open={settingsOpen} title="Gallery Visibility Settings" confirmText={null} dismissText="Done">
  {#each [["showDate", "Show Date Badge"], ["showTitle", "Show Title"], ["showComment", "Show Comment"], ["showNumbers", "Show Position Numbers"]] as [k, label]}
    <label class="switch-row">
      <span>{label}</span>
      <input type="checkbox" checked={s[k as keyof typeof s]} onchange={(e) => setSettings({ [k]: e.currentTarget.checked })} />
    </label>
  {/each}
</Dialog>

<Dialog
  open={lightbox !== null}
  onclose={() => (lightbox = null)}
  title={shown?.title || `Photo ${(lightbox ?? 0) + 1} of ${block.galleryItems.length}`}
  confirmText={null}
  dismissText="Close"
  width={900}>
  {#snippet extra()}
    <button type="button" class="btn text" disabled={!lightbox} onclick={() => (lightbox = (lightbox ?? 1) - 1)}>‹ Previous</button>
    <button type="button" class="btn text" disabled={lightbox === null || lightbox >= block.galleryItems.length - 1} onclick={() => (lightbox = (lightbox ?? 0) + 1)}>Next ›</button>
  {/snippet}
  {#if shown}
    <div class="big">
      {#if isColor(shown.url)}<span class="solid" style:background={shown.url}></span>{:else}<MediaImage url={shown.url} alt={shown.title} fit="contain" />{/if}
    </div>
    {#if shown.comment}<p dir="auto">{shown.comment}</p>{/if}
    {#if locked}<p class="small muted">{dateOf(shown.timestamp)}</p>
    {:else}<button type="button" class="btn text small lightbox-date" title="Change the date" onclick={() => (dating = shown)}>{dateOf(shown.timestamp)}</button>{/if}
  {/if}
</Dialog>

{#if dating}
  <DatePicker open title="Photo date" {jalali} value={dateIdOf(new Date(dating.timestamp))} onclose={() => (dating = null)} onpick={(d) => { const it = dating!; dating = null; setDate(it, d); }} />
{/if}

<style>
  .pick-date {
    cursor: pointer;
  }
  .pick-date:hover,
  .pick-date:focus-visible {
    background: rgba(0, 0, 0, 0.75);
    text-decoration: underline;
  }
  .lightbox-date {
    padding-inline: 0;
  }
  .gallery {
    margin: 6px 0;
    outline: none;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .head :global(.line) {
    font-weight: 700;
    font-size: 1.05rem;
  }
  .icon-btn.mini {
    width: 30px;
    height: 30px;
    color: var(--on-surface-variant);
    opacity: 0.6;
  }
  .icon-btn.mini.on {
    color: var(--primary);
    opacity: 1;
  }
  .small-btn {
    min-height: 30px;
    font-size: 0.85rem;
    padding: 0 10px;
  }
  .add-wrap {
    position: relative;
  }
  .menu-pop {
    position: absolute;
    right: 0;
    top: 34px;
    z-index: 20;
    min-width: 170px;
    padding: 4px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .menu-pop button {
    display: block;
    width: 100%;
    padding: 8px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
  }
  .menu-pop button:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
    margin-top: 8px;
  }
  .tile {
    position: relative;
    aspect-ratio: 1;
    border-radius: 12px;
    overflow: hidden;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .view {
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    background: transparent;
    display: block;
  }
  .solid {
    display: block;
    width: 100%;
    height: 100%;
  }
  .badge {
    position: absolute;
    top: 6px;
    padding: 3px 6px;
    border: none;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.5);
    color: #fff;
    font-size: 0.65rem;
    font-weight: 700;
  }
  .date {
    left: 6px;
  }
  .del {
    right: 6px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    padding: 0;
    opacity: 0;
  }
  .tile:hover .del,
  .del:focus-visible {
    opacity: 1;
  }
  .caption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: flex-end;
    gap: 6px;
    padding: 18px 10px 8px;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.8));
  }
  .texts {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .caption input {
    width: 100%;
    border: none;
    background: transparent;
    color: #fff;
    outline: none;
    padding: 0;
  }
  .caption input::placeholder {
    color: rgba(255, 255, 255, 0.6);
  }
  .t {
    font-weight: 700;
    font-size: 0.85rem;
  }
  .c {
    font-size: 0.75rem;
  }
  .num {
    color: #fff;
    font-weight: 700;
    font-size: 0.8rem;
  }
  .empty {
    padding: 8px 0;
  }
  .color {
    width: 100%;
    height: 60px;
    border: none;
    background: transparent;
  }
  .big {
    height: min(65vh, 600px);
    border-radius: 12px;
    overflow: hidden;
    background: #000;
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
  }
  .switch-row input {
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
</style>
