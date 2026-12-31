<script lang="ts">
  import UiIcon from "../ui/UiIcon.svelte";
  import { fromWeight, showHeight, showWeight, toWeight, weightText, weightUnit, imperial, fromLength, toLength, lengthUnit } from "$lib/units";
  // Calendar's sleep and weight dialogs for one day: set, change or delete (with Undo).
  import { logWeightOn, removeWeight, restoreWeight } from "../data/body";
  import { editRecord, type DailyRecord } from "../data/records";
  import { amount } from "../data/workouts";
  import { prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  let { dateId }: { dateId: string } = $props();

  // ---- Sleep: half-hour steps from 1 to 16 h, and a 1–5 recovery rating
  const HOURS = Array.from({ length: 31 }, (_, i) => 1 + i * 0.5);
  let sleepOpen = $state(false);
  let hours = $state(7.5);
  let rating = $state(3);
  let current = $state<DailyRecord | null>(null);
  export function openSleep(r: DailyRecord) {
    current = r;
    hours = Math.min(16, Math.max(1, Math.round((r.sleepHours > 0 ? r.sleepHours : 7.5) * 2) / 2));
    rating = r.sleepRating > 0 ? r.sleepRating : 3;
    sleepOpen = true;
  }
  const setSleep = (h: number, rt: number, day: string) => editRecord(day, (x) => ({ ...x, sleepHours: h, sleepRating: rt }));
  async function deleteSleep() {
    const [h, rt, day] = [current!.sleepHours, current!.sleepRating, dateId];
    sleepOpen = false;
    await setSleep(0, 0, day);
    snackbar.undo("Sleep removed", () => setSleep(h, rt, day));
  }

  // ---- Weight: 20–250 kg, typed or nudged by ±1 / ±0.1
  let weightOpen = $state(false);
  let kgText = $state("");
  const kg = $derived(((v) => (v !== null && v >= 20 && v <= 250 ? v : null))(((t) => (t === null ? null : fromWeight(t)))(amount(kgText))));
  export function openWeight(r: DailyRecord) {
    current = r;
    const start = r.weightLogKg > 0 ? r.weightLogKg : prefs.int("bio_weight", 70);
    kgText = toWeight(Math.min(250, Math.max(20, start))).toFixed(1);
    weightOpen = true;
  }
  const nudge = (by: number) => (kgText = (toWeight(Math.min(250, Math.max(20, kg ?? 70))) + by).toFixed(1));
  async function deleteWeight() {
    const [w, day] = [current!.weightLogKg, dateId];
    weightOpen = false;
    await removeWeight(day);
    snackbar.undo("Weight removed", () => restoreWeight(w, day));
  }
</script>

<Dialog
  bind:open={sleepOpen}
  title="Log Sleep & Recovery"
  onconfirm={async () => {
    await setSleep(hours, rating, dateId);
    sleepOpen = false;
  }}>
  {#snippet extra()}{#if current && current.sleepHours > 0}<button type="button" class="btn text danger" onclick={deleteSleep}>Delete</button>{/if}{/snippet}
  <p class="big">{hours.toFixed(1)} Hours</p>
  <label class="field-label" for="sleep-hours">Hours slept</label>
  <input id="sleep-hours" type="range" min="1" max="16" step="0.5" bind:value={hours} aria-valuetext="{hours} hours" />
  <div class="scale small muted"><span>{HOURS[0]}</span><span>16</span></div>
  <p class="field-label">Recovery Rating</p>
  <div class="stars" role="radiogroup" aria-label="Recovery rating">
    {#each [1, 2, 3, 4, 5] as n}
      <button type="button" role="radio" aria-checked={rating === n} aria-label="Rate {n}" class={{ on: n <= rating }} onclick={() => (rating = n)}><UiIcon name={n <= rating ? "star" : "star-outline"} tone={n <= rating ? "gold" : "muted"} size={28} /></button>
    {/each}
  </div>
</Dialog>

<Dialog
  bind:open={weightOpen}
  title="Log Weight"
  confirmEnabled={kg !== null}
  onconfirm={async () => {
    await logWeightOn(Math.round(kg! * 10) / 10, dateId);
    weightOpen = false;
  }}>
  {#snippet extra()}{#if current && current.weightLogKg > 0}<button type="button" class="btn text danger" onclick={deleteWeight}>Delete</button>{/if}{/snippet}
  <div class="kg">
    <input class="field big-input" inputmode="decimal" aria-label="Weight in {weightUnit()}" bind:value={kgText} />
    <span class="big">{weightUnit()}</span>
  </div>
  {#if kg === null}<p class="error-text">Between {showWeight(20)} and {showWeight(250)}</p>{/if}
  <div class="nudges">
    <button type="button" class="btn tonal" onclick={() => nudge(-1)}>-1</button>
    <button type="button" class="btn tonal" onclick={() => nudge(-0.1)}>-.1</button>
    <button type="button" class="btn tonal" onclick={() => nudge(0.1)}>+.1</button>
    <button type="button" class="btn tonal" onclick={() => nudge(1)}>+1</button>
  </div>
</Dialog>

<style>
  .big {
    font-size: 1.8rem;
    font-weight: 700;
    color: var(--primary);
    text-align: center;
    margin: 4px 0;
  }
  input[type="range"] {
    width: 100%;
    accent-color: var(--primary);
  }
  .scale {
    display: flex;
    justify-content: space-between;
  }
  .stars {
    display: flex;
    gap: 6px;
  }
  .stars button {
    border: none;
    background: transparent;
    font-size: 2rem;
    line-height: 1;
    color: var(--surface-container-highest);
    cursor: pointer;
  }
  .stars button.on {
    color: #ffc107;
  }
  .kg {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  .big-input {
    width: 140px;
    font-size: 1.6rem;
    font-weight: 700;
    text-align: center;
  }
  .nudges {
    display: flex;
    justify-content: space-evenly;
    gap: 8px;
  }
</style>
