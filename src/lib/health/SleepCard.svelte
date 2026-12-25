<script lang="ts">
  import { rightClick } from "../ui/rightClick.svelte";
  // Last night's sleep: hours (half-hour steps, 1–16 h) and how rested you feel, plus the 7-day average.
  import { clock } from "../dates.svelte";
  import { editRecord } from "../data/records";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const WORDS = ["", "Poor", "Fair", "Okay", "Good", "Great"];
  const STEPS = Array.from({ length: 31 }, (_, i) => (i + 2) / 2);
  const hoursText = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;

  const hours = $derived(health.record.sleepHours);
  const rating = $derived(health.record.sleepRating);
  const week = $derived(health.week.map((r) => r.sleepHours).filter((h) => h > 0));

  let open = $state(false);
  let pickHours = $state(7.5);
  let pickRating = $state(3);
  let strip: HTMLDivElement | undefined = $state();

  function openDialog() {
    pickHours = hours > 0 ? Math.min(16, Math.max(1, Math.round(hours * 2) / 2)) : 7.5;
    pickRating = rating > 0 ? rating : 3;
    open = true;
    // Bring the chosen value into view
    setTimeout(() => strip?.querySelector(".sel")?.scrollIntoView({ inline: "center", block: "nearest" }), 30);
  }
  const log = (h: number, r: number, dateId = clock.today) => editRecord(dateId, (rec) => ({ ...rec, sleepHours: h, sleepRating: r }));
  async function save() {
    await log(pickHours, pickRating);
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
        <p class="hours">{hoursText(hours)}</p>
        {#if rating > 0}
          <p class="stars" aria-label="Rated {rating} of 5, {WORDS[rating]}">
            {#each [1, 2, 3, 4, 5] as s}<span class={{ on: s <= rating }}>★</span>{/each}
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
      7-day average {hoursText(Math.round((week.reduce((a, b) => a + b, 0) / week.length) * 10) / 10)} ({week.length} night{week.length === 1 ? "" : "s"} logged)
    </p>
  {/if}
</Card>

<Dialog bind:open title="Last night's sleep" onconfirm={save}>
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
      <button type="button" role="radio" aria-checked={pickRating === s} aria-label="{s} of 5, {WORDS[s]}" class={{ on: s <= pickRating }} onclick={() => (pickRating = s)}>★</button>
    {/each}
  </div>
  <p class="center">{WORDS[pickRating]}</p>
</Dialog>

<style>
  .hours {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--primary);
  }
  .stars span,
  .rate button {
    color: var(--outline-variant);
  }
  .stars .on,
  .rate .on {
    color: #ffa726;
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
