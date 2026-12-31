<script lang="ts">
  import UiIcon from "$lib/ui/UiIcon.svelte";
  import { rightClick } from "$lib/ui/rightClick.svelte";
  // Calendar: the month (or week) on the left with each day shaded by how much was logged, and the
  // picked day on the right. With no day open, the month's overview shows instead.
  import { page } from "$app/state";
  import BirthdaysPanel from "$lib/calendar/BirthdaysPanel.svelte";
  import { phone } from "$lib/web/phone.svelte";
  import DayCard from "$lib/calendar/DayCard.svelte";
  import { daysLeftLabel, isMine, occurrencesBetween, ownBirthdayOn, sortedBirthdays, type Birthday } from "$lib/data/birthdays";
  import { activity, dayLabel, daysOf, monthOffsetOf, overview, visibleMonth } from "$lib/data/calendar";
  import { list, versions } from "$lib/data/live.svelte";
  import type { DailyRecord } from "$lib/data/records";
  import type { Task } from "$lib/data/tasks";
  import { addDays, calendarPeek, clock, homeDateLabel, isJalali, parseDateId, persianWeekdayLetters, weekOf, weekStartDay } from "$lib/dates.svelte";
  import { health } from "$lib/health/healthData.svelte";
  import { laptop } from "$lib/prefs.svelte";
  import Icon from "$lib/ui/Icon.svelte";

  health.track();

  // The quick switch only counts while this page is open
  $effect(() => {
    calendarPeek.onCalendar = true;
    return () => (calendarPeek.onCalendar = false);
  });
  const jalali = $derived(isJalali());
  let offset = $state(0);
  const month = $derived(visibleMonth(clock.today, offset, jalali));
  const weekView = $derived(laptop.bool("calendar_week_view"));
  let selected = $state<string | null>(clock.today);
  // The day shown in week view (and where week paging starts); stays put when the day card closes
  let focusDay = $state(clock.today);

  // Phone: a tapped day's card comes into view below the month
  let side = $state<HTMLElement | undefined>();
  function tapDay(id: string) {
    pick(id);
    if (phone.on) requestAnimationFrame(() => side?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function pick(id: string, moveMonth = false) {
    selected = id;
    focusDay = id;
    if (moveMonth) offset = monthOffsetOf(clock.today, id, jalali);
  }
  // A day opened from elsewhere (Home's week strip): /calendar?date=yyyy-MM-dd
  $effect(() => {
    const d = page.url.searchParams.get("date");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) pick(d, true);
  });
  // Switching calendar systems keeps the chosen day in view (its month in the other calendar)
  let lastSystem = isJalali();
  $effect(() => {
    if (jalali !== lastSystem) {
      lastSystem = jalali;
      offset = monthOffsetOf(clock.today, selected ?? focusDay, jalali);
    }
  });

  // ---- Data for the visible range (a week can spill into the next month)
  const range = $derived.by(() => {
    const week = weekOf(focusDay);
    return weekView ? { from: week[0], to: week[6] } : { from: month.from, to: month.to };
  });
  let records = $state<DailyRecord[]>([]);
  let tasks = $state<Task[]>([]);
  let journalDays = $state<string[]>([]);
  let birthdays = $state<Birthday[]>([]);
  $effect(() => {
    const [from, to] = [[month.from, range.from].sort()[0], [month.to, range.to].sort()[1]];
    versions.of("daily_records");
    list<DailyRecord>("daily_records", { range: ["dateId", from, to] }).then((r) => (records = r));
  });
  $effect(() => {
    versions.of("tasks");
    list<Task>("tasks").then((t) => (tasks = t));
  });
  $effect(() => {
    const { from, to } = range;
    versions.of("diary_notes");
    list<{ dateId: string }>("diary_notes", { range: ["dateId", from, to] }).then((n) => (journalDays = n.map((x) => x.dateId)));
  });
  $effect(() => {
    versions.of("birthdays");
    list<Birthday>("birthdays").then((b) => (birthdays = b));
  });

  const level = $derived(activity({ ...month, ...range }, records, health.exercises, tasks, journalDays));
  const stats = $derived(overview(month, records, health.exercises, tasks, clock.today));
  const cakes = $derived(occurrencesBetween(birthdays, addDays(range.from, -7), addDays(range.to, 7)));
  const upcoming = $derived(sortedBirthdays(birthdays, clock.today).slice(0, 4));
  const birthdayToday = $derived(upcoming[0]?.daysLeft === 0);
  // Your own birthday in the visible range (a special day)
  const myDays = $derived.by(() => {
    const out = new Map<string, { turns: number | null }>();
    for (let d = addDays(range.from, -7); d <= addDays(range.to, 7); d = addDays(d, 1)) {
      const m = ownBirthdayOn(birthdays, d);
      if (m) out.set(d, m);
    }
    return out;
  });
  let birthdaysOpen = $state(false);

  // ---- Grid
  const start = $derived(weekStartDay());
  const weekdayNames = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const dow = (start + i) % 7;
      return jalali ? persianWeekdayLetters[dow] : new Date(2024, 0, 7 + dow).toLocaleDateString(undefined, { weekday: "short" });
    }),
  );
  const lead = $derived((parseDateId(month.from).getDay() - start + 7) % 7);
  const cells = $derived(weekView ? weekOf(focusDay) : [...Array<string | null>(lead).fill(null), ...daysOf(month)]);
  const shade = (n: number) => `color-mix(in srgb, var(--secondary) ${Math.round(Math.min(0.85, 0.15 + 0.17 * n) * 100)}%, transparent)`;
  const dayAria = (id: string) => {
    const n = level.get(id) ?? 0;
    const people = cakes.get(id);
    return homeDateLabel(id) + (myDays.has(id) ? ", your birthday" : "") + (n > 0 ? ", has logs" : "") + (people ? `, birthday: ${people.map((b) => b.name).join(", ")}` : "");
  };

  /** Hover text for a day: what was logged (the shade's reasons) */
  function dayTip(id: string): string {
    const r = records.find((x) => x.dateId === id);
    const parts: string[] = [];
    const workouts = health.exercises.filter((e) => e.dateId === id && e.isCompleted).length;
    if (workouts) parts.push(`${workouts} ${workouts === 1 ? "exercise" : "exercises"}`);
    if (r?.calories) parts.push(`${r.calories.toLocaleString()} kcal`);
    if (r?.waterIntakeMl) parts.push(`${(r.waterIntakeMl / 1000).toFixed(1)} L water`);
    if (r?.sleepHours) parts.push(`${r.sleepHours.toFixed(1)} h sleep`);
    if (journalDays.includes(id)) parts.push("journal");
    return parts.length ? `${homeDateLabel(id)}: ${parts.join(" · ")}` : homeDateLabel(id);
  }
  // ← / → change the month (the week in week view), unless typing or a dialog is open
  function onKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]")) return;
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (e.key === "ArrowLeft") (e.preventDefault(), prev());
    else if (e.key === "ArrowRight") (e.preventDefault(), next());
  }
  /** What a day holds, shown in week view: tasks due, workouts, calories */
  function weekItems(id: string) {
    const due = tasks.filter((t) => t.targetDate === id);
    const workouts = health.exercises.filter((e) => e.dateId === id).length;
    const kcal = records.find((r) => r.dateId === id)?.calories ?? 0;
    return { due, workouts, kcal };
  }
  function goToday() {
    offset = 0;
    pick(clock.today);
  }
  function prev() {
    if (weekView) pick(addDays(focusDay, -7), true);
    else offset--;
  }
  function next() {
    if (weekView) pick(addDays(focusDay, 7), true);
    else offset++;
  }
</script>

<svelte:window onkeydown={onKey} />
<div class={["cal", { closed: !selected, phone: phone.on }]}>
  <section class="card month" aria-label="Calendar">
    <header class="nav">
      <button class="icon-btn cake" aria-label={birthdayToday ? "Birthdays, one is today" : "Birthdays"} title="Birthdays" onclick={() => (birthdaysOpen = true)}>
        <Icon name="cake" />
        {#if birthdayToday}<span class="dot"></span>{/if}
      </button>
      <div class="title">
        {#if !weekView}<button class="icon-btn" aria-label="Previous year" title="Previous year" onclick={() => (offset -= 12)}>«</button>{/if}
        <button class="icon-btn" aria-label={weekView ? "Previous week" : "Previous month"} onclick={prev}><Icon name="chevronLeft" /></button>
        <h1 dir={jalali ? "rtl" : "auto"}>{month.title}</h1>
        <button class="icon-btn" aria-label={weekView ? "Next week" : "Next month"} onclick={next}><Icon name="chevronRight" /></button>
        {#if !weekView}<button class="icon-btn" aria-label="Next year" title="Next year" onclick={() => (offset += 12)}>»</button>{/if}
        {#if offset !== 0 || selected !== clock.today}<button class="btn text today-btn" onclick={goToday}>Today</button>{/if}
      </div>
      <button
        class={["btn", "text", "peek", { on: calendarPeek.flipped }]}
        aria-pressed={calendarPeek.flipped}
        aria-label={jalali ? "Show the Gregorian calendar" : "Show the Jalali calendar"}
        title={calendarPeek.flipped ? "Back to your Settings calendar" : "Quick look in the other calendar (Settings stays the same)"}
        onclick={() => (calendarPeek.flipped = !calendarPeek.flipped)}>{jalali ? "Gregorian" : "شمسی"}</button>
      <button
        class="icon-btn"
        aria-label={weekView ? "Show month" : "Show week"}
        title={weekView ? "Show month" : "Show week"}
        onclick={() => laptop.set("calendar_week_view", "bool", !weekView)}>
        <span class={["flip", { up: !weekView }]}><Icon name="expand" /></span>
      </button>
    </header>
    <!-- In Jalali mode the week reads right to left, like a Persian calendar -->
    <div class="grid head" aria-hidden="true" dir={jalali ? "rtl" : undefined}>
      {#each weekdayNames as w}<span>{w}</span>{/each}
    </div>
    <div class={["grid", "days", { week: weekView }]} dir={jalali ? "rtl" : undefined} style:--rows={Math.ceil(cells.length / 7)} aria-label={weekView ? "Week" : month.title}>
      {#each cells as id, i (id ?? `lead-${i}`)}
        {#if id === null}
          <span></span>
        {:else}
          {@const n = level.get(id) ?? 0}
          <button
            class={["day", { sel: id === selected, has: n > 0, today: id === clock.today, mine: myDays.has(id) }]}
            style:background={id === selected ? undefined : n > 0 ? shade(n) : undefined}
            data-day={id}
            aria-label={dayAria(id)}
            title={dayTip(id)}
            aria-pressed={id === selected}
            onclick={() => tapDay(id)}>
            <span class="num">{dayLabel(id, jalali)}</span>
            {#if weekView}
              {@const w = weekItems(id)}
              <span class="week-items">
                {#each w.due.slice(0, 4) as t (t.id)}<span class={["wi", { done: t.isCompleted }]} dir="auto">{#if t.isCompleted}<UiIcon name="check" size={12} />{:else}•{/if} {t.title}</span>{/each}
                {#if w.due.length > 4}<span class="wi muted">+{w.due.length - 4} more</span>{/if}
                {#if w.workouts}<span class="wi"><UiIcon name="dumbbell" size={12} /> {w.workouts}</span>{/if}
                {#if w.kcal}<span class="wi"><UiIcon name="silverware-fork-knife" size={12} /> {w.kcal.toLocaleString("en")} kcal</span>{/if}
              </span>
            {/if}
            {#if myDays.has(id)}<span class="cakeMark mineMark" aria-hidden="true"><UiIcon name="party-popper" size={16} /></span>
            {:else if cakes.has(id)}<span class="cakeMark" aria-hidden="true"><Icon name="cake" size={14} /></span>{/if}
          </button>
        {/if}
      {/each}
    </div>

    <!-- What the shades mean -->
    <div class="legend small muted" aria-label="Legend">
      <span>Less logged</span>
      {#each [1, 2, 3, 4] as n}<i style:background={shade(n)}></i>{/each}
      <span>More</span>
      <span class="sep"></span>
      <i class="leg-today"></i><span>Today</span>
      <i class="leg-sel"></i><span>Picked</span>
    </div>
    <footer>
      <div class="boxes" aria-label="Month overview">
        <div class="box"><UiIcon name="sleep" size={22} /><span><b>{stats.averageSleep > 0 ? `${stats.averageSleep.toFixed(1)}h` : "—"}</b><span class="small muted block">Avg Sleep</span></span></div>
        <div class="box"><UiIcon name="run" size={22} /><span><b>{stats.workoutDays} Days</b><span class="small muted block">Workouts</span></span></div>
        <div class="box"><UiIcon name="silverware-fork-knife" size={22} /><span><b>{stats.averageCalories > 0 ? `${stats.averageCalories} kcal` : "—"}</b><span class="small muted block">Avg Cals</span></span></div>
        <div class="box"><UiIcon name="check-circle-outline" size={22} /><span><b>{stats.tasksCompleted}/{stats.totalTasks}</b><span class="small muted block">Tasks Done</span></span></div>
      </div>
      <div class="upcoming" aria-label="Upcoming birthdays">
        {#each upcoming as u (u.birthday.id)}
          <button class="bday" onclick={() => pick(u.date, true)} {@attach rightClick(() => [
            { label: "Show the day", run: () => pick(u.date, true) },
            { label: "Edit birthdays…", run: () => (birthdaysOpen = true) },
          ], `${u.birthday.name} options`)}>
            <UiIcon name={u.daysLeft === 0 ? "party-popper" : "cake-variant-outline"} />
            <span dir="auto">{u.birthday.name}</span>
            <span class={["small", u.daysLeft <= 7 ? "soon" : "muted"]}>{daysLeftLabel(u.daysLeft)}</span>
          </button>
        {:else}
          <button class="bday muted" onclick={() => (birthdaysOpen = true)}><UiIcon name="cake-variant-outline" />Add birthdays to see them here</button>
        {/each}
      </div>
    </footer>
  </section>

  {#if selected}
    <div class="side" bind:this={side}>
      <DayCard dateId={selected} birthdays={(cakes.get(selected) ?? []).filter((b) => !isMine(b, birthdays))} mine={myDays.get(selected) ?? null} {tasks} onclose={() => (selected = null)} />
    </div>
  {/if}
</div>

<BirthdaysPanel bind:open={birthdaysOpen} {birthdays} />

<style>
  .peek {
    min-height: 32px;
    padding: 0 10px;
    border-radius: 999px;
  }
  .peek.on {
    background: var(--secondary-container);
    color: var(--on-secondary-container);
  }
  /* The calendar and the day card fill the window and share its height */
  .cal {
    box-sizing: border-box;
    height: 100%;
    min-height: 640px;
    padding: 24px 32px;
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(340px, 1fr);
    gap: 16px;
  }
  .cal.closed {
    grid-template-columns: minmax(0, 1fr);
  }
  .side {
    min-height: 0;
    display: flex;
  }
  .side > :global(section) {
    flex: 1;
    overflow-y: auto;
  }
  @media (max-width: 900px) {
    .cal {
      height: auto;
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .card {
    background: var(--surface-container);
    border-radius: 24px;
    padding: 16px 20px 20px;
  }
  /* A short window: the month scrolls instead of its rows running under the overview */
  .month {
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }
  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  /* Phone: one tidy row (birthdays, ‹ month ›, Today, the calendar switch, month/week); the year jumps are
     left out to make room */
  .cal.phone .nav {
    gap: 2px;
  }
  .cal.phone .title {
    flex: 1;
    min-width: 0;
    justify-content: center;
    gap: 0;
  }
  .cal.phone .title :global(button[aria-label="Previous year"]),
  .cal.phone .title :global(button[aria-label="Next year"]) {
    display: none;
  }
  .cal.phone h1 {
    font-size: 1.1rem;
    min-width: 0;
    white-space: nowrap;
  }
  .cal.phone :global(.peek) {
    padding: 0 8px;
    font-size: 0.85rem;
  }
  .cal.phone .side {
    scroll-margin-top: calc(8px + env(safe-area-inset-top));
  }
  .title {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  h1 {
    font-size: 1.3rem;
    margin: 0 4px;
    min-width: 9ch;
    text-align: center;
  }
  .cake {
    position: relative;
    color: var(--primary);
  }
  .dot {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--error);
  }
  .flip {
    display: inline-flex;
    color: var(--primary);
    transition: transform 150ms;
  }
  .flip.up {
    transform: rotate(180deg);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
  }
  .head {
    margin: 12px 0 6px;
    text-align: center;
    font-weight: 700;
    font-size: 0.875rem;
    color: var(--on-surface-variant);
  }
  /* The month's rows share the height left over */
  .days {
    flex: 1 0 auto;
    grid-template-rows: repeat(var(--rows), minmax(48px, 1fr));
  }
  .days.week {
    flex: none;
    grid-template-rows: minmax(150px, auto);
  }
  .week-items {
    position: absolute;
    inset: 34px 6px 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow: hidden;
    text-align: start;
    font-size: 0.72rem;
    font-weight: 400;
  }
  .wi {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wi.done {
    text-decoration: line-through;
    opacity: 0.7;
  }
  .day {
    position: relative;
    min-height: 48px;
    border: none;
    border-radius: 14px;
    background: color-mix(in srgb, var(--on-surface) 3%, transparent);
    color: var(--on-surface);
    font-size: 1rem;
  }
  .num {
    position: absolute;
    top: 8px;
    inset-inline-start: 10px;
  }
  .day:hover {
    outline: 2px solid color-mix(in srgb, var(--primary) 40%, transparent);
  }
  .day.has {
    font-weight: 700;
  }
  .day.mine:not(.sel) {
    background: linear-gradient(135deg, color-mix(in srgb, var(--tone-birthday) 30%, transparent), color-mix(in srgb, var(--tone-gold) 30%, transparent)) !important;
  }
  .mineMark {
    color: var(--tone-birthday);
  }
  .day.today:not(.sel) {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 55%, transparent);
  }
  .day.sel {
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 700;
  }
  .cakeMark {
    position: absolute;
    inset-inline-end: 8px;
    bottom: 6px;
    display: flex;
    opacity: 0.45;
  }
  .today-btn {
    min-height: 32px;
    padding: 0 10px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
  }
  .legend i {
    width: 14px;
    height: 14px;
    border-radius: 4px;
  }
  .legend .sep {
    width: 10px;
  }
  .legend .leg-today {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 55%, transparent);
  }
  .legend .leg-sel {
    background: var(--primary);
  }
  footer {
    margin-top: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .boxes {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
  .box {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .box > span:first-child {
    font-size: 1.3rem;
  }
  .block {
    display: block;
  }
  .upcoming {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .bday {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 0 14px;
    border: none;
    border-radius: 18px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
    color: var(--on-surface);
  }
  .bday:hover {
    background: color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .soon {
    color: var(--primary);
    font-weight: 700;
  }
  @media (max-width: 1100px) {
    .boxes {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
