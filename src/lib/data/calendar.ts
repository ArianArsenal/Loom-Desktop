// Calendar (port of CalendarViewModel.kt): the visible month in either calendar, each day's activity
// for the heat map, the month overview, and a day's tasks.
import { addDays, dayStartMillis, logicalDateId, parseDateId } from "../dates.svelte";
import { fromGregorian, monthLength, monthNames as jalaliMonths, persianDigits, toGregorian } from "../jalali";
import { decodeList } from "./live.svelte";
import type { DailyRecord } from "./records";
import type { Task } from "./tasks";
import { doneSets, type Exercise } from "./workouts";

export interface VisibleMonth {
  from: string;
  to: string;
  title: string;
  isJalali: boolean;
}

/** The month `offset` months from today's, in the active calendar (a Jalali month spans two Gregorian ones). */
export function visibleMonth(today: string, offset: number, jalali: boolean): VisibleMonth {
  if (!jalali) {
    const d = parseDateId(today);
    const first = new Date(d.getFullYear(), d.getMonth() + offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const id = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    return { from: id(first), to: id(last), title: first.toLocaleDateString(undefined, { month: "long", year: "numeric" }), isJalali: false };
  }
  const now = fromGregorian(today);
  const index = now.year * 12 + (now.month - 1) + offset;
  const year = Math.floor(index / 12);
  const month = (((index % 12) + 12) % 12) + 1;
  return {
    from: toGregorian(year, month, 1),
    to: toGregorian(year, month, monthLength(year, month)),
    title: `${jalaliMonths[month - 1]} ${persianDigits(String(year))}`,
    isJalali: true,
  };
}

/** How many months `date` is from `today`'s month, in the active calendar. */
export function monthOffsetOf(today: string, date: string, jalali: boolean): number {
  if (!jalali) {
    const [a, b] = [parseDateId(today), parseDateId(date)];
    return b.getFullYear() * 12 + b.getMonth() - (a.getFullYear() * 12 + a.getMonth());
  }
  const [a, b] = [fromGregorian(today), fromGregorian(date)];
  return b.year * 12 + b.month - (a.year * 12 + a.month);
}

export const dayLabel = (id: string, jalali: boolean) => (jalali ? persianDigits(String(fromGregorian(id).day)) : String(parseDateId(id).getDate()));

/** Every day of the month, as dateIds. */
export function daysOf(m: VisibleMonth): string[] {
  const out: string[] = [];
  for (let d = m.from; d <= m.to; d = addDays(d, 1)) out.push(d);
  return out;
}

const hasItems = (json: string | null | undefined) => decodeList(json).length > 0;
/** The logical day a task belongs to: the day it was finished, or its due date. */
const taskDay = (t: Task) => (t.isCompleted && t.completionDateMillis > 0 ? logicalDateId(t.completionDateMillis) : t.targetDate);

/** How many kinds of things were logged on each day (0–8), for the heat-map shading. */
export function activity(m: VisibleMonth, records: DailyRecord[], exercises: Exercise[], tasks: Task[], journalDays: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const bump = (id: string, by = 1) => by > 0 && out.set(id, (out.get(id) ?? 0) + by);
  const inMonth = (id: string) => id >= m.from && id <= m.to;
  new Set(journalDays.filter(inMonth)).forEach((d) => bump(d));
  for (const r of records.filter((r) => inMonth(r.dateId))) {
    const food = r.calories > 0 || r.protein > 0 || r.carbs > 0 || r.fats > 0 || hasItems(r.consumedFoodsJson);
    const skin = hasItems(r.completedSkincareRoutinesJson) || hasItems(r.completedSkincareStepsJson);
    bump(r.dateId, [food, r.waterIntakeMl > 0, skin, hasItems(r.completedSupplementsJson)].filter(Boolean).length);
  }
  new Set(exercises.filter((e) => inMonth(e.dateId) && doneSets(e).length > 0).map((e) => e.dateId)).forEach((d) => bump(d));
  for (const t of tasks) if (inMonth(taskDay(t))) bump(taskDay(t));
  return out;
}

export interface MonthOverview {
  averageSleep: number;
  workoutDays: number;
  averageCalories: number;
  tasksCompleted: number;
  totalTasks: number;
}

export function overview(m: VisibleMonth, records: DailyRecord[], exercises: Exercise[], tasks: Task[], today = ""): MonthOverview {
  const inMonth = (id: string) => id >= m.from && id <= m.to;
  const recs = records.filter((r) => inMonth(r.dateId));
  const sleep = recs.filter((r) => r.sleepHours > 0);
  // Today's calories aren't finished yet: the average counts whole days only
  const cals = recs.filter((r) => r.calories > 0 && r.dateId !== today);
  const monthTasks = tasks.filter((t) => inMonth(t.targetDate) || (t.isCompleted && t.completionDateMillis > 0 && inMonth(logicalDateId(t.completionDateMillis))));
  return {
    averageSleep: sleep.length ? sleep.reduce((a, r) => a + r.sleepHours, 0) / sleep.length : 0,
    workoutDays: new Set(exercises.filter((e) => inMonth(e.dateId) && doneSets(e).length > 0).map((e) => e.dateId)).size,
    averageCalories: cals.length ? Math.trunc(cals.reduce((a, r) => a + r.calories, 0) / cals.length) : 0,
    tasksCompleted: monthTasks.filter((t) => t.isCompleted).length,
    totalTasks: monthTasks.length,
  };
}

/** A day's tasks: due that day, or finished that day; open ones first, then by priority. */
export function tasksOfDay(tasks: Task[], dateId: string): Task[] {
  const start = dayStartMillis(dateId);
  const end = dayStartMillis(addDays(dateId, 1));
  return tasks
    .filter((t) => (t.isCompleted && t.completionDateMillis > 0 ? t.completionDateMillis >= start && t.completionDateMillis < end : t.targetDate === dateId))
    .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted) || b.priority - a.priority);
}
