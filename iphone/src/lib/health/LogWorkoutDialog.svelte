<script lang="ts">
  import { showWeight } from "$lib/units";
  import { rightClick } from "../ui/rightClick.svelte";
  // Log a workout: one exercise (pre-filled from last time), or a routine — pick, build, edit, log.
  import { untrack } from "svelte";
  import {
    addExercise, deletePreset, fmtWeight, logPreset, planOf, restorePreset, savePreset, setSummary, setsOf, statsBeforeToday,
    type PresetExercise, type WorkoutPreset,
  } from "../data/workouts";
  import { shortDateLabel } from "../dates.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import ExerciseFields from "./ExerciseFields.svelte";
  import ExercisePicker from "./ExercisePicker.svelte";
  import { ExerciseForm } from "./exerciseForm.svelte";
  import { health } from "./healthData.svelte";
  import { noteOf } from "./workoutExtras";
  import { historyOf } from "../data/workouts";

  let {
    open = $bindable(false),
    tab = $bindable<"exercise" | "routine">("exercise"),
    routineName = null,
    dateId = undefined,
  }: { open?: boolean; tab?: "exercise" | "routine"; routineName?: string | null; dateId?: string } = $props();

  // ---- Exercise tab
  const form = new ExerciseForm();
  let showErrors = $state(false);
  let picked = $state("");
  let historyOpen = $state(false);
  const stats = $derived(picked ? statsBeforeToday(health.exercises, picked) : null);

  // ---- Routine tab
  let routineId = $state(0);
  let name = $state("");
  let entries = $state<PresetExercise[]>([]);
  let saved = $state(true);
  let editingIndex = $state<number | null>(null);
  let entryForm = $state(new ExerciseForm());
  let entryOpen = $state(false);
  let confirmDelete = $state(false);
  let askSave = $state(false);
  const builder = new ExerciseForm();
  let builderErrors = $state(false);

  function load(p: WorkoutPreset | undefined) {
    routineId = p?.id ?? 0;
    name = p?.presetName ?? "";
    entries = p ? p.exercises.map((x) => ({ ...x })) : [];
    saved = true;
  }

  // Fresh each time it opens; a routine asked for by name opens on it
  $effect(() => {
    if (!open) return;
    untrack(() => {
      form.reset();
      showErrors = false;
      picked = "";
      builder.reset();
      load(routineName ? health.presets.find((p) => p.presetName.toLowerCase() === routineName!.toLowerCase()) : undefined);
    });
  });

  function onPicked(n: string) {
    picked = n;
    const last = statsBeforeToday(health.exercises, n).last;
    if (last) form.fill(setsOf(last), last.isTimeBased);
  }

  async function logExercise() {
    if (!form.isValid) {
      showErrors = true;
      return;
    }
    await addExercise(form.name, form.timed, form.toSets(), dateId);
    snackbar.show(`Logged ${form.name.trim()}`);
    open = false;
  }

  function setEntries(list: PresetExercise[]) {
    entries = list;
    saved = false;
  }
  function move(i: number, by: number) {
    const next = [...entries];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setEntries(next);
  }
  function editEntry(i: number) {
    editingIndex = i;
    entryForm = ExerciseForm.from(entries[i]);
    entryOpen = true;
  }
  function saveEntry() {
    if (editingIndex === null || !entryForm.isValid) return;
    const next = [...entries];
    next[editingIndex] = { ...entryForm.toPreset(), name: entries[editingIndex].name };
    setEntries(next);
    entryOpen = false;
  }
  function addToRoutine() {
    if (!builder.isValid) {
      builderErrors = true;
      return;
    }
    setEntries([...entries, builder.toPreset()]);
    builder.reset();
    builderErrors = false;
  }
  async function save() {
    routineId = await savePreset(routineId, name, entries);
    saved = true;
  }
  async function log() {
    await logPreset(name.trim() || "Workout", entries, dateId);
    snackbar.show(`Logged ${name.trim() || "workout"}`);
    open = false;
  }
  async function doDelete() {
    const p = health.presets.find((x) => x.id === routineId);
    confirmDelete = false;
    if (!p) return;
    await deletePreset(p);
    load(undefined);
    snackbar.undo(`Deleted ${p.presetName}`, () => restorePreset(p));
  }
  // The newest note written on this exercise, shown while logging it again
  const lastNote = $derived(form.name.trim() ? historyOf(health.exercises, form.name).map((e) => noteOf(e.id)).find(Boolean) ?? "" : "");
</script>

<Dialog bind:open title="Log Workout" width={600}>
  {#snippet actions()}
    {#if tab === "exercise"}
      <div class="spacer"></div>
      <button type="button" class="btn text" onclick={() => (open = false)}>Cancel</button>
      <button type="button" class="btn" disabled={!form.name.trim()} onclick={logExercise}>Log</button>
    {:else}
      {#if routineId}<button type="button" class="btn text danger" onclick={() => (confirmDelete = true)}>Delete</button>{/if}
      <div class="spacer"></div>
      <button type="button" class="btn tonal" disabled={!entries.length} onclick={() => (!saved && routineId ? (askSave = true) : log())}>Log</button>
      <button type="button" class="btn" disabled={!name.trim() || !entries.length || saved} onclick={async () => {
        await save();
        snackbar.show("Routine saved");
      }}>Save</button>
    {/if}
  {/snippet}

  <div class="tabs" role="tablist">
    <button type="button" role="tab" aria-selected={tab === "exercise"} class={{ on: tab === "exercise" }} onclick={() => (tab = "exercise")}>Exercise</button>
    <button type="button" role="tab" aria-selected={tab === "routine"} class={{ on: tab === "routine" }} onclick={() => (tab = "routine")}>Routines</button>
  </div>

  {#if tab === "exercise"}
    <ExercisePicker bind:value={form.name} onpicked={onPicked} />
    {#if stats?.last}
      <div class="row last">
        <span class="muted small spacer">
          Last: {setSummary(setsOf(stats.last), stats.last.isTimeBased)} ({shortDateLabel(stats.last.dateId)}){stats.prWeight > 0 ? ` · PR ${showWeight(stats.prWeight)}` : ""}
        </span>
        <button type="button" class="btn text" onclick={() => (historyOpen = true)}>History</button>
      </div>
    {/if}
    {#if lastNote}<p class="small last-note" dir="auto">Your note: {lastNote}</p>{/if}
    <ExerciseFields {form} {showErrors} />
  {:else}
    <label class="field-label" for="routine-pick">Routine</label>
    <select
      id="routine-pick"
      class="field"
      value={routineId}
      onchange={(e) => load(health.presets.find((p) => p.id === Number(e.currentTarget.value)))}>
      <option value={0}>New routine</option>
      {#each health.presets as p (p.id)}<option value={p.id}>{p.presetName}</option>{/each}
    </select>
    <input class="field" placeholder="Routine name (e.g. Push day)" bind:value={name} oninput={() => (saved = false)} dir="auto" />
    <div class="entries">
      {#if !entries.length}<p class="muted small pad">No exercises yet. Add them below.</p>{/if}
      {#each entries as ex, i (i + ex.name)}
        <div class="entry" {@attach rightClick(() => [
          { label: "Edit", run: () => editEntry(i) },
          i > 0 && { label: "Move up", run: () => move(i, -1) },
          i < entries.length - 1 && { label: "Move down", run: () => move(i, 1) },
          { label: "Remove", danger: true, run: () => setEntries(entries.filter((_, j) => j !== i)) },
        ], `${ex.name} options`)}>
          <button type="button" class="entry-body" onclick={() => editEntry(i)}>
            <span class="entry-name" dir="auto">{ex.name}</span>
            <span class="muted small">{ex.sets} × {setSummary(planOf(ex), ex.isTimeBased)}</span>
          </button>
          <button type="button" class="icon-btn" aria-label="Move {ex.name} up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="expand" size={20} /></button>
          <button type="button" class="icon-btn down" aria-label="Move {ex.name} down" disabled={i === entries.length - 1} onclick={() => move(i, 1)}
            ><Icon name="expand" size={20} /></button>
          <button type="button" class="icon-btn" aria-label="Remove {ex.name}" onclick={() => setEntries(entries.filter((_, j) => j !== i))}><Icon name="close" size={20} /></button>
        </div>
      {/each}
    </div>
    <p class="section-title">Add an exercise</p>
    <ExercisePicker bind:value={builder.name} id="builder-name" />
    <ExerciseFields form={builder} showErrors={builderErrors} />
    <button type="button" class="btn tonal" disabled={!builder.name.trim()} onclick={addToRoutine}>Add to routine</button>
  {/if}
</Dialog>

<Dialog bind:open={historyOpen} title={picked} confirmText={null} dismissText="Close">
  {#if stats}
    <p class="muted small">Top weight per session</p>
    {#each [...stats.sessions].reverse() as [d, w] (d)}
      <div class="row hist"><span class="spacer">{shortDateLabel(d)}</span><b>{showWeight(w)}</b></div>
    {:else}
      <p class="muted">No finished sessions yet.</p>
    {/each}
  {/if}
</Dialog>

<Dialog bind:open={entryOpen} title={editingIndex !== null ? entries[editingIndex]?.name ?? "" : ""} confirmEnabled={entryForm.isValid} onconfirm={saveEntry}>
  <ExerciseFields form={entryForm} showErrors />
</Dialog>

<Dialog bind:open={confirmDelete} title="Delete “{name}”?" confirmText="Delete" destructive onconfirm={doDelete}>
  <p>The routine is removed. Workouts already logged from it stay.</p>
</Dialog>

<Dialog bind:open={askSave} title="Save changes first?">
  {#snippet actions()}
    <div class="spacer"></div>
    <button type="button" class="btn text" onclick={() => (askSave = false)}>Cancel</button>
    <button
      type="button"
      class="btn tonal"
      onclick={() => {
        askSave = false;
        log();
      }}>Log only</button>
    <button
      type="button"
      class="btn"
      disabled={!name.trim()}
      onclick={async () => {
        askSave = false;
        await save();
        await log();
      }}>Save & log</button>
  {/snippet}
  <p>You changed this routine. Save it before logging, or log just this once?</p>
</Dialog>

<style>
  .last-note {
    margin: 0 0 8px;
    color: var(--on-surface-variant);
    font-style: italic;
  }
  .tabs {
    display: flex;
    border-bottom: 1px solid var(--outline-variant);
    margin-bottom: 4px;
  }
  .tabs button {
    flex: 1;
    min-height: 40px;
    border: none;
    background: transparent;
    border-bottom: 3px solid transparent;
    color: var(--on-surface-variant);
    font-weight: 600;
  }
  .tabs button.on {
    color: var(--primary);
    border-bottom-color: var(--primary);
  }
  .last {
    margin-top: -4px;
  }
  .entries {
    border-radius: 12px;
    background: color-mix(in srgb, var(--surface-variant) 40%, transparent);
    padding: 4px;
  }
  .pad {
    padding: 8px;
  }
  .entry {
    display: flex;
    align-items: center;
  }
  .entry-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 6px 10px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
  }
  .entry-body:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .entry-name {
    font-weight: 600;
  }
  .icon-btn :global(svg) {
    transform: rotate(180deg);
  }
  .icon-btn.down :global(svg) {
    transform: none;
  }
  .icon-btn[aria-label^="Remove"] :global(svg) {
    transform: none;
  }
  .section-title {
    font-weight: 600;
    color: var(--primary);
    margin-top: 8px;
  }
  .hist {
    min-height: 32px;
  }
</style>
