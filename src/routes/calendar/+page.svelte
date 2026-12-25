<script lang="ts">
  import { rightClick } from "$lib/ui/rightClick.svelte";
  // Calendar: the month (or week) on the left with each day shaded by how much was logged, and the
  // picked day on the right. With no day open, the month's overview shows instead.
  import { page } from "$app/state";
  import BirthdaysPanel from "$lib/calendar/BirthdaysPanel.svelte";
  import DayCard from "$lib/calendar/DayCard.svelte";
  import { daysLeftLabel, occurrencesBetween, sortedBirthdays, type Birthday } from "$lib/data/birthdays";
  import { activity, dayLabel, daysOf, monthOffsetOf, overview, visibleMonth } from "$lib/data/calendar";
  import { list, versions } from "$lib/data/live.svelte";
  import type { DailyRecord } from "$lib/data/records";
  import type { Task } from "$lib/data/tasks";
  import { addDays, clock, homeDateLabel, isJalali, parseDateId, persianWeekdayLetters, weekOf, weekStartDay } from "$lib/dates.svelte";
  import { health } from "$lib/health/healthData.svelte";
  import { laptop } from "$lib/prefs.svelte";
  import Icon from "$lib/ui/Icon.svelte";

  health.track();

  const jalali = $derived(isJalali());
  let offset = $state(0);
  const month = $derived(visibleMonth(clock.today, offset, jalali));
  const weekView = $derived(laptop.bool("calendar_week_view"));
  let selected = $state<string | null>(clock.today);
  // The day shown in week view (and where week paging starts); stays put when the day card closes
  let focusDay = $state(clock.today);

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
  // Switching calendar systems jumps back to the current month
  let lastSystem = isJalali();
  $effect(() => {
    if (jalali !== lastSystem) {
      lastSystem = jalali;
      offset = 0;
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
  const stats = $derived(overview(month, records, health.exercises, tasks));
  const cakes = $derived(occurrencesBetween(birthdays, addDays(range.from, -7), addDays(range.to, 7)));
  const upcoming = $derived(sortedBirthdays(birthdays, clock.today).slice(0, 4));
  const birthdayToday = $derived(upcoming[0]?.daysLeft === 0);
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
    return homeDateLabel(id) + (n > 0 ? ", has logs" : "") + (people ? `, birthday: ${people.map((b) => b.name).join(", ")}` : "");
  };

  function prev() {
    if (weekView) pick(addDays(focusDay, -7), true);
    else offset--;
  }
  function next() {
    if (weekView) pick(addDays(focusDay, 7), true);
    else offset++;
  }
</script>

<div class={["cal", { closed: !selected }]}>
  <section class="card month" aria-label="Calendar">
    <header class="nav">
      <button class="icon-btn cake" aria-label={birthdayToday ? "Birthdays, one is today" : "Birthdays"} title="Birthdays" onclick={() => (birthdaysOpen = true)}>
        <Icon name="cake" />
        {#if birthdayToday}<span class="dot"></span>{/if}
      </button>
      <div class="title">
        <button class="icon-btn" aria-label={weekView ? "Previous week" : "Previous month"} onclick={prev}><Icon name="chevronLeft" /></button>
        <h1 dir={jalali ? "rtl" : "auto"}>{month.title}</h1>
        <button class="icon-btn" aria-label={weekView ? "Next week" : "Next month"} onclick={next}><Icon name="chevronRight" /></button>
      </div>
      <button
        class="icon-btn"
        aria-label={weekView ? "Show month" : "Show week"}
        title={weekView ? "Show month" : "Show week"}
        onclick={() => laptop.set("calendar_week_view", "bool", !weekView)}>
        <span class={["flip", { up: !weekView }]}><Icon name="expand" /></span>
      </button>
    </header>
    <div class="grid head" aria-hidden="true">
      {#each weekdayNames as w}<span>{w}</span>{/each}
    </div>
    <div class={["grid", "days", { week: weekView }]} style:--rows={Math.ceil(cells.length / 7)} aria-label={weekView ? "Week" : month.title}>
      {#each cells as id, i (id ?? `lead-${i}`)}
        {#if id === null}
          <span></span>
        {:else}
          {@const n = level.get(id) ?? 0}
          <button
            class={["day", { sel: id === selected, has: n > 0, today: id === clock.today }]}
            style:background={id === selected ? undefined : n > 0 ? shade(n) : undefined}
            data-day={id}
            aria-label={dayAria(id)}
            aria-pressed={id === selected}
            onclick={() => pick(id)}>
            <span class="num">{dayLabel(id, jalali)}</span>
            {#if cakes.has(id)}<span class="cakeMark" aria-hidden="true"><Icon name="cake" size={14} /></span>{/if}
          </button>
        {/if}
      {/each}
    </div>

    <footer>
      <div class="boxes" aria-label="Month overview">
        <div class="box"><span aria-hidden="true">🌙</span><span><b>{stats.averageSleep.toFixed(1)}h</b><span class="small muted block">Avg Sleep</span></span></div>
        <div class="box"><span aria-hidden="true">🏃</span><span><b>{stats.workoutDays} Days</b><span class="small muted block">Workouts</span></span></div>
        <div class="box"><span aria-hidden="true">🍽️</span><span><b>{stats.averageCalories} kcal</b><span class="small muted block">Avg Cals</span></span></div>
        <div class="box"><span aria-hidden="true">✅</span><span><b>{stats.tasksCompleted}/{stats.totalTasks}</b><span class="small muted block">Tasks Done</span></span></div>
      </div>
      <div class="upcoming" aria-label="Upcoming birthdays">
        {#each upcoming as u (u.birthday.id)}
          <button class="bday" onclick={() => pick(u.date, true)} {@attach rightClick(() => [
            { label: "Show the day", run: () => pick(u.date, true) },
            { label: "Edit birthdays…", run: () => (birthdaysOpen = true) },
          ], `${u.birthday.name} options`)}>
            <span aria-hidden="true">{u.daysLeft === 0 ? "🎉" : "🎂"}</span>
            <span dir="auto">{u.birthday.name}</span>
            <span class={["small", u.daysLeft <= 7 ? "soon" : "muted"]}>{daysLeftLabel(u.daysLeft)}</span>
          </button>
        {:else}
          <button class="bday muted" onclick={() => (birthdaysOpen = true)}><span aria-hidden="true">🎂</span>Add birthdays to see them here</button>
        {/each}
      </div>
    </footer>
  </section>

  {#if selected}
    <div class="side">
      <DayCard dateId={selected} birthdays={cakes.get(selected) ?? []} {tasks} onclose={() => (selected = null)} />
    </div>
  {/if}
</div>

<BirthdaysPanel bind:open={birthdaysOpen} {birthdays} />

<style>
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
  .month {
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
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
    flex: 1;
    min-height: 0;
    grid-template-rows: repeat(var(--rows), minmax(48px, 1fr));
  }
  .days.week {
    flex: none;
    grid-template-rows: minmax(64px, 120px);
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
    left: 10px;
  }
  .day:hover {
    outline: 2px solid color-mix(in srgb, var(--primary) 40%, transparent);
  }
  .day.has {
    font-weight: 700;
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
    right: 8px;
    bottom: 6px;
    display: flex;
    opacity: 0.45;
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
