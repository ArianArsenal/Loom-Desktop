// Birthdays (port of data/birthdays/BirthdayMath.kt and the Birthday entity). Each birthday keeps
// its own calendar: a Jalali birthday comes back on the same Jalali day every year.
import { addDays, parseDateId } from "../dates.svelte";
import { fromGregorian, monthLength, monthNames as jalaliMonths, persianDigits, toGregorian } from "../jalali";
import { remove, save } from "./live.svelte";

export interface Birthday {
  id: number;
  name: string;
  calendar: string; // "Gregorian" | "Jalali"
  month: number;
  day: number;
  year?: number | null;
  note: string;
  /** Extra reminder this many days before (used by the phone); 0 = only on the day */
  remindDaysBefore: number;
  createdAt: number;
}
export const GREGORIAN = "Gregorian";
export const JALALI = "Jalali";
export const REMIND_OPTIONS: [number, string][] = [[0, "On the day"], [1, "1 day before"], [3, "3 days before"], [7, "7 days before"]];

export interface UpcomingBirthday {
  birthday: Birthday;
  date: string;
  daysLeft: number;
  turns: number | null;
}

const isJ = (b: Birthday) => b.calendar === JALALI;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const gregLength = (y: number, m: number) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export const gregorianMonths = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: "long" }));

/** Days a month can have in that calendar (Feb 29 and Esfand 30 allowed). */
export const maxDay = (calendar: string, month: number) => (calendar === JALALI ? (month <= 6 ? 31 : 30) : gregLength(2000, month));

/** The birthday on or after `from`. Feb 29 is Feb 28 and Esfand 30 is Esfand 29 in short years. */
export function nextOccurrence(b: Birthday, from: string): string {
  if (isJ(b)) {
    const jy = fromGregorian(from).year;
    for (let y = jy; y <= jy + 2; y++) {
      const d = toGregorian(y, b.month, Math.min(b.day, monthLength(y, b.month)));
      if (d >= from) return d;
    }
  }
  const gy = parseDateId(from).getFullYear();
  for (let y = gy; y <= gy + 2; y++) {
    const d = iso(y, b.month, Math.min(b.day, gregLength(y, b.month)));
    if (d >= from) return d;
  }
  return iso(gy + 2, b.month, Math.min(b.day, 28));
}

/** The age reached on `occurrence`, in the birthday's own calendar; null without a year. */
export function turns(b: Birthday, occurrence: string): number | null {
  if (b.year == null) return null;
  const age = (isJ(b) ? fromGregorian(occurrence).year : Number(occurrence.slice(0, 4))) - b.year;
  return age > 0 ? age : null;
}

const daysBetween = (a: string, b: string) => Math.round((parseDateId(b).getTime() - parseDateId(a).getTime()) / 86_400_000);

export function upcoming(b: Birthday, today: string): UpcomingBirthday {
  const date = nextOccurrence(b, today);
  return { birthday: b, date, daysLeft: daysBetween(today, date), turns: turns(b, date) };
}

/** Everyone, soonest first (today first), then by name. */
export const sortedBirthdays = (list: Birthday[], today: string) =>
  list.map((b) => upcoming(b, today)).sort((a, b) => a.daysLeft - b.daysLeft || a.birthday.name.toLowerCase().localeCompare(b.birthday.name.toLowerCase()));

/** Birthdays on each day from `from` to `to` (both included). */
export function occurrencesBetween(list: Birthday[], from: string, to: string): Map<string, Birthday[]> {
  const out = new Map<string, Birthday[]>();
  for (const b of list) {
    let d = nextOccurrence(b, from);
    while (d <= to) {
      out.set(d, [...(out.get(d) ?? []), b]);
      d = nextOccurrence(b, addDays(d, 1));
    }
  }
  return out;
}

const RLI = String.fromCharCode(0x2067);
const PDI = String.fromCharCode(0x2069);
/** "12 March 1999", or "۱۲ آذر ۱۳۷۸" kept in order inside English text. */
export const dateLabel = (b: Birthday) =>
  isJ(b)
    ? RLI + persianDigits(`${b.day} ${jalaliMonths[b.month - 1]}` + (b.year != null ? ` ${b.year}` : "")) + PDI
    : `${b.day} ${gregorianMonths[b.month - 1]}` + (b.year != null ? ` ${b.year}` : "");

export const daysLeftLabel = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`);

/** "🎂 Sara turns 27 · 🎂 Ali" */
export const birthdayLine = (people: Birthday[], date: string) =>
  people.map((b) => `🎂 ${b.name}` + ((t) => (t ? ` turns ${t}` : ""))(turns(b, date))).join(" · ");

export const saveBirthday = (b: Birthday) => save<Birthday>("birthdays", { ...b, name: b.name.trim(), note: b.note.trim(), year: b.year ?? null });
export const deleteBirthday = (b: Birthday) => remove("birthdays", { id: b.id });
export const restoreBirthday = (b: Birthday) => save<Birthday>("birthdays", { ...b });
