<script lang="ts">
  // Habits (the phone's Habits screen): this week's score, each habit's streak and 12-week history,
  // add / edit (including "Ticks itself when…") / reorder / archive, and archived ones to restore or delete.
  import {
    AREAS, checksByHabit, DAY_CODES, daysText, deleteHabit, habitStats, HISTORY_DAYS, moved, reorderHabits, saveHabit, TIMES,
    type Habit, type HabitCheck,
  } from "$lib/data/habits";
  import { habitLinks, LINK_LABELS, setLink, type LinkKind } from "$lib/data/links";
  import { list, versions } from "$lib/data/live.svelte";
  import { addDays, clock, isJalali, persianWeekdayLetters, weekStartDay } from "$lib/dates.svelte";
  import Dialog from "$lib/ui/Dialog.svelte";
  import Icon from "$lib/ui/Icon.svelte";
  import Menu from "$lib/ui/Menu.svelte";
  import GlyphPicker from "$lib/ui/GlyphPicker.svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { untrack } from "svelte";
  import { rightClick } from "$lib/ui/rightClick.svelte";
  import Glyph from "$lib/ui/Glyph.svelte";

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
  function columns(history: (boolean | null)[]) {
    const cells: (boolean | null | "blank")[] = [...Array(lead).fill("blank"), ...history];
    return Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  }

  const move = async (h: Habit, by: number) => {
    const rows = moved(habits, h.id, by);
    if (rows) await reorderHabits(rows);
  };
  const setArchived = (h: Habit, a: boolean) => saveHabit({ ...h, archived: a }, habits);

  // ---- Editor
  let editOpen = $state(false);
  let f = $state<Habit>({ id: 0, name: "", emoji: "✅", area: "Body", timeOfDay: "Anytime", daysOfWeek: "", orderIndex: 0, archived: false, createdAt: 0 });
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
    f = h ? { ...h } : { id: 0, name: "", emoji: "✅", area: AREAS[0], timeOfDay: "Anytime", daysOfWeek: "", orderIndex: 0, archived: false, createdAt: 0 };
    link = h ? (links[String(h.id)] ?? "") : "";
    editOpen = true;
  }
  // Shown from the chosen first day, stored as "SAT,MON,…"
  const weekdays = $derived(Array.from({ length: 7 }, (_, i) => DAY_CODES[(start + i) % 7]));
  const picked = $derived(new Set(f.daysOfWeek.split(",").map((d) => d.trim()).filter(Boolean)));
  function toggleDay(d: string) {
    const next = new Set(picked);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    f.daysOfWeek = weekdays.filter((w) => next.has(w)).join(",");
  }
  const dayName = (code: string) => (isJalali() ? persianWeekdayLetters[DAY_CODES.indexOf(code)] : code[0] + code.slice(1).toLowerCase());
  async function save() {
    if (!f.name.trim()) return;
    // An emoji is kept short; a doodle or icon ("name|#colour") as it is
    const emoji = f.emoji.includes("|") ? f.emoji.trim() : [...f.emoji.trim()].slice(0, 4).join("");
    const saved = await saveHabit({ ...f, emoji }, habits);
    await setLink(saved.id, link || null);
    editOpen = false;
  }

  let toDelete = $state<Habit | null>(null);
  let deleteOpen = $state(false);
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
              <span class="small muted block">{h.area} · {h.timeOfDay} · {daysText(h)}</span>
            </span>
          </button>
          <Menu label="Options for {h.name}">
            {#snippet items(close)}
              <button onclick={() => { close(); openEditor(h); }}>Edit</button>
              <button onclick={() => { close(); move(h, -1); }}>Move up</button>
              <button onclick={() => { close(); move(h, 1); }}>Move down</button>
              <button onclick={() => { close(); setArchived(h, true); }}>Archive</button>
              <button class="danger" onclick={() => { close(); toDelete = h; deleteOpen = true; }}>Delete</button>
            {/snippet}
          </Menu>
        </div>
        <p class="small streak">🔥 {s.streak.current} day streak · best {s.streak.best} · this week {s.doneThisWeek}/{s.scheduledThisWeek}</p>
        {#if links[String(h.id)]}<p class="small muted link">🔗 {LINK_LABELS[links[String(h.id)]]}</p>{/if}
        <div class="heat" role="img" aria-label="Last 12 weeks: {s.history.filter((x) => x === true).length} of {s.history.filter((x) => x !== null).length} scheduled days done">
          {#each columns(s.history) as col}
            <div class="col">
              {#each col as c}<span class={["cell", c === true ? "done" : c === false ? "missed" : c === null ? "off" : "blank"]}></span>{/each}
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
  <div class="chips">
    {#each AREAS as a}<button type="button" class={["chip", { selected: f.area === a }]} onclick={() => (f.area = a)}>{a}</button>{/each}
  </div>
  <span class="field-label">Time of day</span>
  <div class="chips">
    {#each TIMES as t}<button type="button" class={["chip", { selected: f.timeOfDay === t }]} onclick={() => (f.timeOfDay = t)}>{t}</button>{/each}
  </div>
  <span class="field-label">Days (none selected = every day)</span>
  <div class="chips">
    {#each weekdays as d}<button type="button" class={["chip", { selected: picked.has(d) }]} aria-pressed={picked.has(d)} onclick={() => toggleDay(d)}>{dayName(d)}</button>{/each}
  </div>
  <span class="field-label">Ticks itself when…</span>
  <div class="chips">
    {#each [["", "Never (tick by hand)"], ["water", "Water goal reached"], ["skincare", "Skincare routines done"], ["supplements", "Supplements taken"]] as [k, label]}
      <button type="button" class={["chip", { selected: link === k }]} onclick={() => (link = k as LinkKind | "")}>{label}</button>
    {/each}
  </div>
  {#if link}<p class="small muted">{LINK_LABELS[link]}. You can still tick or untick it by hand.</p>{/if}
</Dialog>

<GlyphPicker bind:open={emojiOpen} value={f.emoji} onpick={(e) => (f.emoji = e)} title="Habit Icon" />

<Dialog
  bind:open={deleteOpen}
  title="Delete habit?"
  confirmText="Delete"
  destructive
  onconfirm={async () => {
    if (toDelete) await deleteHabit(toDelete);
    deleteOpen = false;
  }}>
  <p>"{toDelete?.name}" and all its history and streaks will be deleted. Archive keeps them instead.</p>
</Dialog>

<style>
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
    grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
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
    gap: 6px;
    margin-bottom: 4px;
  }
</style>
