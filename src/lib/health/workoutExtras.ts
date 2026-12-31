// Workout extras: a note per logged exercise (in the backed-up prefs) and the session timer.
// Warm-up sets live on the set itself (SetLog.warm), see workouts.ts.
import { prefs, laptop } from "../prefs.svelte";

// ---- Notes, kept by exercise id
const notesAll = () => prefs.json<Record<string, string>>("exercise_notes", {});
export const noteOf = (id: number) => notesAll()[String(id)] ?? "";
export async function setNote(id: number, text: string) {
  const all = { ...notesAll() };
  if (text.trim()) all[String(id)] = text.trim();
  else delete all[String(id)];
  await prefs.setJson("exercise_notes", all);
}

// ---- Session timer. Time is kept to the millisecond: `ms` is what was counted before the current run,
// `since` is when the current run started (0 while paused), so pausing and resuming never loses a second
// and the clock is right even if Loom was closed while it ran.
export interface SessionTimer {
  /** Day the session started on (the time is saved to that day) */
  day: string;
  ms: number;
  since: number;
}
const KEY = "workout_timer";
export const timer = (): SessionTimer | null => {
  const t = laptop.json<SessionTimer | null>(KEY, null);
  return t && t.day ? t : null;
};
const put = (t: SessionTimer | null) => laptop.setJson(KEY, t);
export const elapsedMs = (t: SessionTimer | null, now: number) => (t ? t.ms + (t.since ? Math.max(0, now - t.since) : 0) : 0);

export const startTimer = (day: string) => put({ day, ms: 0, since: Date.now() });
export function pauseTimer() {
  const t = timer();
  if (t?.since) return put({ ...t, ms: elapsedMs(t, Date.now()), since: 0 });
}
export function resumeTimer() {
  const t = timer();
  if (t && !t.since) return put({ ...t, since: Date.now() });
}
/** Stops without saving; gives back what was there (for Undo) */
export async function clearTimer() {
  const t = timer();
  await put(null);
  return t;
}
export const restoreTimer = (t: SessionTimer) => put(t);

// ---- Saved workout time per day, in seconds (backed up)
const timesAll = () => prefs.json<Record<string, number>>("workout_seconds", {});
export const secondsOn = (day: string) => timesAll()[day] ?? 0;
async function setSeconds(day: string, s: number) {
  const all = { ...timesAll() };
  if (s > 0) all[day] = s;
  else delete all[day];
  await prefs.setJson("workout_seconds", all);
}
/** Adds the session to its day and stops the clock; gives back the seconds added */
export async function finishTimer() {
  const t = timer();
  if (!t) return 0;
  const s = Math.round(elapsedMs(t, Date.now()) / 1000);
  if (s > 0) await setSeconds(t.day, secondsOn(t.day) + s);
  await put(null);
  return s;
}
export const clearDay = (day: string) => setSeconds(day, 0);
export const restoreDay = (day: string, s: number) => setSeconds(day, s);

/** 1:05:09 or 12:34 */
export function clockText(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
}
