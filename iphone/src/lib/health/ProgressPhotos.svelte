<script lang="ts">
  // Progress photos under Measurements: one per day (kept in Loom's media folder and in backups), the
  // newest few as thumbnails, and a viewer that puts any two days side by side.
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "../api";
  import { clock, shortDateLabel } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import MediaImage from "../ui/MediaImage.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  const KEY = "progress_photos";
  const all = () => prefs.json<Record<string, string>>(KEY, {});
  const photos = $derived(all());
  /** Newest first */
  const days = $derived(Object.keys(photos).sort().reverse());

  async function add() {
    const path = await pickFile({ multiple: false, filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "webp", "bmp", "gif"] }] });
    if (typeof path !== "string") return;
    try {
      const url = await backupApi.mediaAdd(path);
      const day = clock.today, old = all()[day];
      await prefs.setJson(KEY, { ...all(), [day]: url });
      if (old) snackbar.undo("Today's photo replaced", () => prefs.setJson(KEY, { ...all(), [day]: old }));
      else snackbar.show("Progress photo saved for today");
    } catch (e) {
      snackbar.show(String(e));
    }
  }
  async function remove(day: string) {
    const url = all()[day];
    const rest = { ...all() };
    delete rest[day];
    await prefs.setJson(KEY, rest);
    snackbar.undo(`Photo of ${shortDateLabel(day)} removed`, () => prefs.setJson(KEY, { ...all(), [day]: url }));
    if (!Object.keys(rest).length) viewOpen = false;
    else {
      if (!rest[left]) left = Object.keys(rest).sort()[0];
      if (!rest[right]) right = Object.keys(rest).sort().at(-1)!;
    }
  }

  const sides = $derived<("left" | "right")[]>(days.length > 1 ? ["left", "right"] : ["right"]);
  let viewOpen = $state(false);
  let left = $state("");
  let right = $state("");
  /** Opens on one day, next to the oldest photo (or on its own when it's the only one) */
  function view(day: string) {
    const oldest = days.at(-1)!;
    right = day;
    left = day === oldest ? days[0] : oldest;
    viewOpen = true;
  }
</script>

<div class="photos">
  <div class="head">
    <span class="title">Progress photos</span>
    <span class="spacer"></span>
    {#if days.length > 1}<button class="btn text" onclick={() => view(days[0])}>Compare</button>{/if}
    <button class="btn text" onclick={add}><Icon name="add" size={18} />Photo</button>
  </div>
  {#if days.length}
    <div class="strip">
      {#each days.slice(0, 4) as d (d)}
        <button class="thumb" aria-label="Progress photo, {shortDateLabel(d)}" onclick={() => view(d)}>
          <MediaImage url={photos[d]} alt="" />
          <span class="date">{shortDateLabel(d)}</span>
        </button>
      {/each}
      {#if days.length > 4}<button class="thumb more" onclick={() => view(days[0])}>+{days.length - 4}</button>{/if}
    </div>
  {:else}
    <p class="small muted">Add a photo now and then to see your progress side by side.</p>
  {/if}
</div>

<Dialog bind:open={viewOpen} title="Progress photos" confirmText={null} dismissText="Close" width={days.length > 1 ? 780 : 420}>
  <div class={["compare", { single: days.length < 2 }]}>
    {#each sides as side (side)}
      {@const day = side === "left" ? left : right}
      <div class="pane">
        <div class="pick">
          <select class="field" aria-label={side === "left" ? "Photo on the left" : "Photo on the right"} value={day} onchange={(e) => (side === "left" ? (left = e.currentTarget.value) : (right = e.currentTarget.value))}>
            {#each days as d (d)}<option value={d}>{shortDateLabel(d)}</option>{/each}
          </select>
          <button class="icon-btn" aria-label="Remove the photo of {shortDateLabel(day)}" title="Remove this photo" onclick={() => remove(day)}><Icon name="delete" size={20} /></button>
        </div>
        <div class="frame">{#if photos[day]}<MediaImage url={photos[day]} alt="Progress photo, {shortDateLabel(day)}" fit="contain" />{/if}</div>
      </div>
    {/each}
  </div>
</Dialog>

<style>
  .photos {
    margin-top: 14px;
    padding-top: 10px;
    border-top: 1px solid var(--outline-variant);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .title {
    font-weight: 600;
    font-size: 0.9rem;
  }
  .head .btn {
    min-height: 32px;
    padding: 0 10px;
  }
  .strip {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8px;
    margin-top: 6px;
  }
  .thumb {
    position: relative;
    aspect-ratio: 3 / 4;
    padding: 0;
    border: none;
    border-radius: 10px;
    overflow: hidden;
    background: var(--surface-container-high);
    cursor: pointer;
  }
  .thumb :global(img) {
    width: 100%;
    height: 100%;
  }
  .thumb .date {
    position: absolute;
    inset: auto 0 0 0;
    padding: 10px 4px 3px;
    font-size: 0.7rem;
    color: #fff;
    background: linear-gradient(transparent, rgb(0 0 0 / 0.6));
  }
  .thumb.more {
    font-weight: 700;
    color: var(--on-surface-variant);
  }
  .compare {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .compare.single {
    grid-template-columns: 1fr;
  }
  .pane {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .pick .field {
    flex: 1;
  }
  .frame {
    height: min(60vh, 460px);
    border-radius: 12px;
    overflow: hidden;
    background: var(--surface-container-high);
  }
  .frame :global(img) {
    width: 100%;
    height: 100%;
  }
</style>
