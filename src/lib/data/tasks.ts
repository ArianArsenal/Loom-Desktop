// Tasks & Deadlines (port of the phone's HomeViewModel task actions and util/Recurrence.kt)
import { clock, dayStartMillis, addDays, parseDateId, dateIdOf } from "../dates.svelte";
import { decodeList, list, save, remove, uuid } from "./live.svelte";
import { laptop } from "../prefs.svelte";

export interface Task {
  id: number;
  title: string;
  description: string;
  targetDate: string;
  isCompleted: boolean;
  status: string; // "TO DO" | "IN PROGRESS" | "DONE"
  priority: number; // 1–5
  tagsJson: string;
  sectionId: number;
  subtasksJson: string;
  isRecurring: boolean;
  recurringInterval: string; // "NONE" or "<n> DAYS|WEEKS|MONTHS[ 1,3,5]"
  completionDateMillis: number;
}
export interface TaskSection {
  id: number;
  name: string;
  orderIndex: number;
}
export interface SubTask {
  id: string;
  title: string;
  isCompleted: boolean;
}

export const STATUSES = ["TO DO", "IN PROGRESS", "DONE"];

export const newTask = (p: Partial<Task> = {}): Task => ({
  id: 0, title: "", description: "", targetDate: "", isCompleted: false, status: "TO DO", priority: 3,
  tagsJson: "[]", sectionId: 0, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE",
  completionDateMillis: 0, ...p,
});

/** ISO weekdays (1 = Monday … 7 = Sunday) of a weekly interval like "1 WEEKS 1,3,5". */
export const recurrenceWeekdays = (interval: string) =>
  (interval.trim().split(" ")[2] ?? "")
    .split(",")
    .map((d) => parseInt(d.trim()))
    .filter((d) => d >= 1 && d <= 7);

/** Next due date of a recurring task. */
export function nextRecurrence(current: string, interval: string): string {
  const parts = interval.trim().split(" ");
  const amount = Math.max(1, parseInt(parts[0]) || 1);
  if (parts[1] === "WEEKS") {
    const days = [...new Set(recurrenceWeekdays(interval))].sort((a, b) => a - b);
    if (!days.length) return addDays(current, 7 * amount);
    const today = ((parseDateId(current).getDay() + 6) % 7) + 1; // ISO
    const later = days.find((d) => d > today);
    if (later) return addDays(current, later - today);
    return addDays(addDays(current, -(today - 1)), 7 * amount + days[0] - 1);
  }
  if (parts[1] === "MONTHS") {
    const d = parseDateId(current);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + amount);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return dateIdOf(d);
  }
  return addDays(current, amount); // "DAYS", and "DAILY" from an old default
}

export const sectionsList = () => list<TaskSection>("task_sections", { order: "orderIndex" });
export const allTasks = () => list<Task>("tasks");

// ---- Extra repeat rules (laptop only, kept per task id; the phone keeps the plain interval)
export interface RepeatRule {
  /** "2nd Monday" of the month: [which (1–4, 5 = last), ISO weekday 1–7] */
  nth?: [number, number];
  /** The next one counts from the day it's finished, not from its deadline */
  after?: boolean;
  /** No more repeats after this day */
  until?: string;
}
export const repeatRules = () => laptop.json<Record<string, RepeatRule>>("task_rules", {});
export const ruleOf = (id: number) => repeatRules()[String(id)] ?? null;
export async function setRule(id: number, rule: RepeatRule | null) {
  const all = { ...repeatRules() };
  if (rule && (rule.nth || rule.after || rule.until)) all[String(id)] = rule;
  else delete all[String(id)];
  await laptop.setJson("task_rules", all);
}
/** The nth ISO weekday of a month ("YYYY-MM"), 5 = the last one */
export function nthWeekday(year: number, month: number, n: number, iso: number): string {
  const jsDay = iso % 7;
  if (n >= 5) {
    const last = new Date(year, month + 1, 0);
    last.setDate(last.getDate() - ((last.getDay() - jsDay + 7) % 7));
    return dateIdOf(last);
  }
  const d = new Date(year, month, 1);
  d.setDate(1 + ((jsDay - d.getDay() + 7) % 7) + 7 * (n - 1));
  return dateIdOf(d);
}
/** The next due day with a task's extra rule applied (null = the repeats are over) */
export function nextWithRule(task: Task, rule: RepeatRule | null, today = clock.today): string | null {
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(task.targetDate);
  const from = rule?.after || !dated ? today : task.targetDate;
  let next: string;
  if (rule?.nth) {
    const parts = task.recurringInterval.trim().split(" ");
    const months = parts[1] === "MONTHS" ? Math.max(1, parseInt(parts[0]) || 1) : 1;
    const d = parseDateId(from);
    next = nthWeekday(d.getFullYear(), d.getMonth() + months, rule.nth[0], rule.nth[1]);
  } else next = nextRecurrence(from, task.recurringInterval);
  return rule?.until && next > rule.until ? null : next;
}

async function spawnNext(task: Task) {
  const rule = ruleOf(task.id);
  const next = nextWithRule(task, rule);
  if (!next) return; // past the end date: no more repeats
  const subtasks = decodeList<SubTask>(task.subtasksJson).map((s) => ({ ...s, isCompleted: false }));
  const row = await save<Task>("tasks", {
    ...task, id: 0, targetDate: next, isCompleted: false,
    status: "TO DO", completionDateMillis: 0, subtasksJson: JSON.stringify(subtasks),
  });
  // The next copy follows the same rule
  if (rule) await setRule(row.id, rule);
}

/**
 * A finished recurring task made its next copy and stopped repeating itself. Opening it again (Undo,
 * "Mark not done") takes that copy back, if nothing was done with it yet, and it repeats again.
 * Returns whether it should repeat again.
 */
async function takeBackNext(task: Task): Promise<boolean> {
  if (!task.isCompleted || task.isRecurring || task.recurringInterval === "NONE") return false;
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(task.targetDate);
  // With an extra rule the next date isn't the plain interval's: match the newest copy instead
  const expected = dated && !ruleOf(task.id) ? nextRecurrence(task.targetDate, task.recurringInterval) : null;
  const copies = (await list<Task>("tasks", { eq: { isCompleted: false } })).filter(
    (t) => t.id > task.id && t.isRecurring && t.title === task.title && t.sectionId === task.sectionId && t.recurringInterval === task.recurringInterval &&
      (!expected || t.targetDate === expected),
  );
  const copy = copies.sort((a, b) => b.id - a.id)[0];
  if (!copy) return false;
  const untouched = copy.status === "TO DO" && decodeList<SubTask>(copy.subtasksJson).every((s) => !s.isCompleted);
  if (untouched) {
    await remove("tasks", { id: copy.id });
    await setRule(copy.id, null);
  }
  // A copy already worked on stays, and carries the repeating on
  return untouched;
}

/** Status change; finishing a recurring task creates its next one (and opening it again takes that back). */
export async function setStatus(task: Task, status: string) {
  const done = status === "DONE";
  const completion = done ? (task.isCompleted ? task.completionDateMillis : Date.now()) : 0;
  if (done && !task.isCompleted && task.isRecurring && task.recurringInterval !== "NONE") {
    await spawnNext(task);
    return save<Task>("tasks", { ...task, status, isCompleted: true, isRecurring: false, completionDateMillis: completion });
  }
  const repeatsAgain = !done && (await takeBackNext(task));
  return save<Task>("tasks", { ...task, status, isCompleted: done, completionDateMillis: completion, ...(repeatsAgain ? { isRecurring: true } : {}) });
}

export const toggleDone = (task: Task) => setStatus(task, task.isCompleted ? "TO DO" : "DONE");

/** Saves the editor; marking a recurring task done there still spawns the next one. */
export async function saveEdited(previous: Task | null, edited: Task) {
  if (previous && edited.isCompleted && !previous.isCompleted && edited.isRecurring && edited.recurringInterval !== "NONE") {
    await spawnNext(edited);
    return save<Task>("tasks", { ...edited, isRecurring: false });
  }
  if (previous && previous.isCompleted && !edited.isCompleted && (await takeBackNext(previous))) return save<Task>("tasks", { ...edited, isRecurring: true });
  return save<Task>("tasks", edited);
}

/** Reads the latest copy first, so quick taps on two subtasks both stick. */
export async function toggleSubtask(taskId: number, subtaskId: string) {
  const [latest] = await list<Task>("tasks", { eq: { id: taskId } });
  if (!latest) return;
  const subs = decodeList<SubTask>(latest.subtasksJson).map((s) => (s.id === subtaskId ? { ...s, isCompleted: !s.isCompleted } : s));
  await save("tasks", { ...latest, subtasksJson: JSON.stringify(subs) });
}

export async function quickAdd(title: string) {
  const [first] = await sectionsList();
  return save<Task>("tasks", newTask({ title: title.trim(), targetDate: clock.today, sectionId: first?.id ?? 1 }));
}

export const deleteTask = (t: Task) => remove("tasks", { id: t.id });
export const restoreTask = (t: Task) => save("tasks", t);

/** Done tasks stay visible for the rest of the day they were completed. */
export const visibleToday = (t: Task) => !t.isCompleted || t.completionDateMillis >= dayStartMillis(clock.today);

/** Open first, then by deadline (undated last) and priority. */
export const taskOrder = (a: Task, b: Task) =>
  Number(a.isCompleted) - Number(b.isCompleted) ||
  (a.targetDate || "9999").localeCompare(b.targetDate || "9999") ||
  b.priority - a.priority;

export const newSubtask = (title: string): SubTask => ({ id: uuid(), title, isCompleted: false });
