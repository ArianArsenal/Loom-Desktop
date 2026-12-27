// Habit statistics (laptop only): completion over the last 7 / 30 / 365 days, the longest streak and the
// best weekday, behind Habits ▸ ⋮ ▸ Statistics.
import { addDays, parseDateId } from "../dates.svelte";
import { status, type Habit } from "./habits";

export interface Stats {
  week: number | null;
  month: number | null;
  year: number | null;
  longest: number;
  bestDay: string | null;
}
/** Completion % over the last 7 / 30 / 365 days (scheduled days only), longest streak, best weekday */
export function statsOf(h: Habit, checked: Set<string>, today: string): Stats {
  const start = new Date(h.createdAt || Date.now());
  const from = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  const days = Array.from({ length: 365 }, (_, i) => addDays(today, -i)).filter((d) => d >= from);
  const pct = (n: number) => {
    const s = days.slice(0, n).map((d) => status(h, d, checked)).filter((x) => x !== null);
    return s.length ? Math.round((s.filter(Boolean).length / s.length) * 100) : null;
  };
  let longest = 0, run = 0;
  for (const d of [...days].reverse()) {
    const s = status(h, d, checked);
    if (s === null) continue;
    run = s ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const byDay = Array.from({ length: 7 }, () => [0, 0]);
  for (const d of days) {
    const s = status(h, d, checked);
    if (s === null) continue;
    const w = parseDateId(d).getDay();
    byDay[w][1]++;
    if (s) byDay[w][0]++;
  }
  const ranked = byDay.map(([done, all], w) => [all ? done / all : -1, w] as const).filter(([r]) => r >= 0).sort((a, b) => b[0] - a[0]);
  const bestDay = ranked.length && ranked[0][0] > 0 ? new Date(2024, 0, 7 + ranked[0][1]).toLocaleDateString(undefined, { weekday: "long" }) : null;
  return { week: pct(7), month: pct(30), year: pct(365), longest, bestDay };
}
