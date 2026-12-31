<script lang="ts">
  import { fromWeight, toWeight, weightUnit } from "$lib/units";
  // One logged exercise: tick it (all sets), or open it to edit and tick each set.
  import {
    amount, fmtWeight, MAX_SETS, oneRepMax, setsOf, setSummary, statsBeforeToday, topWeight, whole,
    type Celebration, type Exercise, type SetLog,
  } from "../data/workouts";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { health } from "./healthData.svelte";
  import { rest } from "./rest.svelte";
  import ExerciseExtras from "./ExerciseExtras.svelte";
  import { noteOf } from "./workoutExtras";

  let {
    exercise,
    otherSetsLeft,
    onupdate,
    ontoggle,
    onedit,
    ondelete,
  }: {
    exercise: Exercise;
    otherSetsLeft: number;
    onupdate: (sets: SetLog[]) => Promise<Celebration | null>;
    ontoggle: () => void;
    onedit: () => void;
    ondelete: () => void;
  } = $props();

  let expanded = $state(false);
  let extrasOpen = $state(false);
  const note = $derived(noteOf(exercise.id));

  const sets = $derived(setsOf(exercise));
  const prior = $derived(statsBeforeToday(health.exercises, exercise.exerciseName));
  const isPr = $derived(
    !!prior.last && !exercise.isTimeBased && (topWeight(exercise) > prior.prWeight || oneRepMax(exercise) > prior.prOneRepMax + 0.01),
  );

  function change(i: number, patch: Partial<SetLog>) {
    onupdate(sets.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }
  function tick(i: number) {
    const updated = sets.map((s, j) => (j === i ? { ...s, done: !s.done } : s));
    onupdate(updated);
    // Rest after a finished set; the last set of the workout ends any rest
    if (!sets[i].done) {
      if (updated.some((s) => !s.done) || otherSetsLeft > 0) rest.start();
      else rest.stop();
    }
  }
</script>

<div class={["exercise", { done: exercise.isCompleted }]}>
  <div class="head" data-menu-row>
    <button
      class="icon-btn check"
      role="checkbox"
      aria-checked={exercise.isCompleted}
      aria-label={exercise.isCompleted ? `Mark ${exercise.exerciseName} not done` : `Mark all sets of ${exercise.exerciseName} done`}
      onclick={ontoggle}><Icon name={exercise.isCompleted ? "checkCircle" : "circle"} /></button>
    <button class="body" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      <span class="name-row">
        <span class="name" dir="auto">{exercise.exerciseName}</span>
        {#if isPr}<span class="pr">New PR</span>{/if}
      </span>
      <span class="muted small">{sets.filter((s) => s.done).length}/{sets.length} sets · {setSummary(sets, exercise.isTimeBased)}</span>
      {#if note}<span class="small note" dir="auto">{note}</span>{/if}
    </button>
    <span class={["chev", { up: expanded }]} aria-hidden="true"><Icon name="expand" size={20} /></span>
    <Menu label="Options for {exercise.exerciseName}">
      {#snippet items(close)}
        <button
          onclick={() => {
            close();
            onedit();
          }}><Icon name="edit" size={18} />Edit</button>
        <button
          onclick={() => {
            close();
            extrasOpen = true;
          }}><Icon name="label" size={18} />{exercise.isTimeBased ? "Note…" : "Note & warm-ups…"}</button>
        <button
          class="danger"
          onclick={() => {
            close();
            ondelete();
          }}><Icon name="delete" size={18} />Delete</button>
      {/snippet}
    </Menu>
  </div>
  {#if expanded}
    <div class="sets">
      {#each sets as s, i (i)}
        <div class={["set", { done: s.done, warm: s.warm }]}>
          <span class="label">{#if s.warm}Warm-up{:else}Set {i + 1}{/if}</span>
          {#if exercise.isTimeBased}
            <input
              class="cell"
              inputmode="numeric"
              aria-label="Seconds, set {i + 1}"
              value={String(s.seconds)}
              onchange={(e) => {
                const v = whole(e.currentTarget.value, 1, 36_000);
                if (v !== null) change(i, { seconds: v });
                else e.currentTarget.value = String(s.seconds);
              }} /><span class="unit">s</span>
          {:else}
            <input
              class="cell"
              inputmode="numeric"
              aria-label="Reps, set {i + 1}"
              value={String(s.reps)}
              onchange={(e) => {
                const v = whole(e.currentTarget.value, 0, 1000);
                if (v !== null) change(i, { reps: v });
                else e.currentTarget.value = String(s.reps);
              }} /><span class="unit">reps</span>
            <input
              class="cell"
              inputmode="decimal"
              aria-label="Weight, set {i + 1}"
              value={fmtWeight(Math.round(toWeight(s.weight) * 10) / 10)}
              onchange={(e) => {
                const v = amount(e.currentTarget.value);
                if (v !== null) change(i, { weight: Math.round(fromWeight(v) * 100) / 100 });
                else e.currentTarget.value = fmtWeight(Math.round(toWeight(s.weight) * 10) / 10);
              }} /><span class="unit">{weightUnit()}</span>
          {/if}
          <span class="spacer"></span>
          <button class="icon-btn" role="checkbox" aria-checked={s.done} aria-label="Set {i + 1} done" onclick={() => tick(i)}>
            <Icon name={s.done ? "checkCircle" : "circle"} />
          </button>
        </div>
      {/each}
      <div class="row more">
        <button class="btn text" disabled={sets.length >= MAX_SETS} onclick={() => onupdate([...sets, sets.at(-1) ? { ...sets.at(-1)!, done: false, warm: undefined } : { reps: 10, weight: 0, seconds: 0, done: false }])}>
          <Icon name="add" size={18} />Add set</button>
        {#if sets.length > 1}<button class="btn text" onclick={() => onupdate(sets.slice(0, -1))}>Remove last</button>{/if}
      </div>
    </div>
  {/if}
</div>

<ExerciseExtras bind:open={extrasOpen} {exercise} {onupdate} />

<style>
  .note {
    max-width: 100%;
    color: var(--on-surface-variant);
    font-style: italic;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .set.warm .label {
    font-style: italic;
    color: var(--on-surface-variant);
  }
  .set.warm .cell {
    opacity: 0.7;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .check {
    color: var(--on-surface-variant);
  }
  .done .check {
    color: var(--primary);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 4px 6px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
  }
  .body:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .name-row {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
  }
  .name {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .done .name {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .pr {
    flex: none;
    padding: 1px 6px;
    border-radius: 6px;
    font-size: 0.72rem;
    font-weight: 700;
    background: var(--tertiary-container);
    color: var(--on-surface);
  }
  .chev {
    color: var(--on-surface-variant);
    transition: transform 0.15s;
  }
  .chev.up {
    transform: rotate(180deg);
  }
  .sets {
    margin: 0 0 6px 40px;
  }
  .set {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
  }
  .label {
    width: 48px;
    font-size: 0.9rem;
  }
  .cell {
    width: 64px;
    min-height: 32px;
    padding: 4px 8px;
    border: 1px solid var(--outline-variant);
    border-radius: 8px;
    background: transparent;
    text-align: center;
  }
  .cell:focus {
    outline: none;
    border-color: var(--primary);
  }
  .unit {
    font-size: 0.8rem;
    color: var(--on-surface-variant);
    margin-right: 6px;
  }
  .set .icon-btn {
    color: var(--primary);
  }
  .set.done .label {
    color: var(--on-surface-variant);
  }
  .more {
    gap: 0;
  }
</style>
