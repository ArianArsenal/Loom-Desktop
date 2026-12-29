<script lang="ts">
  // New tag, edit tag (name and colour) and delete-tag confirmation, for one part of Loom (Spaces, Tasks or
  // Diary keep their own tags). Deleting takes the tag off what uses it there (diary entries move to
  // "Personal"); Undo brings it all back.
  import { createTag, deleteTag, editTag, namesIn, type TagScope } from "../data/tags";
  import type { NoteTag } from "../home/homeData.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  let { scope }: { scope: TagScope } = $props();
  const SWATCHES = ["#4CAF50", "#2196F3", "#9C27B0", "#F44336", "#FF9800", "#6C98C6", "#009688", "#795548"];

  // ---- New or edit
  let formOpen = $state(false);
  let editing = $state<NoteTag | null>(null);
  let name = $state("");
  let color = $state(SWATCHES[1]);
  let existing = $state<string[]>([]);
  let done: ((name: string) => void) | undefined;
  let undone: ((name: string) => void) | undefined;
  export async function openNew(oncreated?: (name: string) => void) {
    done = oncreated;
    undone = undefined;
    editing = null;
    name = "";
    color = SWATCHES[1];
    existing = await namesIn(scope);
    formOpen = true;
  }
  /** `onedited(newName)` after saving; `onundone(newName)` when its Undo puts the old name back */
  export async function openEdit(tag: NoteTag, onedited?: (name: string) => void, onundone?: (name: string) => void) {
    done = onedited;
    undone = onundone;
    editing = tag;
    name = tag.name;
    color = /^#[0-9a-f]{6}$/i.test(tag.colorHex) ? tag.colorHex : SWATCHES[1];
    existing = (await namesIn(scope)).filter((n) => n !== tag.name.toLowerCase());
    formOpen = true;
  }
  const clash = $derived(existing.includes(name.trim().toLowerCase()));
  async function submit() {
    const n = name.trim();
    formOpen = false;
    if (!editing) {
      await createTag(scope, n, color.toUpperCase());
      done?.(n);
      return;
    }
    const was = editing;
    const undo = await editTag(scope, was, n, color.toUpperCase());
    done?.(n);
    const back = undone;
    snackbar.undo("Tag saved", async () => {
      await undo();
      back?.(n);
    });
  }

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
    const undo = await deleteTag(scope, tag);
    deleted?.();
    const back = restored;
    snackbar.undo("Tag deleted", async () => {
      await undo();
      back?.();
    });
  }
  const whatKeeps = $derived(
    scope === "diary" ? 'Entries with this tag keep their text and move to "Personal".' : scope === "space" ? "Spaces with this tag keep everything else; only the tag comes off." : "Tasks with this tag keep everything else; only the tag comes off.",
  );
</script>

<Dialog
  bind:open={formOpen}
  title={editing ? "Edit Tag" : "Create Custom Tag"}
  confirmText={editing ? "Save" : "Create"}
  confirmEnabled={!!name.trim() && !clash}
  onconfirm={submit}>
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
  <p>{whatKeeps}</p>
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
