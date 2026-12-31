<script lang="ts">
  // Everything for today in one list, by part of the day: habits, supplements, skincare, due tasks, fasting.
  import { clock, formatClock, shortDateLabel } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import { habitsToday } from "../data/habits";
  import { isMine, occurrencesBetween, ownBirthdayOn, turns } from "../data/birthdays";
  import UiIcon from "../ui/UiIcon.svelte";
  import { LINK_LABELS, linkOf } from "../data/links";
  import { decodeList, save, remove } from "../data/live.svelte";
  import { productNames, roster, routineSlot, setRoutineDone, stepId, supplementScheduled, toggleSupplement } from "../data/routines";
  import { setStatus, toggleDone, visibleToday, type Task } from "../data/tasks";
  import Card from "../ui/Card.svelte";
  import CheckRow from "../ui/CheckRow.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { home } from "./homeData.svelte";
  import { habitItems } from "./itemMenus";
  import { deleteItem, restoreItem, toggleActive } from "../data/supplements";
  import { deleteTask, restoreTask } from "../data/tasks";
  import type { MenuItem } from "../ui/rightClick.svelte";
  import SupplementDialogs from "../health/SupplementDialogs.svelte";
  import SkincareEditor from "../health/SkincareEditor.svelte";
  import TaskEditor from "./TaskEditor.svelte";

  let suppDialogs: SupplementDialogs;
  let skincare: SkincareEditor;
  let taskOpen = $state(false);
  let task = $state<Task | null>(null);

  type Slot = "Morning" | "Afternoon" | "Evening" | "Anytime";
  const SLOTS: Slot[] = ["Morning", "Afternoon", "Evening", "Anytime"];
  interface Item {
    key: string;
    slot: Slot;
    emoji: string;
    title: string;
    /** A habit that completes itself */
    auto?: boolean;
    subtitle: string;
    done: boolean;
    toggle?: () => void;
    menu?: () => (MenuItem | false)[];
    hint?: string;
  }

  const slotFor = (t: string): Slot =>
    t === "Morning" ? "Morning" : t === "Afternoon" ? "Afternoon" : t === "Evening" || t === "Before Bed" ? "Evening" : "Anytime";

  async function toggleHabit(habitId: number, done: boolean) {
    if (done) await remove("habit_checks", { habitId, dateId: clock.today });
    else await save("habit_checks", { habitId, dateId: clock.today });
  }
  async function tickTask(t: Task) {
    const saved = await toggleDone(t);
    if (!t.isCompleted) snackbar.undo(`“${t.title}” done`, () => setStatus(saved, t.status));
  }

  // Due today and the most recent overdue ones; a long backlog is one line (it's all in Tasks & Deadlines)
  const MAX_TASKS = 8;
  const dueTasks = $derived.by(() => {
    const today = clock.today;
    const due = home.tasks.filter((t) => t.targetDate && t.targetDate <= today && visibleToday(t));
    const dueToday = due.filter((t) => t.targetDate === today);
    const overdue = due.filter((t) => t.targetDate < today);
    const open = overdue.filter((t) => !t.isCompleted).sort((a, b) => b.targetDate.localeCompare(a.targetDate));
    const shown = [...dueToday, ...open.slice(0, Math.max(0, MAX_TASKS - dueToday.length)), ...overdue.filter((t) => t.isCompleted)];
    return { shown, more: due.length - shown.length };
  });

  const items = $derived.by(() => {
    const today = clock.today;
    const rec = home.record;
    const out: Item[] = [];
    for (const h of habitsToday(home.habits, home.checks, today)) {
      out.push({
        key: `habit-${h.habit.id}`, slot: slotFor(h.habit.timeOfDay), emoji: h.habit.emoji, title: h.habit.name,
        subtitle: h.streak.current > 0 ? `🔥 ${h.streak.current}` : "",
        auto: !!linkOf(h.habit.id),
        done: h.done, toggle: () => toggleHabit(h.habit.id, h.done),
        menu: () => habitItems(h.habit, h.done, () => toggleHabit(h.habit.id, h.done)),
        hint: linkOf(h.habit.id) ? LINK_LABELS[linkOf(h.habit.id)!] : undefined,
      });
    }
    const supps = decodeList(rec.completedSupplementsJson);
    for (const s of roster().filter((s) => supplementScheduled(s, today))) {
      out.push({
        key: `supp-${s.id}`, slot: slotFor(s.timeOfUse), emoji: "ui:pill", title: s.name, subtitle: s.dosage,
        done: supps.includes(s.id), toggle: () => toggleSupplement(s.id),
        menu: () => [
          { label: supps.includes(s.id) ? "Mark not taken" : "Mark taken", run: () => toggleSupplement(s.id) },
          { label: "Edit", run: () => suppDialogs.openEditor(s) },
          { label: "Pause (keep in stack)", run: () => toggleActive(s) },
          { label: "Delete", danger: true, run: async () => { const taken = await deleteItem(s.id); snackbar.undo(`Removed ${s.name}`, () => restoreItem(s, taken)); } },
        ],
      });
    }
    const routinesDone = decodeList(rec.completedSkincareRoutinesJson);
    const steps = new Set(decodeList(rec.completedSkincareStepsJson));
    for (const r of home.routines) {
      const products = productNames(r.productsJson);
      const doneCount = products.filter((p) => steps.has(stepId(r.name, p))).length;
      const done = products.length ? doneCount === products.length : routinesDone.includes(r.name);
      out.push({
        key: `skin-${r.id}`, slot: routineSlot(r.name), emoji: "ui:lotion-outline", title: r.name,
        subtitle: products.length ? `${doneCount}/${products.length} steps` : "", done,
        toggle: () => setRoutineDone(r.name, products, !done),
        menu: () => [
          { label: done ? "Mark not done" : "Mark done", run: () => setRoutineDone(r.name, products, !done) },
          { label: "Edit routine", run: () => skincare.openEditor(r) },
          { label: "Delete routine", danger: true, run: () => skincare.confirmDelete(r) },
        ],
      });
    }
    for (const t of dueTasks.shown) {
      out.push({
        key: `task-${t.id}`, slot: "Anytime", emoji: "ui:pin-outline", title: t.title,
        subtitle: t.targetDate < today ? `Overdue · ${shortDateLabel(t.targetDate)}` : "Due today", done: t.isCompleted,
        toggle: () => tickTask(t),
        menu: () => [
          { label: t.isCompleted ? "Mark not done" : "Mark done", run: () => tickTask(t) },
          { label: "Edit", run: () => { task = t; taskOpen = true; } },
          { label: "Delete", danger: true, run: async () => { await deleteTask(t); snackbar.undo(`Deleted “${t.title}”`, () => restoreTask(t)); } },
        ],
      });
    }
    const start = prefs.int("fasting_start_time", 0);
    if (prefs.bool("is_fasting") && start > 0) {
      const goal = prefs.int("fasting_goal_hours", 16);
      const end = start + goal * 3_600_000;
      out.push({ key: "fasting", slot: "Anytime", emoji: "ui:timer-sand", title: "Fasting", subtitle: `${goal}h goal · ends ${formatClock(end)}`, done: clock.now >= end });
    }
    return out;
  });

  const done = $derived(items.filter((i) => i.done).length);
  /** Overdue tasks left out of the list */
  const overdueMore = $derived(dueTasks.more);
  // Today's birthdays, shown above the list (nothing to tick)
  const birthdays = $derived((occurrencesBetween(home.birthdays, clock.today, clock.today).get(clock.today) ?? []).filter((b) => !isMine(b, home.birthdays)));
  const mine = $derived(ownBirthdayOn(home.birthdays, clock.today));
  // The part of the day we're in is highlighted; finished parts fold up
  const currentSlot = $derived<Slot>(clock.hour >= 5 && clock.hour < 12 ? "Morning" : clock.hour >= 12 && clock.hour < 18 ? "Afternoon" : "Evening");
  let opened = $state<Record<string, boolean>>({});
</script>

<Card title="Today">
  {#snippet action()}
    <span class="muted small">{done} of {items.length} done</span>
  {/snippet}
  {#if mine}
    <p class="my-day"><UiIcon name="party-popper" size={22} /><span><b>Happy birthday!</b>{#if mine.turns}{` You turn ${mine.turns} today.`}{/if}</span></p>
  {/if}
  {#if birthdays.length}
    <p class="bday">{#each birthdays as b, i (b.id)}{#if i} · {/if}<UiIcon name="cake-variant-outline" size={16} /> <span dir="auto">{b.name}</span>{#if turns(b, clock.today)}{` turns ${turns(b, clock.today)}`}{/if}{/each}</p>
  {/if}
  {#if items.length === 0}
    <p class="muted">Nothing scheduled for today. Add habits, supplements or skincare routines and they show up here.</p>
  {:else}
    <div class="progress" aria-hidden="true"><span style:width="{(done / items.length) * 100}%"></span></div>
    {#each SLOTS as slot}
      {@const rows = items.filter((i) => i.slot === slot)}
      {#if rows.length}
        {@const allDone = rows.every((r) => r.done)}
        {@const show = opened[slot] ?? !(allDone && slot !== currentSlot)}
        <button class={["slot", { current: slot === currentSlot }]} aria-expanded={show} onclick={() => (opened[slot] = !show)}>
          <span>{slot}</span>
          <span class="muted small">{rows.filter((r) => r.done).length}/{rows.length}</span>
        </button>
        {#if show}
          {#each rows as r (r.key)}
            <CheckRow
              emoji={r.emoji}
              title={r.title}
              subtitle={r.subtitle}
              auto={r.auto}
              done={r.done}
              hint={r.hint}
              menu={r.menu}
              ontoggle={() => {
                // Keep this part open while working in it, even once everything is ticked
                opened[slot] = true;
                r.toggle?.();
              }} />
          {/each}
          {#if slot === "Anytime" && overdueMore > 0}
            <p class="muted small more">+ {overdueMore} more overdue {overdueMore === 1 ? "task" : "tasks"} in Tasks &amp; Deadlines</p>
          {/if}
        {/if}
      {/if}
    {/each}
  {/if}
</Card>

<SupplementDialogs bind:this={suppDialogs} />
<SkincareEditor bind:this={skincare} />
<TaskEditor bind:open={taskOpen} {task} />

<style>
  .progress {
    margin-bottom: 8px;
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
    margin: 0 0 10px;
    color: var(--primary);
    font-weight: 600;
  }
  .slot {
    display: flex;
    justify-content: space-between;
    width: 100%;
    margin-top: 10px;
    padding: 4px 8px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--on-surface-variant);
    font-weight: 600;
    font-size: 0.85rem;
  }
  .more {
    margin: 4px 8px;
  }
  .slot.current {
    color: var(--primary);
  }
</style>
