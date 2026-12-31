<script lang="ts">
  // Pick a day (and optionally a time) in either calendar: a month grid like the Calendar page's, so
  // Jalali dates can be picked too (the system date fields only know Gregorian).
  import { dayLabel, daysOf, monthOffsetOf, visibleMonth } from "../data/calendar";
  import { clock, parseDateId, persianWeekdayLetters, weekStartDay, yearDateLabel } from "../dates.svelte";
  import { untrack } from "svelte";
  import Dialog from "./Dialog.svelte";

  let {
    open = $bindable(false),
    title = "Pick a date",
    jalali,
    /** The day shown picked first ("YYYY-MM-DD"), "" for none */
    value = "",
    /** "HH:MM" to also pick a time */
    time = null,
    /** Show a Jalali / Gregorian switch (starting on `jalali`) */
    switchable = false,
    /** Days before this ("YYYY-MM-DD") can't be picked */
    min = "",
    onpick,
    onclose,
  }: {
    open?: boolean;
    title?: string;
    jalali: boolean;
    value?: string;
    time?: string | null;
    switchable?: boolean;
    min?: string;
    onpick: (day: string, time: string | null) => void;
    onclose?: () => void;
  } = $props();

  let sys = $state(false);
  const j = $derived(switchable ? sys : jalali);

  let day = $state("");
  let at = $state("09:00");
  let offset = $state(0);
  // Each time it opens: start on the given day (only then: picking a day mustn't reset it)
  $effect(() => {
    if (!open) return;
    untrack(() => {
      day = value || clock.today;
      at = time ?? "09:00";
      sys = jalali;
      offset = monthOffsetOf(clock.today, day, jalali);
    });
  });
  function switchSystem() {
    sys = !sys;
    // The same day stays in view in the other calendar
    offset = monthOffsetOf(clock.today, day || clock.today, sys);
  }
  const month = $derived(visibleMonth(clock.today, offset, j));
  const start = $derived(weekStartDay());
  const lead = $derived((parseDateId(month.from).getDay() - start + 7) % 7);
  const names = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const d = (start + i) % 7;
      return j ? persianWeekdayLetters[d] : new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: "narrow" });
    }),
  );
  const cells = $derived([...Array<string | null>(lead).fill(null), ...daysOf(month)]);
</script>

<Dialog bind:open {title} {onclose} confirmText="Done" confirmEnabled={!!day} onconfirm={() => { open = false; onpick(day, time === null ? null : at); }} width={380}>
  <div class="picker">
    <div class="head">
      <button type="button" class="icon-btn mini" aria-label="Previous year" title="Previous year" onclick={() => (offset -= 12)}>«</button>
      <button type="button" class="icon-btn mini" aria-label="Previous month" onclick={() => offset--}>‹</button>
      <b class="spacer" dir={j ? "rtl" : "auto"}>{month.title}</b>
      <button type="button" class="btn text tiny-today" onclick={() => ((offset = 0), (day = clock.today))}>Today</button>
      <button type="button" class="icon-btn mini" aria-label="Next month" onclick={() => offset++}>›</button>
      <button type="button" class="icon-btn mini" aria-label="Next year" title="Next year" onclick={() => (offset += 12)}>»</button>
    </div>
    <div class="grid names" aria-hidden="true" dir={j ? "rtl" : undefined}>{#each names as n}<span>{n}</span>{/each}</div>
    <div class="grid" role="grid" aria-label={month.title} dir={j ? "rtl" : undefined}>
      {#each cells as id, i (id ?? `x${i}`)}
        {#if id}
          <button type="button" class={["day", { on: id === day, today: id === clock.today }]} data-day={id} disabled={!!min && id < min} aria-label={yearDateLabel(id, j)} aria-pressed={id === day} onclick={() => (day = id)}>{dayLabel(id, j)}</button>
        {:else}<span></span>{/if}
      {/each}
    </div>
    <p class="small muted picked">{day ? yearDateLabel(day, j, true) : ""}</p>
    {#if switchable}
      <div class="system" role="radiogroup" aria-label="Calendar">
        <button type="button" role="radio" class={["chip", { selected: j }]} aria-checked={j} onclick={() => !j && switchSystem()}>Jalali</button>
        <button type="button" role="radio" class={["chip", { selected: !j }]} aria-checked={!j} onclick={() => j && switchSystem()}>Gregorian</button>
      </div>
    {/if}
    {#if time !== null}
      <label class="time">Time <input class="field" type="time" aria-label="Time" bind:value={at} /></label>
    {/if}
  </div>
</Dialog>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
    text-align: center;
  }
  .tiny-today {
    min-height: 28px;
    padding: 0 8px;
    font-size: 0.8rem;
  }
  .icon-btn.mini {
    width: 30px;
    height: 30px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 3px;
  }
  .names {
    margin: 8px 0 4px;
    text-align: center;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--on-surface-variant);
  }
  .day {
    height: 36px;
    border: none;
    border-radius: 10px;
    background: transparent;
    font-size: 0.85rem;
  }
  .day:hover {
    background: color-mix(in srgb, var(--primary) 14%, transparent);
  }
  .day.today {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 55%, transparent);
  }
  .day.on {
    background: var(--primary);
    color: var(--on-primary);
  }
  .day:disabled {
    opacity: 0.35;
    cursor: default;
    background: transparent;
  }
  .system {
    display: flex;
    justify-content: center;
    gap: 8px;
    margin-top: 6px;
  }
  .picked {
    text-align: center;
    margin-top: 8px;
  }
  .time {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 0.9rem;
  }
</style>
