<script lang="ts">
  // New tag (name and colour) and delete-tag confirmation, shared by the entry list and the editor.
  // Deleting moves the tag's entries to "Personal"; Undo brings both back.
  import { addTag, deleteTag, DEFAULT_TAG, restoreTag, type DiaryNote } from "../data/journal";
  import { list } from "../data/live.svelte";
  import type { NoteTag } from "../home/homeData.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  const SWATCHES = ["#4CAF50", "#2196F3", "#9C27B0", "#F44336", "#FF9800", "#6C98C6", "#009688", "#795548"];

  // ---- New tag
  let newOpen = $state(false);
  let name = $state("");
  let color = $state(SWATCHES[1]);
  let existing = $state<string[]>([]);
  let created: ((name: string) => void) | undefined;
  export async function openNew(oncreated?: (name: string) => void) {
    created = oncreated;
    name = "";
    color = SWATCHES[1];
    existing = (await list<NoteTag>("note_tags")).map((t) => t.name.toLowerCase());
    newOpen = true;
  }
  const clash = $derived(existing.includes(name.trim().toLowerCase()));

  // ---- Delete
  let delOpen = $state(false);
  let toDelete = $state<NoteTag | null>(null);
  let deleted: (() => void) | undefined;
  let restored: (() => void) | undefined;
  export function confirmDelete(tag: NoteTag, ondeleted?: () => void, onrestored?: () => void) {
    toDelete = tag;
    deleted = ondeleted;
    restored = onrestored;
    delOpen = true;
  }
  async function doDelete() {
    const tag = toDelete!;
    delOpen = false;
    const affected = await deleteTag(tag, await list<DiaryNote>("diary_notes"));
    deleted?.();
    const back = restored;
    snackbar.undo("Tag deleted", async () => {
      await restoreTag(tag, affected);
      back?.();
    });
  }
</script>

<Dialog
  bind:open={newOpen}
  title="Create Custom Tag"
  confirmText="Create"
  confirmEnabled={!!name.trim() && !clash}
  onconfirm={async () => {
    await addTag(name, color.toUpperCase());
    created?.(name.trim());
    newOpen = false;
  }}>
  <label class="field-label" for="tag-name">Tag Name</label>
  <input id="tag-name" class="field" bind:value={name} dir="auto" />
  {#if clash}<p class="error-text">You already have this tag</p>{/if}
  <span class="field-label">Colour</span>
  <div class="swatches">
    {#each SWATCHES as s}
      <button type="button" class={{ on: color.toLowerCase() === s.toLowerCase() }} style:background={s} aria-label="Colour {s}" onclick={() => (color = s)}></button>
    {/each}
    <input type="color" aria-label="Any colour" bind:value={color} />
  </div>
  <p class="preview" style:color style:border-color={color}>{name.trim() || "Tag"}</p>
</Dialog>

<Dialog bind:open={delOpen} title={`Delete tag "${toDelete?.name ?? ""}"?`} confirmText="Delete" destructive onconfirm={doDelete}>
  <p>Entries with this tag keep their text and move to "{DEFAULT_TAG}".</p>
</Dialog>

<style>
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .swatches button {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 2px solid transparent;
  }
  .swatches button.on {
    border-color: var(--on-surface);
  }
  input[type="color"] {
    width: 36px;
    height: 32px;
    border: none;
    background: transparent;
    padding: 0;
  }
  .preview {
    display: inline-block;
    align-self: flex-start;
    padding: 4px 12px;
    border: 1px solid;
    border-radius: 8px;
    font-size: 0.85rem;
  }
</style>
