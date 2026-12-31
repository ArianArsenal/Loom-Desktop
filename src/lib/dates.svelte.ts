// Logical days (port of util/DateUtils.kt): before the "new day starts at" hour it is still the
// day before. Dates are stored as ISO yyyy-MM-dd.
import { prefs } from "./prefs.svelte";
import { fromGregorian, monthNames, persianDigits, iso } from "./jalali";

export const rolloverHour = () => prefs.int("day_rollover_hour", 2);
/** The Calendar page's quick switch: shows the other calendar there without changing Settings. It stays
 * switched (until clicked back or Loom closes) but only counts while the Calendar page is open. */
export const calendarPeek = $state({ flipped: false, onCalendar: false });
export const settingsJalali = () => prefs.str("calendar_system", "Gregorian") === "Jalali";
export const isJalali = () => settingsJalali() !== (calendarPeek.flipped && calendarPeek.onCalendar);

export const dateIdOf = (d: Date) => iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
/** The logical day a moment belongs to. */
export const logicalDateId = (millis: number) => dateIdOf(new Date(millis - rolloverHour() * 3_600_000));
export const parseDateId = (id: string) => {
  const [y, m, d] = id.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (id: string, n: number) => {
  const d = parseDateId(id);
  d.setDate(d.getDate() + n);
  return dateIdOf(d);
};
/** Epoch millis at which the logical day `id` begins. */
export const dayStartMillis = (id: string) => parseDateId(id).getTime() + rolloverHour() * 3_600_000;

/** When something logged on `id` happened: now for today, the current time of day on that date otherwise. */
export function stamp(id: string): number {
  if (id === logicalDateId(Date.now())) return Date.now();
  const d = parseDateId(id);
  const n = new Date();
  d.setHours(n.getHours(), n.getMinutes(), n.getSeconds());
  return d.getTime();
}

/** First day of the week from the "week starts on" setting (0 = Sunday). */
/** The week's first day as Settings shows it: the user's choice, else Saturday with the Jalali calendar and Monday otherwise */
export const weekStartKey = () => prefs.str("week_start") || (isJalali() ? "SATURDAY" : "MONDAY");
export const weekStartDay = () => ({ SUNDAY: 0, MONDAY: 1, SATURDAY: 6 } as Record<string, number>)[weekStartKey()] ?? 1;

/** A clock that ticks once a minute, and only while the window is visible (no work when hidden). */
class Clock {
  now = $state(Date.now());
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** Tests pin the time here; null = real time */
  fixed: number | null = null;

  start() {
    const tick = () => {
      this.now = this.fixed ?? Date.now();
      clearTimeout(this.#timer);
      if (document.visibilityState === "visible") this.#timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    document.addEventListener("visibilitychange", tick);
    tick();
  }
  set(millis: number | null) {
    this.fixed = millis;
    this.now = millis ?? Date.now();
  }
  get today() {
    return logicalDateId(this.now);
  }
  get hour() {
    return new Date(this.now).getHours();
  }
}
export const clock = new Clock();

const persianWeekdays = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
export const persianWeekdayLetters = ["ی", "د", "س", "چ", "پ", "ج", "ش"];

/** "Monday, 21 December" or, with the Persian calendar, "دوشنبه ۳۰ آذر ۱۴۰۵". */
export function homeDateLabel(id: string, jalali = isJalali()): string {
  const d = parseDateId(id);
  if (!jalali) return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const j = fromGregorian(id);
  return persianDigits(`${persianWeekdays[d.getDay()]} ${j.day} ${monthNames[j.month - 1]} ${j.year}`);
}

// Right-to-left isolate, so Persian dates keep their order inside English text
const RLI = String.fromCharCode(0x2067);
const PDI = String.fromCharCode(0x2069);

/** "Dec 5" (with the year when not this year), or "۱۴ آذر" in an RTL isolate. */
export function shortDateLabel(id: string, jalali = isJalali()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return id;
  const d = parseDateId(id);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  if (!jalali)
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) });
  const j = fromGregorian(id);
  return RLI + persianDigits(`${j.day} ${monthNames[j.month - 1]}` + (thisYear ? "" : ` ${j.year}`)) + PDI;
}

/** "Dec 5, 2026" or "۱۴ آذر ۱۴۰۵" (always with the year), for dates inside space blocks. */
export function yearDateLabel(id: string, jalali = isJalali(), weekday = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return id;
  const d = parseDateId(id);
  if (!jalali) return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", ...(weekday ? { weekday: "short" } : {}) });
  const j = fromGregorian(id);
  return RLI + persianDigits(`${weekday ? persianWeekdays[d.getDay()] + " " : ""}${j.day} ${monthNames[j.month - 1]} ${j.year}`) + PDI;
}

export const formatClock = (millis: number) =>
  new Date(millis).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

/** Week days (as dateIds) of the week holding `id`, starting on the "week starts on" setting. */
export function weekOf(id: string): string[] {
  const start = weekStartDay();
  const d = parseDateId(id);
  const back = (d.getDay() - start + 7) % 7;
  const first = addDays(id, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}
