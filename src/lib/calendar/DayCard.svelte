<script lang="ts">
  import { fromWeight, showHeight, showWeight, toWeight, weightText, weightUnit, imperial, fromLength, toLength, lengthUnit } from "$lib/units";
  // One day in Calendar (the phone's day card): fuel and water, meals, supplements, workouts,
  // skincare, sleep / weight / measurements, tasks and the journal entry. Past days can be edited.
  import { targetsFor, trainedOn } from "../data/body";
  import { goto } from "$app/navigation";
  import { turns, type Birthday } from "../data/birthdays";
  import { tasksOfDay } from "../data/calendar";
  import { fmtNum, removeMeal, restoreMeal, setTotals, type ConsumedFoodLog } from "../data/food";
  import { containers, logContainer, selectedContainer, takeLastDrink } from "../data/hydration";
  import { entryPreview, moodLabel, type DiaryNote } from "../data/journal";
  import { decodeList, list, versions } from "../data/live.svelte";
  import { emptyRecord, getRecord, type DailyRecord } from "../data/records";
  import { productNames, roster, setRoutineDone, stepId, supplementScheduled, toggleStep, toggleSupplement, type SkincareRoutine } from "../data/routines";
  import { products as productsOf } from "../data/skincare";
  import { timeRank } from "../data/supplements";
  import { setCheck, status, type Habit, type HabitCheck } from "../data/habits";
  import Glyph from "../ui/Glyph.svelte";
  import UiIcon from "../ui/UiIcon.svelte";
  import { mealGlyph, moodIcon, timeOfUseGlyph } from "../ui/emojiIcons";
  import { deleteTask, restoreTask, setStatus, toggleDone, type Task } from "../data/tasks";
  import { rightClick } from "../ui/rightClick.svelte";
  import TaskEditor from "../home/TaskEditor.svelte";
  import { FIELDS, unitOf } from "../data/trends";
  import { deleteExercise, fmtWeight, restoreExercises, setSummary, setsOf, toggleCompletion, whole, type Exercise } from "../data/workouts";
  import { addDays, clock, formatClock, homeDateLabel, isJalali } from "../dates.svelte";
  import LogMealDialog from "../home/LogMealDialog.svelte";
  import LogWorkoutDialog from "../health/LogWorkoutDialog.svelte";
  import MeasurementsDialog from "../health/MeasurementsDialog.svelte";
  import SkincareEditor from "../health/SkincareEditor.svelte";
  import SupplementDialogs from "../health/SupplementDialogs.svelte";
  import { health } from "../health/healthData.svelte";
  import { prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import DayMetricsDialogs from "./DayMetricsDialogs.svelte";

  let { dateId, birthdays = [], mine = null, tasks, onclose }: { dateId: string; birthdays?: Birthday[]; mine?: { turns: number | null } | null; tasks: Task[]; onclose: () => void } = $props();

  // ---- The day's data
  let record = $state<DailyRecord>(emptyRecord(""));
  let journal = $state<DiaryNote | null>(null);
  $effect(() => {
    const id = dateId;
    versions.of("daily_records");
    getRecord(id).then((r) => {
      if (id === dateId) record = r;
    });
  });
  $effect(() => {
    const id = dateId;
    versions.of("diary_notes");
    list<DiaryNote>("diary_notes", { eq: { dateId: id } }).then((n) => {
      if (id === dateId) journal = n.sort((a, b) => b.timestamp - a.timestamp)[0] ?? null;
    });
  });
  const ready = $derived(record.dateId === dateId);
  const jalali = $derived(isJalali());
  const meals = $derived(decodeList<ConsumedFoodLog>(record.consumedFoodsJson).sort((a, b) => b.timestamp - a.timestamp));
  const taken = $derived(new Set(decodeList(record.completedSupplementsJson)));
  const supplements = $derived.by(() => {
    const all = roster();
    const due = all.filter((s) => supplementScheduled(s, dateId)).sort((a, b) => timeRank(a.timeOfUse) - timeRank(b.timeOfUse) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    return [...due, ...all.filter((s) => taken.has(s.id) && !due.includes(s))];
  });
  const exercises = $derived(health.exercises.filter((e) => e.dateId === dateId).sort((a, b) => a.id - b.id));
  const doneRoutines = $derived(decodeList(record.completedSkincareRoutinesJson));
  const steps = $derived(new Set(decodeList(record.completedSkincareStepsJson)));
  const dayRoutines = $derived(health.routines.filter((r) => doneRoutines.includes(r.name)));
  const otherRoutines = $derived(health.routines.filter((r) => !doneRoutines.includes(r.name)));
  const measurements = $derived.by(() => {
    try {
      return JSON.parse(record.measurementsJson || "{}") as Record<string, number>;
    } catch {
      return {};
    }
  });
  const dayTasks = $derived(tasksOfDay(tasks, dateId));
  const target = $derived(targetsFor(dateId, trainedOn(health.exercises, dateId)).calories);
  const waterStep = $derived(selectedContainer()?.volumeMl ?? prefs.int("default_water_increment", 250));

  // ---- Food
  let mealOpen = $state(false);
  let details = $state<ConsumedFoodLog | null>(null);
  let detailsOpen = $state(false);
  let editTask = $state<Task | null>(null);
  let taskOpen = $state(false);

  // Ctrl+N on this page
  $effect(() => {
    const onNew = () => { editTask = null; taskOpen = true; };
    window.addEventListener("loom:new", onNew);
    return () => window.removeEventListener("loom:new", onNew);
  });
  /** A day that hasn't come yet: nothing to log (planning workouts and tasks still works) */
  const future = $derived(dateId > clock.today);

  // ---- Habits on this day: tick one forgotten earlier (days more than a week back ask first)
  let habitRows = $state<{ h: Habit; done: boolean }[]>([]);
  $effect(() => {
    const id = dateId;
    versions.of("habits");
    versions.of("habit_checks");
    Promise.all([list<Habit>("habits", { order: "orderIndex" }), list<HabitCheck>("habit_checks", { eq: { dateId: id } })]).then(([hs, cs]) => {
      const checked = new Set(cs.map((c) => c.habitId));
      habitRows = hs.filter((h) => !h.archived).flatMap((h) => {
        const st = status(h, id, checked.has(h.id) ? new Set([id]) : new Set());
        return st === null ? [] : [{ h, done: st }];
      });
    });
  });
  let askHabit = $state<{ h: Habit; done: boolean } | null>(null);
  async function tickHabit(h: Habit, done: boolean) {
    if (dateId < addDays(clock.today, -7)) return void (askHabit = { h, done: !done });
    await setCheck(h.id, dateId, !done);
  }
  async function tickTask(t: Task) {
    const saved = await toggleDone(t);
    if (!t.isCompleted) snackbar.undo(`“${t.title}” done`, () => setStatus(saved, t.status));
  }
  async function delMeal(m: ConsumedFoodLog) {
    const day = dateId;
    detailsOpen = false;
    await removeMeal(m.id, day);
    snackbar.undo(`Removed ${m.foodName}`, () => restoreMeal(m, day));
  }
  let macrosOpen = $state(false);
  let macroText = $state({ calories: "", protein: "", carbs: "", fats: "" });
  const macroVals = $derived(Object.values(macroText).map((t) => whole(t, 0, 99_999)));
  function openMacros() {
    macroText = { calories: String(record.calories), protein: String(record.protein), carbs: String(record.carbs), fats: String(record.fats) };
    macrosOpen = true;
  }
  async function saveMacros() {
    const [calories, protein, carbs, fats] = macroVals as number[];
    await setTotals({ calories, protein, carbs, fats }, dateId);
    macrosOpen = false;
  }

  // ---- Water: the default container, on this day
  async function addWater() {
    const c = selectedContainer() ?? containers()[0];
    if (c) await logContainer(c, dateId);
  }

  // ---- Workouts, skincare, supplements
  let workoutOpen = $state(false);
  async function delExercise(e: Exercise) {
    await deleteExercise(e);
    snackbar.undo(`${e.exerciseName} removed`, () => restoreExercises([e]));
  }
  let skincare: SkincareEditor;
  let suppDialogs: SupplementDialogs;
  let removeRoutine = $state<SkincareRoutine | null>(null);
  let removeOpen = $state(false);

  // ---- Sleep / weight / measurements
  let metrics: DayMetricsDialogs;
  let measureOpen = $state(false);
  const measureSummary = $derived(FIELDS.filter((f) => measurements[f]).map((f) => `${f} ${fmtWeight(f === "Body fat" ? measurements[f] : Math.round(toLength(measurements[f]) * 10) / 10)} ${f === "Body fat" ? "%" : lengthUnit()}`).join(", "));

  const journalText = $derived.by(() => {
    if (!journal) return "Write about this day...";
    if (journal.isPrivate) return "Private entry";
    const first = journal.title.trim() || entryPreview(journal).split("\n").find((l) => l.trim()) || "";
    return first || (moodLabel(journal.mood) ? `Feeling ${moodLabel(journal.mood)!.toLowerCase()}` : "Entry");
  });
  const ringC = 2 * Math.PI * 19;
</script>

<section class="card day" aria-label="Day details" data-loaded={ready ? dateId : ""}>
  <header class="row">
    <h2 class="spacer" dir={jalali ? "rtl" : "auto"}>{homeDateLabel(dateId)}</h2>
    <button class="icon-btn" aria-label="Close day" onclick={onclose}><Icon name="close" size={20} /></button>
  </header>
  {#if mine}
    <p class="my-day"><UiIcon name="party-popper" size={22} /><span><b>Your birthday!</b>{#if mine.turns}{` You turn ${mine.turns}.`}{/if}</span></p>
  {/if}
  {#if birthdays.length}
    <p class="bday">{#each birthdays as b, i (b.id)}{#if i} · {/if}<UiIcon name="cake-variant-outline" size={16} /> <span dir="auto">{b.name}</span>{#if turns(b, dateId)}{` turns ${turns(b, dateId)}`}{/if}{/each}</p>
  {/if}

  {#if ready}
    <div class="row fuel">
      <div class="ring" aria-hidden="true">
        <svg width="46" height="46" viewBox="0 0 46 46">
          <circle cx="23" cy="23" r="19" fill="none" stroke="#4CAF50" stroke-opacity="0.3" stroke-width="5" />
          {#if record.calories > 0 && target > 0}
            <circle cx="23" cy="23" r="19" fill="none" stroke="#4CAF50" stroke-width="5" stroke-linecap="round"
              stroke-dasharray="{Math.min(1, record.calories / target) * ringC} {ringC}" transform="rotate(-90 23 23)" />
          {/if}
        </svg>
        <span><b>{record.calories.toLocaleString("en")}</b><small>kcal</small></span>
      </div>
      <div class="spacer">
        <div class="row tight">
          <b class="small">Fuel</b>
          {#if !future}<button class="icon-btn mini" aria-label="Edit macros" onclick={openMacros}><Icon name="edit" size={14} /></button>{/if}
        </div>
        <span class="small muted">P: {record.protein}g  C: {record.carbs}g  F: {record.fats}g</span>
      </div>
      <div class="water">
        {#if !future}
        <div class="row tight">
          <button class="icon-btn mini" aria-label="Remove last drink" onclick={async () => { const { label, undo } = await takeLastDrink(dateId, waterStep); snackbar.undo(label, undo); }}><Icon name="remove" size={16} /></button>
          <UiIcon name="water" />
          <button class="icon-btn mini" aria-label="Add {waterStep} ml water" onclick={addWater}><Icon name="add" size={16} /></button>
        </div>
        {/if}
        <b class="small" aria-label="Water {(record.waterIntakeMl / 1000).toFixed(2)} litres">{(record.waterIntakeMl / 1000).toFixed(2)} L</b>
      </div>
    </div>

    <div class="body">
    <div class="sec">
      <div class="row"><span class="label spacer">Nutrition</span>{#if !future}<button class="btn text small-btn" onclick={() => (mealOpen = true)}>+ Add Food</button>{/if}</div>
      {#each meals as m (m.id)}
        <div class="row line" {@attach rightClick(() => [
          { label: "Details", run: () => { details = m; detailsOpen = true; } },
          { label: "Remove", danger: true, run: () => delMeal(m) },
        ], `${m.foodName} options`)}>
          <button class="entry" onclick={() => { details = m; detailsOpen = true; }}>
            <span aria-hidden="true"><Glyph value={mealGlyph(m.emoji)} size={16} /></span>
            <!-- The name keeps its own direction; the calories stay right after it -->
            <span class="ellipsis"><bdi>{m.foodName}</bdi></span>
            <span class="small">· {m.calories.toLocaleString("en")} kcal</span>
            <span class="spacer"></span>
            <span class="small muted">{formatClock(m.timestamp)}</span>
          </button>
          <button class="icon-btn mini" aria-label="Remove {m.foodName}" onclick={() => delMeal(m)}><Icon name="close" size={14} /></button>
        </div>
      {:else}
        <p class="small muted">No meals logged.</p>
      {/each}
    </div>

    {#if habitRows.length && !future}
      <div class="sec">
        <span class="label">Habits</span>
        {#each habitRows as r (r.h.id)}
          <button class={["tick", { done: r.done }]} role="checkbox" aria-checked={r.done} onclick={() => tickHabit(r.h, r.done)}>
            <Icon name={r.done ? "checkCircle" : "circle"} size={16} />
            <span aria-hidden="true"><Glyph value={r.h.emoji} size={16} /></span>
            <span class="spacer" dir="auto">{r.h.name}</span>
          </button>
        {/each}
      </div>
    {/if}

    <div class="sec">
      <div class="row"><span class="label spacer">Supplements</span><button class="btn text small-btn" onclick={() => suppDialogs.openStack()}>Manage</button></div>
      {#each supplements as s (s.id)}
        {@const done = taken.has(s.id)}
        <button class={["tick", { done }]} role="checkbox" aria-checked={done} disabled={future} title={future ? "This day hasn't come yet" : undefined} onclick={() => toggleSupplement(s.id, dateId)}
          {@attach rightClick(() => [
            { label: done ? "Mark not taken" : "Mark taken", run: () => toggleSupplement(s.id, dateId) },
            { label: "Edit", run: () => suppDialogs.openEditor(s) },
          ], `${s.name} options`)}>
          <Icon name={done ? "checkCircle" : "circle"} size={16} />
          <span class="spacer" dir="auto">{s.dosage ? `${s.name} · ${s.dosage}` : s.name}</span>
          {#if s.timeOfUse !== "Anytime"}<span class="small muted">{s.timeOfUse}</span>{/if}
        </button>
      {:else}
        <p class="small muted">No supplements scheduled.</p>
      {/each}
    </div>

    <div class="sec">
      <div class="row"><span class="label spacer">Workouts</span><button class="btn text small-btn" onclick={() => (workoutOpen = true)}>+ Log Exercise</button></div>
      {#each exercises as e (e.id)}
        {@const sets = setsOf(e)}
        <div class="row line" {@attach rightClick(() => [
          { label: e.isCompleted ? "Mark not done" : "Mark done", run: () => toggleCompletion(e) },
          { label: "Delete", danger: true, run: () => delExercise(e) },
        ], `${e.exerciseName} options`)}>
          <button class={["tick", { done: e.isCompleted }]} role="checkbox" aria-checked={e.isCompleted} onclick={() => toggleCompletion(e)}>
            <Icon name={e.isCompleted ? "checkCircle" : "circle"} size={16} />
            <span class="spacer" dir="auto">{e.exerciseName} · {setSummary(sets, e.isTimeBased)}{sets.length ? ` · ${sets.filter((x) => x.done).length}/${sets.length} sets` : ""}</span>
          </button>
          <button class="icon-btn mini" aria-label="Delete {e.exerciseName}" onclick={() => delExercise(e)}><Icon name="close" size={14} /></button>
        </div>
      {:else}
        <p class="small muted">{future ? "Nothing planned." : dateId === clock.today ? "No workout yet." : "Rest day."}</p>
      {/each}
    </div>

    <div class="sec">
      <div class="row">
        <span class="label spacer">Skincare</span>
        <span class="small-menu">
        <Menu label="Manage skincare" text="Manage">
          {#snippet items(close)}
            {#each otherRoutines as r (r.id)}
              <button onclick={() => { close(); setRoutineDone(r.name, productNames(r.productsJson), true, dateId); }}>Log {r.name}</button>
            {/each}
            <button onclick={() => { close(); skincare.openEditor(null); }}>New routine…</button>
          {/snippet}
        </Menu>
        </span>
      </div>
      {#each dayRoutines as r (r.id)}
        {@const names = productNames(r.productsJson)}
        <div class="row" data-menu-row>
          <span class="small muted spacer">{r.name}</span>
          <Menu label="Options for {r.name}">
            {#snippet items(close)}
              <button onclick={() => { close(); skincare.openEditor(r); }}>Edit routine</button>
              <button class="danger" onclick={() => { close(); removeRoutine = r; removeOpen = true; }}>Remove from this day</button>
            {/snippet}
          </Menu>
        </div>
        {#each productsOf(r.productsJson) as pr (pr.name)}
          {@const done = steps.has(stepId(r.name, pr.name))}
          <button class={["tick", { done }]} role="checkbox" aria-checked={done} onclick={() => toggleStep(r.name, pr.name, names, dateId)}>
            <Icon name={done ? "checkCircle" : "circle"} size={16} />
            <span aria-hidden="true" class="small"><Glyph value={timeOfUseGlyph(pr.timeOfUseEmoji)} size={14} /></span>
            <span class="spacer" dir="auto">{pr.name}</span>
          </button>
        {/each}
      {:else}
        <p class="small muted">No routines logged.</p>
      {/each}
    </div>

    {#if !future}
    <div class="sec">
      <span class="label">Daily Metrics</span>
      <button class="metric" onclick={() => metrics.openSleep(record)} {@attach rightClick(() => [{ label: record.sleepHours > 0 ? "Edit sleep" : "Log sleep", run: () => metrics.openSleep(record) }], "Sleep options")}>
        <UiIcon name="weather-night" />
        {#if record.sleepHours > 0}
          <span class="spacer">Sleep · {record.sleepHours.toFixed(1)}h</span>
          {#if record.sleepRating > 0}
            <span class="stars" aria-label="{record.sleepRating} of 5">{#each [1, 2, 3, 4, 5] as n}<UiIcon name={n <= record.sleepRating ? "star" : "star-outline"} tone={n <= record.sleepRating ? "gold" : "muted"} size={14} />{/each}</span>
          {/if}
        {:else}<span class="spacer link">Log Sleep...</span>{/if}
      </button>
      <button class="metric" onclick={() => metrics.openWeight(record)} {@attach rightClick(() => [{ label: record.weightLogKg > 0 ? "Edit weight" : "Log weight", run: () => metrics.openWeight(record) }], "Weight options")}>
        <UiIcon name="scale-bathroom" />
        {#if record.weightLogKg > 0}<span class="spacer">Weight · {showWeight(record.weightLogKg)}</span>{:else}<span class="spacer link">Log Weight...</span>{/if}
      </button>
      <button class="metric" onclick={() => (measureOpen = true)}>
        <UiIcon name="tape-measure" />
        {#if measureSummary}<span class="spacer ellipsis2">Measurements · {measureSummary}</span>{:else}<span class="spacer link">Log Measurements...</span>{/if}
      </button>
    </div>
    {/if}

    <div class="sec">
      <div class="row"><span class="label spacer">Tasks</span><button class="btn text small-btn" onclick={() => { editTask = null; taskOpen = true; }}>+ Task</button></div>
      {#each dayTasks as t (t.id)}
        <!-- Click to tick it (with Undo); right-click to edit or delete -->
        <button class={["tick", { done: t.isCompleted }]} role="checkbox" aria-checked={t.isCompleted} onclick={() => tickTask(t)}
          {@attach rightClick(() => [
            { label: "Edit", run: () => { editTask = t; taskOpen = true; } },
            { label: t.isCompleted ? "Mark not done" : "Mark done", run: () => tickTask(t) },
            { label: "Delete", danger: true, run: async () => { await deleteTask(t); snackbar.undo(`Deleted “${t.title}”`, () => restoreTask(t)); } },
          ], `${t.title} options`)}>
          <Icon name={t.isCompleted ? "checkCircle" : "circle"} size={16} />
          <span class="spacer" dir="auto">{t.title}</span>
        </button>
      {:else}
        <p class="small muted">No tasks scheduled.</p>
      {/each}
    </div>

    <!-- The journal only reaches today: a future day has nothing to write about yet -->
    {#if dateId <= clock.today}
      <div class="sec">
        <span class="label">Journal</span>
        <button class="metric" onclick={() => goto(`/diary?date=${dateId}`)}>
          <UiIcon name={(journal && moodIcon(journal.mood)) || "book-open-variant"} />
          <span class={["spacer", "ellipsis", { link: !journal }]} dir="auto">{journalText}</span>
        </button>
      </div>
    {/if}
    </div>
  {/if}
</section>

<LogMealDialog bind:open={mealOpen} {dateId} title="Log Meal · {homeDateLabel(dateId)}" />
<LogWorkoutDialog bind:open={workoutOpen} {dateId} />
<MeasurementsDialog bind:open={measureOpen} {dateId} title="Measurements" />
<SkincareEditor bind:this={skincare} />
<TaskEditor bind:open={taskOpen} task={editTask} date={dateId} />
<Dialog open={askHabit !== null} onclose={() => (askHabit = null)} title={askHabit?.done ? "Tick an older day?" : "Untick an older day?"} confirmText={askHabit?.done ? "Tick it" : "Untick it"}
  onconfirm={async () => { const a = askHabit!; askHabit = null; await setCheck(a.h.id, dateId, a.done); }}>
  <p>{askHabit?.done ? "Mark" : "Unmark"} “{askHabit?.h.name}” for {homeDateLabel(dateId)}? Its streak counts it right away.</p>
</Dialog>
<SupplementDialogs bind:this={suppDialogs} />
<DayMetricsDialogs bind:this={metrics} {dateId} />

<Dialog bind:open={detailsOpen} title="Meal Details" confirmText={null} dismissText="Close">
  {#snippet extra()}{#if details}<button type="button" class="btn text danger" onclick={() => delMeal(details!)}>Remove</button>{/if}{/snippet}
  {#if details}
    <p><b dir="auto"><Glyph value={mealGlyph(details.emoji)} size={18} /> {details.foodName}</b></p>
    <p class="small muted">{fmtNum(details.servings)} × {details.servingUnit} · {formatClock(details.timestamp)}</p>
    <div class="macros">
      <div><b>{details.calories}</b><span class="small muted">kcal</span></div>
      <div><b style:color="#4CAF50">{details.protein}g</b><span class="small muted">Protein</span></div>
      <div><b style:color="#FFA726">{details.carbs}g</b><span class="small muted">Carbs</span></div>
      <div><b style:color="#E53935">{details.fats}g</b><span class="small muted">Fats</span></div>
    </div>
  {/if}
</Dialog>

<Dialog bind:open={macrosOpen} title="Edit Macros for {homeDateLabel(dateId)}" confirmEnabled={macroVals.every((v) => v !== null)} onconfirm={saveMacros}>
  <p class="small muted">Totals you set here are kept; an "Adjustment" entry makes the meals add up.</p>
  {#each [["calories", "Calories"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fats", "Fats (g)"]] as [k, label], i}
    <label class="field-label" for="mac-{k}">{label}</label>
    <input id="mac-{k}" class="field" inputmode="numeric" bind:value={macroText[k as keyof typeof macroText]} />
    {#if macroVals[i] === null}<p class="error-text">A whole number</p>{/if}
  {/each}
</Dialog>

<Dialog
  bind:open={removeOpen}
  title="Remove Routine"
  confirmText="Remove"
  destructive
  onconfirm={async () => {
    if (removeRoutine) await setRoutineDone(removeRoutine.name, productNames(removeRoutine.productsJson), false, dateId);
    removeOpen = false;
  }}>
  <p>Remove '{removeRoutine?.name}' from this day's logs?</p>
</Dialog>

<style>
  .day {
    container-type: inline-size;
    background: var(--surface-container);
    border-radius: 24px;
    padding: 20px;
  }
  h2 {
    font-size: 1.05rem;
    color: var(--primary);
    margin: 0;
  }
  .my-day {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 10px;
    padding: 10px 12px;
    border-radius: 14px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--tone-birthday) 22%, transparent), color-mix(in srgb, var(--tone-gold) 22%, transparent));
  }
  .bday {
    color: var(--primary);
    font-size: 0.85rem;
    margin: 4px 0 0;
  }
  .fuel {
    margin-top: 16px;
    gap: 12px;
  }
  .tight {
    gap: 2px;
  }
  .ring {
    position: relative;
    width: 46px;
    height: 46px;
  }
  .ring span {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: 0.7rem;
    line-height: 1;
  }
  .ring small {
    font-size: 0.55rem;
    color: var(--on-surface-variant);
  }
  .water {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
  }
  .icon-btn.mini {
    width: 28px;
    height: 28px;
    color: var(--primary);
  }
  /* A wide day card shows its sections in two columns */
  @container (min-width: 760px) {
    .body {
      columns: 2;
      column-gap: 32px;
    }
    .sec {
      break-inside: avoid;
    }
  }
  .small-menu :global(.btn) {
    min-height: 28px;
    font-size: 0.8rem;
    padding: 0 6px;
  }
  .sec {
    border-top: 1px solid color-mix(in srgb, var(--surface-variant) 50%, transparent);
    margin-top: 12px;
    padding-top: 8px;
    display: flex;
    flex-direction: column;
  }
  .label {
    font-size: 0.75rem;
    color: var(--primary);
    min-height: 28px;
    display: flex;
    align-items: center;
  }
  .small-btn {
    min-height: 28px;
    font-size: 0.8rem;
    padding: 0 6px;
  }
  .line {
    gap: 2px;
  }
  .entry,
  .tick,
  .metric {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    width: 100%;
    padding: 2px 6px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
    font-size: 0.875rem;
    color: var(--on-surface);
  }
  .entry:hover,
  .tick:not(.static):hover,
  .metric:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .tick :global(svg) {
    color: var(--on-surface-variant);
    flex: none;
  }
  .tick.done :global(svg) {
    color: var(--primary);
  }
  .tick.done .spacer {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .ellipsis {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .ellipsis2 {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .link {
    color: var(--primary);
  }
  .stars {
    display: inline-flex;
    gap: 1px;
  }
  .macros {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    text-align: center;
    margin-top: 8px;
  }
  .macros div {
    display: flex;
    flex-direction: column;
  }
</style>
