// Tasks & Deadlines (port of the phone's HomeViewModel task actions and util/Recurrence.kt)
import { clock, dayStartMillis, addDays, parseDateId, dateIdOf } from "../dates.svelte";
import { decodeList, list, save, remove, uuid } from "./live.svelte";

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

async function spawnNext(task: Task) {
  const current = /^\d{4}-\d{2}-\d{2}$/.test(task.targetDate) ? task.targetDate : clock.today;
  const subtasks = decodeList<SubTask>(task.subtasksJson).map((s) => ({ ...s, isCompleted: false }));
  await save("tasks", {
    ...task, id: 0, targetDate: nextRecurrence(current, task.recurringInterval), isCompleted: false,
    status: "TO DO", completionDateMillis: 0, subtasksJson: JSON.stringify(subtasks),
  });
}

/** Status change; finishing a recurring task creates its next one. */
export async function setStatus(task: Task, status: string) {
  const done = status === "DONE";
  const completion = done ? (task.isCompleted ? task.completionDateMillis : Date.now()) : 0;
  if (done && !task.isCompleted && task.isRecurring && task.recurringInterval !== "NONE") {
    await spawnNext(task);
    return save<Task>("tasks", { ...task, status, isCompleted: true, isRecurring: false, completionDateMillis: completion });
  }
  return save<Task>("tasks", { ...task, status, isCompleted: done, completionDateMillis: completion });
}

export const toggleDone = (task: Task) => setStatus(task, task.isCompleted ? "TO DO" : "DONE");

/** Saves the editor; marking a recurring task done there still spawns the next one. */
export async function saveEdited(previous: Task | null, edited: Task) {
  if (previous && edited.isCompleted && !previous.isCompleted && edited.isRecurring && edited.recurringInterval !== "NONE") {
    await spawnNext(edited);
    return save<Task>("tasks", { ...edited, isRecurring: false });
  }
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
