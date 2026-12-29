// Habits (port of HabitEntities.kt, HabitMath.kt and StreakCalculator)
import { db } from "../api";
import { addDays, logicalDateId, parseDateId } from "../dates.svelte";
import { prefs } from "../prefs.svelte";
import { list, remove, save, versions } from "./live.svelte";

export interface Habit {
  id: number;
  name: string;
  emoji: string;
  area: string;
  timeOfDay: string;
  daysOfWeek: string; // "SAT,MON,…"; empty = every day
  orderIndex: number;
  archived: boolean;
  createdAt: number;
}
export interface HabitCheck {
  habitId: number;
  dateId: string;
}
export interface Streak {
  current: number;
  best: number;
}

export const AREAS = ["Sleep", "Body", "Work", "Mind"];
/** The areas to pick from: your own list (add, rename and delete them in the habit editor), at first the
 * four above. Areas only some habit still uses (e.g. from the phone) are offered too. */
export function habitAreas(all: Habit[] = []): string[] {
  const mine = prefs.json<string[]>("habit_areas", AREAS);
  return [...mine, ...new Set(all.map((h) => h.area).filter((a) => a && !mine.includes(a)))];
}
export const setHabitAreas = (areas: string[]) => prefs.setJson("habit_areas", areas);
/** Renames an area in the list and on every habit in it; returns how to undo it. */
export async function renameArea(from: string, to: string, all: Habit[]): Promise<() => Promise<void>> {
  const before = prefs.json<string[]>("habit_areas", AREAS);
  await setHabitAreas(before.includes(from) ? before.map((a) => (a === from ? to : a)) : [...before, to]);
  const moved = all.filter((h) => h.area === from);
  if (moved.length) {
    await db.upsertMany("habits", moved.map((h) => ({ ...h, area: to })));
    versions.bump("habits");
  }
  return async () => {
    await setHabitAreas(before);
    if (moved.length) {
      await db.upsertMany("habits", moved);
      versions.bump("habits");
    }
  };
}
/** Takes an area off the list and off its habits (they keep everything else); returns how to undo it. */
export async function deleteArea(name: string, all: Habit[]): Promise<() => Promise<void>> {
  const before = prefs.json<string[]>("habit_areas", AREAS);
  await setHabitAreas(before.filter((a) => a !== name));
  const had = all.filter((h) => h.area === name);
  if (had.length) {
    await db.upsertMany("habits", had.map((h) => ({ ...h, area: "" })));
    versions.bump("habits");
  }
  return async () => {
    await setHabitAreas(before);
    if (had.length) {
      await db.upsertMany("habits", had);
      versions.bump("habits");
    }
  };
}
/** A new habit's icon: a star (a green tick looked already done next to the tick circle) */
/** A new habit starts with a gold star (from the icon pack) */
export const DEFAULT_HABIT_ICON = "mdi:star|#E5A50A";
export const TIMES = ["Morning", "Afternoon", "Evening", "Anytime"];
export const DAY_CODES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export const dayCode = (id: string) => DAY_CODES[parseDateId(id).getDay()];

export const isScheduledOn = (h: Habit, id: string) =>
  !h.daysOfWeek.trim() || h.daysOfWeek.split(",").some((d) => d.trim().toUpperCase() === dayCode(id));

/** First logical day the habit counts for (days before it existed are not "missed"). */
export const startDate = (h: Habit) => logicalDateId(h.createdAt);

export function status(h: Habit, id: string, checked: Set<string>): boolean | null {
  if (id < startDate(h)) return null;
  if (!isScheduledOn(h, id)) return null;
  return checked.has(id);
}

/** Today not done yet doesn't break the current streak (it counts up to yesterday until the day ends). */
export function computeStreak(statusOf: (id: string) => boolean | null, from: string, today: string): Streak {
  let best = 0;
  let run = 0;
  for (let day = from; day <= today; day = addDays(day, 1)) {
    const s = statusOf(day);
    if (s === true) best = Math.max(best, ++run);
    else if (s === false && day !== today) run = 0;
  }
  return { current: run, best };
}

export const habitStreak = (h: Habit, checked: Set<string>, today: string) => {
  const from = [startDate(h), addDays(today, -365)].sort().at(-1)!;
  return computeStreak((d) => status(h, d, checked), from, today);
};

export const timeRank = (t: string) => {
  const i = TIMES.indexOf(t);
  return i < 0 ? TIMES.length : i;
};

export function checksByHabit(checks: HabitCheck[]): Map<number, Set<string>> {
  const m = new Map<number, Set<string>>();
  for (const c of checks) {
    if (!m.has(c.habitId)) m.set(c.habitId, new Set());
    m.get(c.habitId)!.add(c.dateId);
  }
  return m;
}

export interface HabitToday {
  habit: Habit;
  done: boolean;
  streak: Streak;
}

export function habitsToday(habits: Habit[], checks: Map<number, Set<string>>, today: string): HabitToday[] {
  return habits
    .filter((h) => !h.archived && isScheduledOn(h, today))
    .sort((a, b) => timeRank(a.timeOfDay) - timeRank(b.timeOfDay) || a.orderIndex - b.orderIndex)
    .map((h) => {
      const c = checks.get(h.id) ?? new Set<string>();
      return { habit: h, done: c.has(today), streak: habitStreak(h, c, today) };
    });
}

/** One day of the week strip: habits done out of those scheduled. */
export function dayProgress(habits: Habit[], checks: Map<number, Set<string>>, id: string) {
  const statuses = habits.filter((h) => !h.archived).map((h) => status(h, id, checks.get(h.id) ?? new Set()));
  const counted = statuses.filter((s) => s !== null);
  return { done: counted.filter(Boolean).length, total: counted.length };
}


// ---- The Habits page (port of HabitMath.stats and HabitsViewModel's actions)

export const HISTORY_DAYS = 84; // 12 weeks

export interface HabitStats {
  habit: Habit;
  streak: Streak;
  /** The last 84 days, oldest first: true done, false missed, null not scheduled */
  history: (boolean | null)[];
  doneThisWeek: number;
  scheduledThisWeek: number;
}

/** `weekStart`: 0 = Sunday … 6 = Saturday (the "week starts on" setting). */
export function habitStats(h: Habit, checked: Set<string>, today: string, weekStart: number): HabitStats {
  const history = Array.from({ length: HISTORY_DAYS }, (_, i) => status(h, addDays(today, i - (HISTORY_DAYS - 1)), checked));
  const back = (parseDateId(today).getDay() - weekStart + 7) % 7;
  const week = Array.from({ length: back + 1 }, (_, i) => status(h, addDays(today, i - back), checked));
  return {
    habit: h,
    streak: habitStreak(h, checked, today),
    history,
    doneThisWeek: week.filter((s) => s === true).length,
    scheduledThisWeek: week.filter((s) => s !== null).length,
  };
}

/** "Every day", or the chosen days as "Mon Wed Fri". */
export const daysText = (h: Habit) =>
  h.daysOfWeek.trim() ? h.daysOfWeek.split(",").map((d) => d.trim()).filter(Boolean).map((d) => d[0] + d.slice(1).toLowerCase()).join(" ") : "Every day";

/** The order a habit moved up (-1) or down (+1) among the active ones; null when it can't move. */
export function moved(habits: Habit[], id: number, by: number): Habit[] | null {
  const active = habits.filter((h) => !h.archived).sort((a, b) => a.orderIndex - b.orderIndex);
  const i = active.findIndex((h) => h.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= active.length) return null;
  [active[i], active[j]] = [active[j], active[i]];
  return active.map((h, k) => ({ ...h, orderIndex: k }));
}

export async function saveHabit(h: Habit, all: Habit[]): Promise<Habit> {
  const row = h.id === 0 ? { ...h, orderIndex: Math.max(-1, ...all.map((x) => x.orderIndex)) + 1, createdAt: Date.now() } : h;
  return save<Habit>("habits", { ...row, name: row.name.trim(), emoji: row.emoji.trim() || DEFAULT_HABIT_ICON });
}
export async function reorderHabits(rows: Habit[]) {
  await db.upsertMany("habits", rows);
  versions.bump("habits");
}
/** Deletes the habit, its whole history and its link; returns how to bring it all back (Undo). */
export async function deleteHabit(h: Habit): Promise<() => Promise<void>> {
  const history = await list<HabitCheck>("habit_checks", { eq: { habitId: h.id } });
  const link = prefs.json<Record<string, string>>("habit_links", {})[String(h.id)];
  await remove("habit_checks", { habitId: h.id });
  await remove("habits", { id: h.id });
  const links = prefs.json<Record<string, string>>("habit_links", {});
  if (links[String(h.id)]) {
    delete links[String(h.id)];
    await prefs.setJson("habit_links", links);
  }
  return async () => {
    await save("habits", h);
    if (history.length) await db.upsertMany("habit_checks", history);
    if (link) await prefs.setJson("habit_links", { ...prefs.json<Record<string, string>>("habit_links", {}), [String(h.id)]: link });
    versions.bump("habits", "habit_checks");
  };
}

/** Ticks or unticks a habit on any day (a past day forgotten, from the heat map or Calendar). */
export async function setCheck(habitId: number, dateId: string, done: boolean) {
  if (done) await save("habit_checks", { habitId, dateId });
  else await remove("habit_checks", { habitId, dateId });
}
