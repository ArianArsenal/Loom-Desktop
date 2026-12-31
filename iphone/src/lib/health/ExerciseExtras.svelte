<script lang="ts">
  // One logged exercise's note and warm-up sets (warm-ups don't count for records, volume or medals).
  import { untrack } from "svelte";
  import { setsOf, type Exercise, type SetLog } from "../data/workouts";
  import Dialog from "../ui/Dialog.svelte";
  import { noteOf, setNote } from "./workoutExtras";

  let { open = $bindable(false), exercise, onupdate }: { open: boolean; exercise: Exercise; onupdate: (sets: SetLog[]) => unknown } = $props();
  let note = $state("");
  let warm = $state<number[]>([]);
  const sets = $derived(setsOf(exercise));
  $effect(() => {
    if (!open) return;
    untrack(() => {
      note = noteOf(exercise.id);
      warm = sets.flatMap((s, i) => (s.warm ? [i] : []));
    });
  });
  async function save() {
    await setNote(exercise.id, note);
    const changed = sets.some((s, i) => !!s.warm !== warm.includes(i));
    if (changed) await onupdate(sets.map(({ warm: _, ...s }, i) => (warm.includes(i) ? { ...s, warm: true } : s)));
    open = false;
  }
</script>

<Dialog bind:open title={exercise.exerciseName} width={440} onconfirm={save}>
  <label class="field-label" for="ex-note-{exercise.id}">Note</label>
  <textarea id="ex-note-{exercise.id}" class="field" rows="2" bind:value={note} dir="auto" placeholder="Seat on 4, go heavier next time…"></textarea>

  {#if !exercise.isTimeBased && sets.length > 1}
    <p class="field-label">Warm-up sets</p>
    <div class="chips" role="group" aria-label="Warm-up sets">
      {#each sets as _, i (i)}
        <button type="button" class={["chip", { selected: warm.includes(i) }]} aria-pressed={warm.includes(i)} onclick={() => (warm = warm.includes(i) ? warm.filter((x) => x !== i) : [...warm, i])}>Set {i + 1}</button>
      {/each}
    </div>
    <p class="small muted">Warm-ups aren't counted for records, volume or medals.</p>
  {/if}
</Dialog>

<style>
  p.field-label {
    margin: 14px 0 6px;
    font-size: 0.85rem;
    color: var(--on-surface-variant);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
