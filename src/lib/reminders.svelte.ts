// Task reminders (laptop only): a due time and "remind me" per task, kept in laptop settings by task id.
// While Loom runs (also hidden in the tray) it checks every 30 seconds and shows a Windows notification.
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { list } from "./data/live.svelte";
import { clock } from "./dates.svelte";
import { sortedBirthdays, type Birthday } from "./data/birthdays";
import type { Task } from "./data/tasks";
import { laptop, prefs } from "./prefs.svelte";

export interface Reminder {
  /** "HH:MM" on the task's deadline day ("" = 09:00) */
  time: string;
  /** Minutes before the due time (0 = at the time) */
  before: number;
}
export const REMIND_CHOICES: [number, string][] = [[0, "At the due time"], [15, "15 minutes before"], [60, "1 hour before"], [1440, "1 day before"]];
export const remindersAll = () => laptop.json<Record<string, Reminder>>("task_reminders", {});
export const reminderOf = (id: number) => remindersAll()[String(id)] ?? null;
export async function setReminder(id: number, r: Reminder | null) {
  const all = { ...remindersAll() };
  if (r) all[String(id)] = r;
  else delete all[String(id)];
  await laptop.setJson("task_reminders", all);
}
/** When a task is due (its deadline day at the reminder's time), in ms */
export function dueAt(t: Task, r: Reminder): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.targetDate)) return null;
  const [h, m] = (r.time || "09:00").split(":").map(Number);
  const [y, mo, d] = t.targetDate.split("-").map(Number);
  return new Date(y, mo - 1, d, h || 0, m || 0).getTime();
}

let started = false;
export function startReminders() {
  if (started) return;
  started = true;
  const check = async () => {
    // A fast reaching its goal (once per fast)
    if (prefs.bool("is_fasting")) {
      const start = prefs.int("fasting_start_time", 0);
      const goal = prefs.int("fasting_goal_hours", 16);
      if (start > 0 && Date.now() - start >= goal * 3_600_000 && laptop.int("fast_notified", 0) !== start) {
        await laptop.set("fast_notified", "long", start);
        await notify("Fasting goal reached", `${goal} hours done. End it in Loom when you eat.`);
      }
    }
    // Birthdays: on the day and on their "remind me before" day, once each, from 08:00
    if (new Date().getHours() >= 8) {
      const today = clock.today;
      const sent = laptop.json<Record<string, string>>("birthday_notified", {});
      const people = sortedBirthdays(await list<Birthday>("birthdays"), today);
      const due = people.filter((u) => (u.daysLeft === 0 || (u.birthday.remindDaysBefore > 0 && u.daysLeft === u.birthday.remindDaysBefore)) && sent[`${u.birthday.id}|${u.daysLeft}`] !== today);
      if (due.length) {
        for (const u of due) sent[`${u.birthday.id}|${u.daysLeft}`] = today;
        await laptop.setJson("birthday_notified", sent);
        for (const u of due)
          await notify(`🎂 ${u.birthday.name}${u.turns ? ` turns ${u.turns}` : ""}`, u.daysLeft === 0 ? "Birthday today" : `Birthday ${u.daysLeft === 1 ? "tomorrow" : `in ${u.daysLeft} days`}`);
      }
    }
    const all = remindersAll();
    const ids = Object.keys(all);
    if (!ids.length) return;
    const fired = laptop.json<Record<string, number>>("reminders_fired", {});
    const tasks = await list<Task>("tasks", { eq: { isCompleted: false } });
    const now = Date.now();
    let changed = false;
    for (const t of tasks) {
      const r = all[String(t.id)];
      const due = r ? dueAt(t, r) : null;
      if (!r || due === null) continue;
      const at = due - r.before * 60_000;
      // Once per due time; a reminder missed while Loom was closed shows when it opens (up to a day late)
      if (now >= at && now - at < 86_400_000 && fired[String(t.id)] !== due) {
        fired[String(t.id)] = due;
        changed = true;
        await notify(t.title, r.before ? `Due ${r.before >= 1440 ? "tomorrow" : `in ${r.before >= 60 ? `${r.before / 60} h` : `${r.before} min`}`} at ${r.time || "09:00"}` : "Due now");
      }
    }
    if (changed) await laptop.setJson("reminders_fired", fired);
  };
  check();
  setInterval(check, 30_000);
}
async function notify(title: string, body: string) {
  try {
    let ok = await isPermissionGranted();
    if (!ok) ok = (await requestPermission()) === "granted";
    if (ok) sendNotification({ title, body });
  } catch {
    /* notifications unavailable */
  }
}
