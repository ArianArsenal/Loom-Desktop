<script lang="ts">
  import UiIcon from "../ui/UiIcon.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  // Last night's sleep: hours (half-hour steps, 1–16 h) and how rested you feel, plus the 7-day average.
  import { clock } from "../dates.svelte";
  import { editRecord } from "../data/records";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";
  import { laptop } from "../prefs.svelte";

  const WORDS = ["", "Poor", "Fair", "Okay", "Good", "Great"];
  const STEPS = Array.from({ length: 31 }, (_, i) => (i + 2) / 2);
  const hoursText = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;

  const hours = $derived(health.record.sleepHours);
  const rating = $derived(health.record.sleepRating);
  const week = $derived(health.week.map((r) => r.sleepHours).filter((h) => h > 0));

  // Bedtime and wake time (laptop only, by day): fill in the hours, and show how regular bedtime is
  const times = $derived(laptop.json<Record<string, [string, string]>>("sleep_times", {}));
  const tonight = $derived(times[clock.today] ?? null);
  let bed = $state("");
  let wake = $state("");
  const minutes = (t: string) => ((h, m) => h * 60 + m)(...(t.split(":").map(Number) as [number, number]));
  function fromTimes() {
    if (!bed || !wake) return;
    const span = (minutes(wake) - minutes(bed) + 1440) % 1440;
    pickHours = Math.min(16, Math.max(1, Math.round((span / 60) * 2) / 2));
  }
  // How far bedtimes wander over the last 7 nights with times (minutes, around midnight)
  const spread = $derived.by(() => {
    const beds = health.week.map((r) => times[r.dateId]?.[0]).filter(Boolean).map((t) => ((minutes(t!) + 720) % 1440) - 720);
    if (beds.length < 3) return null;
    const avg = beds.reduce((a, b) => a + b, 0) / beds.length;
    return Math.round(Math.sqrt(beds.reduce((a, b) => a + (b - avg) ** 2, 0) / beds.length));
  });

  let open = $state(false);
  let pickHours = $state(7.5);
  let pickRating = $state(3);
  let strip: HTMLDivElement | undefined = $state();

  function openDialog() {
    pickHours = hours > 0 ? Math.min(16, Math.max(1, Math.round(hours * 2) / 2)) : 7.5;
    pickRating = rating > 0 ? rating : 3;
    [bed, wake] = tonight ?? ["", ""];
    open = true;
    // Bring the chosen value into view
    setTimeout(() => strip?.querySelector(".sel")?.scrollIntoView({ inline: "center", block: "nearest" }), 30);
  }
  const log = (h: number, r: number, dateId = clock.today) => editRecord(dateId, (rec) => ({ ...rec, sleepHours: h, sleepRating: r }));
  async function save() {
    await log(pickHours, pickRating);
    const all = { ...times };
    if (bed && wake) all[clock.today] = [bed, wake];
    else delete all[clock.today];
    await laptop.setJson("sleep_times", all);
    open = false;
  }
  async function removeSleep() {
    const [h, r, day] = [hours, rating, clock.today];
    await log(0, 0);
    snackbar.undo("Removed last night's sleep", () => log(h, r, day));
  }
</script>

<Card title="Sleep">
  {#snippet action()}
    <button class="btn" onclick={openDialog}>{hours > 0 ? "Edit" : "+ Log"}</button>
  {/snippet}
  {#if hours > 0}
    <div class="row" {@attach rightClick(() => [
      { label: "Edit", run: openDialog },
      { label: "Remove", danger: true, run: removeSleep },
    ], "Sleep options")}>
      <div class="spacer">
        <p class="hours">{hoursText(hours)}{#if tonight}<span class="small muted"> · {tonight[0]} → {tonight[1]}</span>{/if}</p>
        {#if rating > 0}
          <p class="stars" aria-label="Rated {rating} of 5, {WORDS[rating]}">
            {#each [1, 2, 3, 4, 5] as s}<UiIcon name={s <= rating ? "star" : "star-outline"} tone={s <= rating ? "gold" : "muted"} size={16} />{/each}
            <span class="small muted">{WORDS[rating]}</span>
          </p>
        {/if}
      </div>
      <button class="icon-btn" aria-label="Remove sleep log" onclick={removeSleep}><Icon name="close" /></button>
    </div>
  {:else}
    <p class="muted">How did you sleep last night?</p>
  {/if}
  {#if week.length}
    <p class="small muted avg">
      {#if spread !== null}Bedtime varies by about {spread} min · {/if}7-day average {hoursText(Math.round((week.reduce((a, b) => a + b, 0) / week.length) * 10) / 10)} ({week.length} night{week.length === 1 ? "" : "s"} logged)
    </p>
  {/if}
</Card>

<Dialog bind:open title="Last night's sleep" onconfirm={save}>
  <div class="row times">
    <label class="small">Went to bed <input class="field" type="time" bind:value={bed} onchange={fromTimes} aria-label="Bedtime" /></label>
    <label class="small">Woke up <input class="field" type="time" bind:value={wake} onchange={fromTimes} aria-label="Wake time" /></label>
  </div>
  <p class="big">{hoursText(pickHours)}</p>
  <div class="strip" bind:this={strip} role="radiogroup" aria-label="Hours slept">
    {#each STEPS as h (h)}
      <button type="button" role="radio" aria-checked={h === pickHours} class={{ sel: h === pickHours }} onclick={() => (pickHours = h)}>
        {Number.isInteger(h) ? h : h.toFixed(1)}
      </button>
    {/each}
  </div>
  <p class="muted small center">How rested do you feel?</p>
  <div class="rate" role="radiogroup" aria-label="How rested">
    {#each [1, 2, 3, 4, 5] as s}
      <button type="button" role="radio" aria-checked={pickRating === s} aria-label="{s} of 5, {WORDS[s]}" class={{ on: s <= pickRating }} onclick={() => (pickRating = s)}><UiIcon name={s <= pickRating ? "star" : "star-outline"} tone={s <= pickRating ? "gold" : "muted"} size={28} /></button>
    {/each}
  </div>
  <p class="center">{WORDS[pickRating]}</p>
</Dialog>

<style>
  .times {
    gap: 12px;
    margin-bottom: 8px;
  }
  .times .field {
    width: auto;
  }
  .hours {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--primary);
  }
  .stars {
    display: inline-flex;
    gap: 1px;
  }
  .avg {
    margin-top: 8px;
  }
  .big {
    font-size: 2rem;
    font-weight: 700;
    color: var(--primary);
    text-align: center;
  }
  .strip {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding: 6px 0 10px;
  }
  .strip button {
    flex: none;
    min-width: 48px;
    min-height: 48px;
    border: none;
    border-radius: 12px;
    background: transparent;
    color: var(--on-surface-variant);
    font-size: 1rem;
  }
  .strip button.sel {
    background: var(--primary-container);
    color: var(--primary);
    font-weight: 700;
    font-size: 1.2rem;
  }
  .center {
    text-align: center;
  }
  .rate {
    display: flex;
    justify-content: center;
  }
  .rate button {
    border: none;
    background: transparent;
    font-size: 1.8rem;
    width: 44px;
    height: 44px;
  }
</style>
