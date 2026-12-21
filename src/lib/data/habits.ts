// Habits (port of HabitEntities.kt, HabitMath.kt and StreakCalculator)
import { addDays, logicalDateId, parseDateId } from "../dates.svelte";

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

