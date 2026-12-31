<script lang="ts">
  import { showWeight, weightUnit } from "$lib/units";
  // Sets, reps (or seconds) and weight of one exercise; per-set weights when they differ.
  import { MAX_SETS } from "../data/workouts";
  import type { ExerciseForm } from "./exerciseForm.svelte";

  let { form, showErrors = false }: { form: ExerciseForm; showErrors?: boolean } = $props();
</script>

<div class="fields">
  <label class="row toggle">
    <input type="checkbox" bind:checked={form.timed} />
    <span>Timed (e.g. plank)</span>
  </label>
  <div class="grid">
    <div>
      <label class="field-label" for="ex-sets">Sets</label>
      <input id="ex-sets" class="field" inputmode="numeric" bind:value={form.sets} aria-invalid={showErrors && form.setCount === null} />
      {#if showErrors && form.setCount === null}<p class="error-text">1–{MAX_SETS}</p>{/if}
    </div>
    {#if form.timed}
      <div>
        <label class="field-label" for="ex-seconds">Seconds</label>
        <input id="ex-seconds" class="field" inputmode="numeric" bind:value={form.seconds} />
        {#if showErrors && form.secondsValue === null}<p class="error-text">A number of seconds</p>{/if}
      </div>
    {:else}
      <div>
        <label class="field-label" for="ex-reps">Reps</label>
        <input id="ex-reps" class="field" inputmode="numeric" bind:value={form.reps} />
        {#if showErrors && form.repsValue === null}<p class="error-text">1–1000</p>{/if}
      </div>
    {/if}
  </div>
  {#if !form.timed}
    <label class="row toggle">
      <input type="checkbox" bind:checked={form.varyWeight} />
      <span>Different weight per set</span>
    </label>
    {#if form.varyWeight}
      <div class="grid per-set">
        {#each Array.from({ length: form.setCount ?? 0 }) as _, i}
          <div>
            <label class="field-label" for="ex-w{i}">Set {i + 1} ({weightUnit()})</label>
            <input id="ex-w{i}" class="field" inputmode="decimal" bind:value={form.perSet[i]} aria-invalid={form.perSetValues[i] === null} />
          </div>
        {/each}
      </div>
    {:else}
      <div>
        <label class="field-label" for="ex-weight">Weight (optional, {weightUnit()})</label>
        <input id="ex-weight" class="field" inputmode="decimal" bind:value={form.weight} />
        {#if form.weightValue === null}<p class="error-text">Use a number like 62.5 (up to {showWeight(1000)})</p>{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .per-set {
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  }
  .toggle {
    cursor: pointer;
    min-height: 32px;
  }
  input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
</style>
