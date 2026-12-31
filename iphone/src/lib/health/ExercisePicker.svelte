<script lang="ts">
  // Exercise name with the library: body-part chips, suggestions grouped by body part, "Add as new".
  // Right-click (or the ⋮ on a suggestion) edits it: rename, body part, delete.
  import { CATEGORIES, categoryOf, deleteTemplate, ensureTemplate, nameClash, renameTemplate, setTemplateCategory, type ExerciseTemplate } from "../data/workouts";
  import { snackbar } from "../ui/snackbar.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { health } from "./healthData.svelte";

  let { value = $bindable(""), onpicked, id = "ex-name" }: { value?: string; onpicked?: (name: string) => void; id?: string } = $props();

  let filter = $state<string | null>(null);
  let focused = $state(false);
  let editing = $state<ExerciseTemplate | null>(null);
  let editOpen = $state(false);
  let editName = $state("");
  let editCat = $state("Other");
  let confirmDelete = $state(false);
  /** The exercise that already has the new name: asked before merging into it */
  let mergeInto = $state<ExerciseTemplate | null>(null);
  const loggedTimes = (name: string) => new Set(health.exercises.filter((e) => e.exerciseName.trim().toLowerCase() === name.trim().toLowerCase()).map((e) => e.dateId)).size;
  let input: HTMLInputElement | undefined = $state();

  const q = $derived(value.trim().toLowerCase());
  const matches = $derived(
    health.templates.filter((t) => (!filter || categoryOf(t.category) === filter) && (!q || t.name.toLowerCase().includes(q))),
  );
  const groups = $derived(
    CATEGORIES.map((c) => ({ c, items: matches.filter((t) => categoryOf(t.category) === c) })).filter((g) => g.items.length),
  );
  const exact = $derived(health.templates.some((t) => t.name.trim().toLowerCase() === q));
  const show = $derived(focused && (groups.length > 0 || (!!q && !exact)));

  function pick(name: string) {
    value = name;
    focused = false;
    onpicked?.(name);
  }
  async function addNew() {
    const name = value.trim();
    await ensureTemplate(name, filter ?? "Other");
    pick(name);
  }
  function edit(t: ExerciseTemplate) {
    editing = t;
    editName = t.name;
    editCat = categoryOf(t.category);
    confirmDelete = false;
    mergeInto = null;
    editOpen = true;
  }
  async function saveEdit() {
    if (!editing) return;
    const clash = nameClash(health.templates, editing, editName);
    if (clash && !mergeInto) return void (mergeInto = clash); // ask first
    if (!clash && editCat !== categoryOf(editing.category)) await setTemplateCategory(editing, editCat);
    if (editName.trim() && editName.trim() !== editing.name) {
      const from = editing.name;
      const undo = await renameTemplate({ ...editing, category: editCat }, editName);
      if (clash) {
        if (value.trim().toLowerCase() === from.trim().toLowerCase()) value = clash.name;
        snackbar.undo(`Merged “${from}” into “${clash.name}”`, undo);
      }
    }
    editOpen = false;
  }
  async function doDelete() {
    if (editing) await deleteTemplate(editing);
    editOpen = false;
  }
</script>

<div class="picker">
  <div class="chips" role="group" aria-label="Body part">
    <button type="button" class={["chip", { selected: filter === null }]} onclick={() => (filter = null)}>All</button>
    {#each CATEGORIES as c}
      <button type="button" class={["chip", { selected: filter === c }]} onclick={() => (filter = filter === c ? null : c)}>{c}</button>
    {/each}
  </div>
  <label class="field-label" for={id}>Exercise</label>
  <input
    {id}
    class="field"
    placeholder="Search or type a new exercise"
    autocomplete="off"
    bind:value
    dir="auto"
    bind:this={input}
    onfocus={() => (focused = true)}
    oninput={() => (focused = true)}
    onblur={() =>
      setTimeout(() => {
        // Only close if focus really left (a quick blur/focus must not hide the list)
        if (document.activeElement !== input) focused = false;
      }, 150)} />
  {#if show}
    <div class="suggestions" role="listbox" aria-label="Exercises">
      {#if q && !exact}
        <button type="button" class="add" onmousedown={(e) => e.preventDefault()} onclick={addNew}>
          Add “{value.trim()}” as a new exercise{filter ? ` (${filter})` : ""}
        </button>
      {/if}
      {#each groups as g (g.c)}
        <p class="group">{g.c}</p>
        {#each g.items as t (t.id)}
          <div class="item">
            <button
              type="button"
              role="option"
              aria-selected={t.name === value}
              class="name"
              onmousedown={(e) => e.preventDefault()}
              onclick={() => pick(t.name)}
              oncontextmenu={(e) => {
                e.preventDefault();
                edit(t);
              }}
              dir="auto">{t.name}</button>
            <button type="button" class="icon-btn edit" aria-label="Edit {t.name}" title="Edit" onmousedown={(e) => e.preventDefault()} onclick={() => edit(t)}>⋯</button>
          </div>
        {/each}
      {/each}
    </div>
  {/if}
</div>

<Dialog
  bind:open={editOpen}
  title={confirmDelete ? `Delete “${editing?.name}”?` : mergeInto ? `Merge into “${mergeInto.name}”?` : "Edit exercise"}
  confirmText={confirmDelete ? "Delete" : mergeInto ? "Merge" : "Save"}
  destructive={confirmDelete}
  confirmEnabled={confirmDelete || !!editName.trim()}
  onconfirm={confirmDelete ? doDelete : saveEdit}>
  {#snippet extra()}
    {#if !confirmDelete}<button type="button" class="btn text danger" onclick={() => (confirmDelete = true)}>Delete</button>{/if}
  {/snippet}
  {#if confirmDelete}
    <p>It disappears from the suggestions. Past logs keep their name and history.</p>
  {:else if mergeInto && editing}
    <p>
      “{mergeInto.name}” is already in your library. Merging moves {loggedTimes(editing.name) === 1 ? "the 1 day" : `all ${loggedTimes(editing.name)} days`} of
      “{editing.name}” into it, so records, medals and “Last” count them as {mergeInto.name}, and “{editing.name}” leaves the list.
    </p>
    <button type="button" class="btn text" onclick={() => (mergeInto = null)}>Back to editing</button>
  {:else}
    <input class="field" bind:value={editName} aria-label="Name" dir="auto" />
    <span class="field-label">Body part</span>
    <div class="chips">
      {#each CATEGORIES as c}
        <button type="button" class={["chip", { selected: editCat === c }]} onclick={() => (editCat = c)}>{c}</button>
      {/each}
    </div>
    <p class="muted small">Renaming also updates past logs and routines, so history and records follow.</p>
  {/if}
</Dialog>

<style>
  .picker {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips .chip {
    min-height: 28px;
    padding: 0 10px;
    font-size: 0.85rem;
  }
  .suggestions {
    max-height: 260px;
    overflow-y: auto;
    border: 1px solid var(--outline-variant);
    border-radius: 12px;
    padding: 4px;
    background: var(--surface-container-highest);
  }
  .group {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--primary);
    margin: 8px 8px 2px;
  }
  .item {
    display: flex;
    align-items: center;
  }
  .name,
  .add {
    flex: 1;
    min-height: 36px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
  }
  .add {
    color: var(--primary);
    font-weight: 600;
    width: 100%;
  }
  .name:hover,
  .add:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .edit {
    width: 30px;
    height: 30px;
    opacity: 0.5;
  }
  .item:hover .edit {
    opacity: 1;
  }
</style>
