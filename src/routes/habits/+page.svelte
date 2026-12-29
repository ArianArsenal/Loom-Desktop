<script lang="ts">
  // Habits (the phone's Habits screen): this week's score, each habit's streak and 12-week history,
  // add / edit (including "Ticks itself when…") / reorder / archive, and archived ones to restore or delete.
  import UiIcon from "$lib/ui/UiIcon.svelte";
  import {
    checksByHabit, DAY_CODES, daysText, DEFAULT_HABIT_ICON, deleteArea, deleteHabit, habitAreas, habitStats, HISTORY_DAYS, moved, renameArea, reorderHabits, saveHabit, setCheck, setHabitAreas, TIMES,
    type Habit, type HabitCheck,
  } from "$lib/data/habits";
  import { habitLinks, LINK_LABELS, setLink, type LinkKind } from "$lib/data/links";
  import { list, versions } from "$lib/data/live.svelte";
  import { addDays, clock, homeDateLabel, isJalali, parseDateId, persianWeekdayLetters, weekStartDay } from "$lib/dates.svelte";
  import { laptop } from "$lib/prefs.svelte";
  import { snackbar } from "$lib/ui/snackbar.svelte";
  import Dialog from "$lib/ui/Dialog.svelte";
  import Icon from "$lib/ui/Icon.svelte";
  import Menu from "$lib/ui/Menu.svelte";
  import GlyphPicker from "$lib/ui/GlyphPicker.svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { untrack } from "svelte";
  import { rightClick } from "$lib/ui/rightClick.svelte";
  import Glyph from "$lib/ui/Glyph.svelte";
  import { status } from "$lib/data/habits";
  import { statsOf } from "$lib/data/habitExtras";
  import { sideScroll } from "$lib/ui/sideScroll";
  let habits = $state<Habit[]>([]);
  let checks = $state<HabitCheck[]>([]);
  $effect(() => {
    versions.of("habits");
    list<Habit>("habits", { order: "orderIndex" }).then((h) => (habits = h));
  });
  // A year of checks covers streaks (capped at 365 days) and the 12-week history
  $effect(() => {
    const today = clock.today;
    versions.of("habit_checks");
    list<HabitCheck>("habit_checks", { range: ["dateId", addDays(today, -366), today] }).then((c) => (checks = c));
  });

  const start = $derived(weekStartDay());
  const byHabit = $derived(checksByHabit(checks));
  const stats = $derived(habits.map((h) => habitStats(h, byHabit.get(h.id) ?? new Set(), clock.today, start)));
  const active = $derived(stats.filter((s) => !s.habit.archived));
  const archived = $derived(stats.filter((s) => s.habit.archived));
  const weekDone = $derived(active.reduce((a, s) => a + s.doneThisWeek, 0));
  const weekTotal = $derived(active.reduce((a, s) => a + s.scheduledThisWeek, 0));
  const links = $derived(habitLinks());
  let showArchived = $state(false);
  let emojiOpen = $state(false);

  // The heat map: one column per week, one row per weekday; blank cells line the first column up
  const lead = $derived((new Date(addDays(clock.today, -(HISTORY_DAYS - 1)) + "T00:00").getDay() - start + 7) % 7);
  type Cell = { s: boolean | null | "blank"; id: string };
  function columns(history: (boolean | null)[]) {
    const first = addDays(clock.today, -(HISTORY_DAYS - 1));
    const cells: Cell[] = [...Array(lead).fill({ s: "blank", id: "" }), ...history.map((s, i) => ({ s, id: addDays(first, i) }))];
    return Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  }
  /** The month's short name over the week where it starts (and over the first week) */
  const dayOfMonth = (id: string) =>
    Number(new Intl.DateTimeFormat(isJalali() ? "en-u-ca-persian" : "en", { day: "numeric" }).format(parseDateId(id)).replace(/\D/g, ""));
  const monthOf = (col: Cell[], i: number) => {
    const d = col.find((c) => c.id && dayOfMonth(c.id) === 1) ?? (i === 0 ? col.find((c) => c.id) : undefined);
    return d ? parseDateId(d.id).toLocaleDateString(isJalali() ? "fa-IR-u-ca-persian" : undefined, { month: "short" }) : "";
  };
  const cellTitle = (h: Habit, c: Cell) =>
    `${homeDateLabel(c.id)}: ${c.s === true ? "done" : c.s === false ? "not done" : "not scheduled"}${c.s !== null ? (c.s ? " (click to untick)" : " (click to tick)") : ""}`;
  // Ticking a past day (forgotten yesterday): the last week at once, older days after asking
  let askTick = $state<{ h: Habit; id: string; done: boolean } | null>(null);
  async function tickDay(h: Habit, c: Cell) {
    if (c.s === null || c.s === "blank" || c.id > clock.today) return;
    const done = !c.s;
    if (c.id < addDays(clock.today, -7) && !askTick) return void (askTick = { h, id: c.id, done });
    await setCheck(h.id, c.id, done);
  }

  const move = async (h: Habit, by: number) => {
    const rows = moved(habits, h.id, by);
    if (rows) await reorderHabits(rows);
  };
  const setArchived = (h: Habit, a: boolean) => saveHabit({ ...h, archived: a }, habits);

  // ---- Editor
  let editOpen = $state(false);
  let f = $state<Habit>({ id: 0, name: "", emoji: DEFAULT_HABIT_ICON, area: "", timeOfDay: "Anytime", daysOfWeek: "", orderIndex: 0, archived: false, createdAt: 0 });
  let link = $state<LinkKind | "">("");
  // From Home's right-click: /habits?edit=ID opens the editor, ?delete=ID asks to delete
  $effect(() => {
    const edit = Number(page.url.searchParams.get("edit"));
    const del = Number(page.url.searchParams.get("delete"));
    const h = habits.find((x) => x.id === (edit || del));
    if (!h) return;
    untrack(() => {
      if (edit) openEditor(h);
      else {
        toDelete = h;
        deleteOpen = true;
      }
      goto("/habits", { replaceState: true, keepFocus: true, noScroll: true });
    });
  });
  function openEditor(h: Habit | null) {
    // A new habit: a star, and the area picked for the last new habit (none the first time)
    f = h ? { ...h } : { id: 0, name: "", emoji: DEFAULT_HABIT_ICON, area: laptop.str("last_habit_area"), timeOfDay: "Anytime", daysOfWeek: "", orderIndex: 0, archived: false, createdAt: 0 };
    link = h ? (links[String(h.id)] ?? "") : "";
    editOpen = true;
  }
  // Shown from the chosen first day, stored as "SAT,MON,…"
  const weekdays = $derived(Array.from({ length: 7 }, (_, i) => DAY_CODES[(start + i) % 7]));
  const picked = $derived(new Set(f.daysOfWeek.split(",").map((d) => d.trim()).filter(Boolean)));
  /** Every day: no days picked (or all seven, which is the same) */
  const everyDay = $derived(picked.size === 0 || picked.size === 7);
  function toggleDay(d: string) {
    // From "every day", clicking a day starts a custom choice with just that day
    const next = everyDay ? new Set<string>() : new Set(picked);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    f.daysOfWeek = next.size === 7 ? "" : weekdays.filter((w) => next.has(w)).join(",");
  }

  // ---- Areas: your own list; click to pick (again to clear), right-click to rename or delete, + to add
  const areas = $derived(habitAreas(habits));
  let areaOpen = $state(false);
  let areaFrom = $state<string | null>(null);
  let areaName = $state("");
  const areaClash = $derived(areas.some((a) => a.toLowerCase() === areaName.trim().toLowerCase() && a !== areaFrom));
  function editArea(from: string | null) {
    areaFrom = from;
    areaName = from ?? "";
    areaOpen = true;
  }
  async function saveArea() {
    const name = areaName.trim();
    areaOpen = false;
    if (!name) return;
    if (areaFrom === null) {
      await setHabitAreas([...areas, name]);
      f.area = name;
      return;
    }
    const from = areaFrom;
    const undo = await renameArea(from, name, habits);
    if (f.area === from) f.area = name;
    snackbar.undo(`Area renamed to “${name}”`, async () => {
      await undo();
      if (f.area === name) f.area = from;
    });
  }
  async function removeArea(name: string) {
    const used = habits.filter((h) => h.area === name).length;
    const had = f.area === name;
    const undo = await deleteArea(name, habits);
    if (had) f.area = "";
    snackbar.undo(used ? `Area “${name}” deleted (${used} habit${used === 1 ? "" : "s"} now without an area)` : `Area “${name}” deleted`, async () => {
      await undo();
      if (had) f.area = name;
    });
  }

  // ---- Complete automatically
  const AUTO: [LinkKind | "", string][] = [
    ["", "Off: I tick it myself"],
    ["water", "When I reach my water goal"],
    ["skincare", "When all skincare routines are done"],
    ["supplements", "When all supplements are taken"],
  ];
  const dayName = (code: string) => (isJalali() ? persianWeekdayLetters[DAY_CODES.indexOf(code)] : code[0] + code.slice(1).toLowerCase());
  async function save() {
    if (!f.name.trim()) return;
    // An emoji is kept short; a doodle or icon ("name|#colour") as it is
    const emoji = f.emoji.includes("|") ? f.emoji.trim() : [...f.emoji.trim()].slice(0, 4).join("");
    const saved = await saveHabit({ ...f, emoji }, habits);
    if (!f.id && f.area) laptop.set("last_habit_area", "string", f.area);
    await setLink(saved.id, link || null);
    editOpen = false;
  }

  let toDelete = $state<Habit | null>(null);
  let deleteOpen = $state(false);

  let statsFor = $state<Habit | null>(null);
  let statsOpen = $state(false);
  const st = $derived(statsFor ? statsOf(statsFor, byHabit.get(statsFor.id) ?? new Set(), clock.today) : null);
  // A month calendar for the Statistics dialog
  let statsMonth = $state(clock.today.slice(0, 7));
  const monthCells = $derived.by(() => {
    if (!statsFor) return [];
    const [y, m] = statsMonth.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const n = new Date(y, m, 0).getDate();
    const lead = (first.getDay() - start + 7) % 7;
    const checked = byHabit.get(statsFor.id) ?? new Set<string>();
    const ids = Array.from({ length: n }, (_, i) => `${statsMonth}-${String(i + 1).padStart(2, "0")}`);
    return [...Array(lead).fill(null), ...ids.map((id) => ({ id, s: id > clock.today ? undefined : status(statsFor!, id, checked) }))];
  });
  const shiftMonth = (by: number) => {
    const [y, m] = statsMonth.split("-").map(Number);
    const d = new Date(y, m - 1 + by, 1);
    statsMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
</script>

<div class="habits">
  <header>
    <h1>Habits</h1>
    <button class="btn" onclick={() => openEditor(null)}><Icon name="add" size={20} />New habit</button>
  </header>
  {#if active.length}
    <p class="muted week">This week: {weekDone} of {weekTotal} done ({weekTotal ? Math.floor((weekDone * 100) / weekTotal) : 0}%)</p>
  {:else}
    <p class="muted week">No habits yet. Add one: e.g. "Sleep by 23:30", "Stretch 10 min", "Study 2 h", "Read 20 min".</p>
  {/if}

  <div class="grid">
    {#each active as s (s.habit.id)}
      {@const h = s.habit}
      <section class="card" aria-label={h.name} data-menu-row>
        <div class="row top">
          <button class="open" onclick={() => openEditor(h)} aria-label="Edit {h.name}">
            <span class="emoji" aria-hidden="true"><Glyph value={h.emoji} size={28} /></span>
            <span class="spacer">
              <b dir="auto">{h.name}</b>
              <span class="small muted block">{[h.area, h.timeOfDay, daysText(h)].filter(Boolean).join(" · ")}</span>
            </span>
          </button>
          <Menu label="Options for {h.name}">
            {#snippet items(close)}
              <button onclick={() => { close(); openEditor(h); }}>Edit</button>
              <button onclick={() => { close(); statsFor = h; statsMonth = clock.today.slice(0, 7); statsOpen = true; }}>Statistics</button>
              <button onclick={() => { close(); move(h, -1); }}>Move up</button>
              <button onclick={() => { close(); move(h, 1); }}>Move down</button>
              <button onclick={() => { close(); setArchived(h, true); }}>Archive</button>
              <button class="danger" onclick={() => { close(); toDelete = h; deleteOpen = true; }}>Delete</button>
            {/snippet}
          </Menu>
        </div>
        <p class="small streak">🔥 {s.streak.current} day streak · best {s.streak.best} · this week {s.doneThisWeek}/{s.scheduledThisWeek}</p>
        {#if links[String(h.id)]}<p class="small muted link"><UiIcon name="link-variant" size={14} /> {LINK_LABELS[links[String(h.id)]]}</p>{/if}
        <!-- 12 weeks: months on top, weekdays on the side; click a day to tick or untick it -->
        <div class="heat" role="group" aria-label="Last 12 weeks: {s.history.filter((x) => x === true).length} of {s.history.filter((x) => x !== null).length} scheduled days done">
          <div class="col days" aria-hidden="true">
            <span class="mlabel"></span>
            {#each Array.from({ length: 7 }, (_, i) => (start + i) % 7) as d, i}
              <span class="dlabel">{i % 2 === 0 ? (isJalali() ? persianWeekdayLetters[d] : new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: "narrow" })) : ""}</span>
            {/each}
          </div>
          {#each columns(s.history) as col, ci}
            <div class="col">
              <span class="mlabel" aria-hidden="true">{monthOf(col, ci)}</span>
              {#each col as c}
                {#if c.s === "blank"}<span class="cell blank"></span>
                {:else}
                  <button type="button" class={["cell", c.s === true ? "done" : c.s === false ? "missed" : "off", { today: c.id === clock.today }]}
                    title={cellTitle(h, c)} aria-label={cellTitle(h, c)} aria-pressed={c.s === true} disabled={c.s === null}
                    onclick={() => tickDay(h, c)}></button>
                {/if}
              {/each}
            </div>
          {/each}
        </div>
      </section>
    {/each}
  </div>

  {#if archived.length}
    <button class="btn text" onclick={() => (showArchived = !showArchived)}>{showArchived ? "Hide" : "Show"} archived ({archived.length})</button>
    {#if showArchived}
      <div class="grid">
        {#each archived as s (s.habit.id)}
          <section class="card row arch" aria-label="{s.habit.name} (archived)"
            {@attach rightClick(() => [
              { label: "Restore", run: () => setArchived(s.habit, false) },
              { label: "Delete…", danger: true, run: () => { toDelete = s.habit; deleteOpen = true; } },
            ], `${s.habit.name} options`)}>
            <span class="spacer row-name" dir="auto"><Glyph value={s.habit.emoji} size={18} /> {s.habit.name}</span>
            <button class="btn text" onclick={() => setArchived(s.habit, false)}>Restore</button>
            <button class="btn text danger" onclick={() => { toDelete = s.habit; deleteOpen = true; }}>Delete</button>
          </section>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<Dialog bind:open={editOpen} title={f.id ? "Edit Habit" : "New Habit"} confirmEnabled={!!f.name.trim()} onconfirm={save} width={520}>
  <div class="row names">
    <div class="icon-field">
      <label class="field-label" for="h-emoji">Icon</label>
      <button id="h-emoji" type="button" class="field emoji-pick" aria-label="Icon {f.emoji}" title="Choose an icon" onclick={() => (emojiOpen = true)}><Glyph value={f.emoji || "✅"} size={24} /></button>
    </div>
    <div class="spacer">
      <label class="field-label" for="h-name">Habit</label>
      <input id="h-name" class="field" bind:value={f.name} dir="auto" />
    </div>
  </div>
  <span class="field-label">Area</span>
  <div class="area-row">
    <div class="chips line" {@attach sideScroll}>
      {#each areas as a (a)}
        <button type="button" class={["chip", { selected: f.area === a }]} aria-pressed={f.area === a} title="Right-click to rename or delete"
          onclick={() => (f.area = f.area === a ? "" : a)}
          {@attach rightClick(() => [
            { label: "Rename", run: () => editArea(a) },
            { label: "Delete", danger: true, run: () => removeArea(a) },
          ], `Area ${a}`)}>{a}</button>
      {/each}
    </div>
    <button type="button" class="icon-btn add-area" aria-label="New area" title="New area (right-click an area to rename or delete it)" onclick={() => editArea(null)}><Icon name="add" size={20} /></button>
  </div>
  <span class="field-label">Time of day</span>
  <div class="chips">
    {#each TIMES as t}<button type="button" class={["chip", { selected: f.timeOfDay === t }]} onclick={() => (f.timeOfDay = t)}>{t}</button>{/each}
  </div>
  <span class="field-label">Days</span>
  <div class="chips">
    <button type="button" class={["chip", { selected: everyDay }]} aria-pressed={everyDay} onclick={() => (f.daysOfWeek = "")}>Every day</button>
    <span class="day-sep" aria-hidden="true"></span>
    {#each weekdays as d}<button type="button" class={["chip", "day", { selected: !everyDay && picked.has(d) }]} aria-pressed={!everyDay && picked.has(d)} onclick={() => toggleDay(d)}>{dayName(d)}</button>{/each}
  </div>
  <span class="field-label">Complete automatically</span>
  <Menu label="Complete automatically" btnClass={`chip auto-pick ${link ? "selected" : ""}`}>
    {#snippet face()}<span>{AUTO.find(([k]) => k === link)?.[1]}</span><Icon name="expand" size={18} />{/snippet}
    {#snippet items(close)}
      {#each AUTO as [k, label]}
        <button type="button" role="menuitemradio" aria-checked={link === k} onclick={() => { link = k; close(); }}>
          <span class="tick">{#if link === k}<Icon name="check" size={18} />{/if}</span>{label}
        </button>
      {/each}
    {/snippet}
  </Menu>
  {#if link}<p class="small muted">{LINK_LABELS[link]}. You can still tick or untick it by hand.</p>{/if}
</Dialog>

<Dialog bind:open={statsOpen} title="{statsFor?.name ?? ''}: statistics" confirmText={null} dismissText="Close" width={480}>
  {#if st}
    <div class="stat-grid">
      <div><span class="small muted">Last 7 days</span><b>{st.week ?? "—"}{st.week !== null ? " %" : ""}</b></div>
      <div><span class="small muted">Last 30 days</span><b>{st.month ?? "—"}{st.month !== null ? " %" : ""}</b></div>
      <div><span class="small muted">Last year</span><b>{st.year ?? "—"}{st.year !== null ? " %" : ""}</b></div>
      <div><span class="small muted">Longest streak</span><b>{st.longest} days</b></div>
    </div>
    {#if st.bestDay}<p class="small">Best day: <b>{st.bestDay}</b></p>{/if}
    <div class="row month-head">
      <button class="icon-btn" aria-label="Previous month" onclick={() => shiftMonth(-1)}>‹</button>
      <b class="spacer month-name">{parseDateId(statsMonth + "-01").toLocaleDateString(isJalali() ? "fa-IR-u-ca-persian" : undefined, { month: "long", year: "numeric" })}</b>
      <button class="icon-btn" aria-label="Next month" disabled={statsMonth >= clock.today.slice(0, 7)} onclick={() => shiftMonth(1)}>›</button>
    </div>
    <div class="month">
      {#each Array.from({ length: 7 }, (_, i) => (start + i) % 7) as d}<span class="small muted wd">{new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: "narrow" })}</span>{/each}
      {#each monthCells as c}
        {#if c === null}<span></span>
        {:else}<span class={["mday", c.s === true ? "done" : c.s === false ? "missed" : "off"]}>{Number(c.id.slice(8))}</span>{/if}
      {/each}
    </div>
  {/if}
</Dialog>

<Dialog bind:open={areaOpen} title={areaFrom === null ? "New area" : "Rename area"} confirmText={areaFrom === null ? "Add" : "Save"} confirmEnabled={!!areaName.trim() && !areaClash} onconfirm={saveArea} width={380}>
  <label class="field-label" for="area-name">Name</label>
  <input id="area-name" class="field" bind:value={areaName} dir="auto" placeholder="e.g. Study, Health, Family" />
  {#if areaClash}<p class="error-text">You already have this area</p>{/if}
  {#if areaFrom !== null}<p class="small muted">Habits in “{areaFrom}” move to the new name.</p>{/if}
</Dialog>

<GlyphPicker bind:open={emojiOpen} value={f.emoji} onpick={(e) => (f.emoji = e)} title="Habit Icon" />

<Dialog
  bind:open={deleteOpen}
  title="Delete habit?"
  confirmText="Delete"
  destructive
  onconfirm={async () => {
    const h = toDelete;
    deleteOpen = false;
    if (!h) return;
    const undo = await deleteHabit(h);
    snackbar.undo(`Deleted “${h.name}”`, undo);
  }}>
  <p>"{toDelete?.name}" and all its history and streaks will be deleted. Archive keeps them instead.</p>
</Dialog>

<Dialog open={askTick !== null} onclose={() => (askTick = null)} title={askTick?.done ? "Tick an older day?" : "Untick an older day?"} confirmText={askTick?.done ? "Tick it" : "Untick it"}
  onconfirm={async () => { const a = askTick!; askTick = null; await setCheck(a.h.id, a.id, a.done); }}>
  <p>{askTick?.done ? "Mark" : "Unmark"} “{askTick?.h.name}” for {askTick ? homeDateLabel(askTick.id) : ""}? Its streak counts it right away.</p>
</Dialog>

<style>
  .stat-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .stat-grid div {
    display: flex;
    flex-direction: column;
    padding: 8px 10px;
    border-radius: 12px;
    background: var(--surface-container-high);
  }
  .month-head {
    align-items: center;
    margin-top: 10px;
  }
  .month-name {
    text-align: center;
  }
  .month {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
    text-align: center;
  }
  .mday {
    position: relative;
    padding: 6px 0;
    border-radius: 8px;
    font-size: 0.85rem;
  }
  .mday.done {
    background: var(--primary);
    color: var(--on-primary);
  }
  .mday.missed {
    background: var(--surface-container-highest);
  }
  .mday.off {
    color: var(--on-surface-variant);
    opacity: 0.6;
  }
  .habits {
    padding: 24px 32px 48px;
  }
  header {
    display: flex;
    align-items: center;
    margin-bottom: 8px;
  }
  h1 {
    flex: 1;
    font-size: 1.7rem;
    font-weight: 700;
  }
  .week {
    margin: 0 0 16px;
  }
  .grid {
    display: grid;
    /* A card is never wider than the window allows (no sideways scrolling at the smallest size) */
    grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
    gap: 16px;
    margin-bottom: 16px;
  }
  .card {
    background: var(--surface-container);
    border-radius: 20px;
    padding: 16px;
  }
  .top {
    gap: 4px;
  }
  .open {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .open:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .emoji-pick {
    font-size: 1.3rem;
    text-align: center;
    cursor: pointer;
  }
  .emoji {
    display: flex;
    align-items: center;
  }
  .row-name {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .block {
    display: block;
  }
  .streak {
    margin: 8px 0 4px;
  }
  .link {
    margin: 0 0 4px;
  }
  .heat {
    display: flex;
    gap: 3px;
    margin-top: 8px;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .cell {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    padding: 0;
    border: none;
  }
  button.cell:not(:disabled) {
    cursor: pointer;
  }
  button.cell:not(:disabled):hover {
    outline: 2px solid color-mix(in srgb, var(--primary) 60%, transparent);
  }
  .cell.today {
    box-shadow: 0 0 0 2px var(--surface-container), 0 0 0 3px var(--primary);
  }
  .mlabel,
  .dlabel {
    height: 14px;
    font-size: 9px;
    line-height: 14px;
    color: var(--on-surface-variant);
    white-space: nowrap;
  }
  .mlabel {
    width: 14px;
    overflow: visible;
  }
  .col.days {
    margin-inline-end: 2px;
  }
  .cell.done {
    background: var(--primary);
  }
  .cell.missed {
    background: color-mix(in srgb, var(--on-surface) 16%, transparent);
  }
  .cell.off {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .arch {
    gap: 4px;
    padding: 8px 8px 8px 16px;
  }
  .names {
    gap: 8px;
    align-items: flex-end;
  }
  .icon-field {
    width: 80px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 4px;
  }
  /* Areas: one line that scrolls sideways when there are many; the + stays at the end */
  .area-row {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin-bottom: 4px;
  }
  .chips.line {
    flex: 1;
    min-width: 0;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
    padding-bottom: 4px;
    margin-bottom: 0;
  }
  .chips.line > :global(*) {
    flex: none;
  }
  .add-area {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    border: 1px dashed var(--outline-variant);
    color: var(--on-surface-variant);
  }
  .day-sep {
    width: 1px;
    height: 20px;
    background: var(--outline-variant);
    margin: 0 2px;
  }
  .chip.day {
    min-width: 44px;
    justify-content: center;
  }
  :global(.chip.auto-pick) {
    gap: 4px;
    padding: 0 6px 0 12px;
    margin-bottom: 4px;
  }
  .tick {
    display: inline-flex;
    width: 18px;
    color: var(--primary);
  }
</style>
