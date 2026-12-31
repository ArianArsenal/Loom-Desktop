<script lang="ts">
  // New tag, edit tag (name and colour) and delete-tag confirmation, for one part of Loom (Spaces, Tasks or
  // Diary keep their own tags). Deleting takes the tag off what uses it there (diary entries move to
  // "Personal"); Undo brings it all back.
  import { createTag, deleteTag, editTag, namesIn, type TagScope } from "../data/tags";
  import type { NoteTag } from "../home/homeData.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { isPrivateTag, setTagPrivate } from "../data/journalTags";
  import { lock } from "../security/lock.svelte";

  let { scope }: { scope: TagScope } = $props();
  const SWATCHES = ["#4CAF50", "#2196F3", "#9C27B0", "#F44336", "#FF9800", "#6C98C6", "#009688", "#795548"];

  // ---- New or edit
  let formOpen = $state(false);
  let editing = $state<NoteTag | null>(null);
  let name = $state("");
  let color = $state(SWATCHES[1]);
  let existing = $state<string[]>([]);
  // Journal tags can be private (every entry with the tag is private and needs the password)
  let priv = $state(false);
  let wasPriv = false;
  let done: ((name: string) => void) | undefined;
  let undone: ((name: string) => void) | undefined;
  export async function openNew(oncreated?: (name: string) => void) {
    done = oncreated;
    undone = undefined;
    editing = null;
    name = "";
    color = SWATCHES[1];
    priv = wasPriv = false;
    existing = await namesIn(scope);
    formOpen = true;
  }
  /** `onedited(newName)` after saving; `onundone(newName)` when its Undo puts the old name back */
  export async function openEdit(tag: NoteTag, onedited?: (name: string) => void, onundone?: (name: string) => void) {
    // A private tag needs the password to change, every time
    if (scope === "diary" && isPrivateTag(tag.name) && !(await lock.confirm(`"${tag.name}" is a private tag. Enter your password to edit it.`))) return;
    priv = wasPriv = scope === "diary" && isPrivateTag(tag.name);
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
      if (priv) await setTagPrivate(n, true);
      done?.(n);
      return;
    }
    const was = editing;
    const undo = await editTag(scope, was, n, color.toUpperCase());
    const undoPriv = priv !== wasPriv ? await setTagPrivate(n, priv) : null;
    done?.(n);
    const back = undone;
    snackbar.undo(priv !== wasPriv ? (priv ? "Tag saved; its entries are private now" : "Tag saved; its entries are no longer private") : "Tag saved", async () => {
      await undoPriv?.();
      await undo();
      back?.(n);
    });
  }

  // ---- Delete
  let delOpen = $state(false);
  let toDelete = $state<NoteTag | null>(null);
  let deleted: (() => void) | undefined;
  let restored: (() => void) | undefined;
  export async function confirmDelete(tag: NoteTag, ondeleted?: () => void, onrestored?: () => void) {
    if (scope === "diary" && isPrivateTag(tag.name) && !(await lock.confirm(`"${tag.name}" is a private tag. Enter your password to delete it.`))) return;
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
    scope === "diary"
      ? toDelete && isPrivateTag(toDelete.name)
        ? "Entries keep their text and other tags (or move to \"Personal\"), and are no longer private unless another tag is."
        : 'Entries keep their text and other tags (or move to "Personal").' : scope === "space" ? "Spaces with this tag keep everything else; only the tag comes off." : "Tasks with this tag keep everything else; only the tag comes off.",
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
  {#if scope === "diary"}
    <label class="row priv">
      <input type="checkbox" bind:checked={priv} disabled={!lock.hasPassword && !priv} />
      <span>Private tag<span class="small muted block">{lock.hasPassword ? "Entries with this tag are private and need your password" : "Set a password in Settings ▸ Privacy first"}</span></span>
    </label>
  {/if}
</Dialog>

<Dialog bind:open={delOpen} title={`Delete tag "${toDelete?.name ?? ""}"?`} confirmText="Delete" destructive onconfirm={doDelete}>
  <p>{whatKeeps}</p>
</Dialog>

<style>
  .priv {
    gap: 10px;
    align-items: flex-start;
    margin-top: 12px;
  }
  .priv input {
    margin-top: 3px;
  }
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
