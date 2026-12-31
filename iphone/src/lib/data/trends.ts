// Trends and streaks (port of TrendMath.kt and the trends/streaks parts of HealthViewModel.kt),
// fasting history (FastingMath) and body measurements (MeasurementMath).
import { fromLength, lengthUnit, toLength } from "../units";
import { addDays, logicalDateId } from "../dates.svelte";
import { computeStreak, type Streak } from "./habits";
import { decodeList } from "./live.svelte";
import type { DailyRecord } from "./records";
import { supplementScheduled, type SkincareRoutine, type SupplementItem } from "./routines";
import { doneSets, type Exercise } from "./workouts";

export interface TrendPoint {
  date: string;
  value: number | null;
}
export interface TrendSeries {
  points: TrendPoint[];
  target: number | null;
}
export const logged = (s: TrendSeries) => s.points.map((p) => p.value).filter((v): v is number => v !== null);
export const average = (s: TrendSeries) => ((l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null))(logged(s));
export const latest = (s: TrendSeries) => [...s.points].reverse().find((p) => p.value !== null)?.value ?? null;
export const first = (s: TrendSeries) => s.points.find((p) => p.value !== null)?.value ?? null;

/** One value per day for the last `days` days (null when nothing was logged that day). */
export function series<T extends { dateId: string }>(records: T[], days: number, today: string, value: (r: T) => number | null, target: number | null = null): TrendSeries {
  const byDate = new Map(records.map((r) => [r.dateId, r]));
  const from = addDays(today, -(days - 1));
  return {
    points: Array.from({ length: days }, (_, i) => {
      const d = addDays(from, i);
      const r = byDate.get(d);
      return { date: d, value: r ? value(r) : null };
    }),
    target,
  };
}

export interface Streaks {
  workout: Streak;
  water: Streak;
  supplements: Streak;
  skincare: Streak;
  workoutsLast7Days: number;
}

/** The phone's four streaks, counted over all the history there is ("Best" is the best ever). */
export function streaks(records: DailyRecord[], exercises: Exercise[], waterGoal: number, roster: SupplementItem[], routines: SkincareRoutine[], today: string): Streaks {
  const first = [...records.map((r) => r.dateId), ...exercises.map((e) => e.dateId)].filter((d): d is string => !!d && d <= today).sort()[0];
  const from = first ?? today;
  const byDate = new Map(records.map((r) => [r.dateId, r]));
  // Only workouts actually done count; planned routine rows don't
  const workoutDays = new Set(exercises.filter((e) => e.dateId >= from && doneSets(e).length > 0).map((e) => e.dateId));
  const names = new Set(routines.map((r) => r.name));
  // Items never taken in this period (e.g. just added) don't rewrite past days
  const everTaken = new Set(records.flatMap((r) => decodeList(r.completedSupplementsJson)));
  return {
    workout: computeStreak((d) => workoutDays.has(d), from, today),
    // Each day is judged against the goal it had (stamped when the goal changes)
    water: computeStreak((d) => {
      const r = byDate.get(d);
      const goal = r && r.waterGoalMl > 0 ? r.waterGoalMl : waterGoal;
      return goal > 0 && (r?.waterIntakeMl ?? 0) >= goal;
    }, from, today),
    supplements: computeStreak((d) => {
      const scheduled = roster.filter((s) => supplementScheduled(s, d)).map((s) => s.id).filter((id) => d === today || everTaken.has(id));
      if (!scheduled.length) return null;
      const taken = decodeList(byDate.get(d)?.completedSupplementsJson);
      return scheduled.every((id) => taken.includes(id));
    }, from, today),
    // Today only counts routines that still exist; past days keep their history
    skincare: computeStreak((d) => {
      const done = decodeList(byDate.get(d)?.completedSkincareRoutinesJson);
      return d === today ? done.some((n) => names.has(n)) : done.length > 0;
    }, from, today),
    workoutsLast7Days: Array.from({ length: 7 }, (_, i) => addDays(today, -i)).filter((d) => workoutDays.has(d)).length,
  };
}

// ---- Fasting

export interface FastingSession {
  id: number;
  startMillis: number;
  endMillis: number;
  goalHours: number;
}
export const reachedGoal = (s: FastingSession) => s.endMillis - s.startMillis >= s.goalHours * 3_600_000;

/** Days in a row with a fast that reached its goal (the logical day it ended). */
export function fastingStreak(sessions: FastingSession[], today: string): Streak {
  const days = new Set(sessions.filter(reachedGoal).map((s) => logicalDateId(s.endMillis)));
  if (!days.size) return { current: 0, best: 0 };
  return computeStreak((d) => days.has(d), [...days].sort()[0], today);
}
export function formatDuration(millis: number) {
  const m = Math.floor(Math.max(0, millis) / 60_000);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`;
}

// ---- Measurements

export const FIELDS = ["Waist", "Chest", "Arms", "Thighs", "Hips", "Neck", "Body fat"];
export const unitOf = (f: string) => (f === "Body fat" ? "%" : lengthUnit());
/** A measurement as shown (cm or in; body fat stays %) and back */
export const shownMeasure = (f: string, v: number) => (f === "Body fat" ? v : Math.round(toLength(v) * 10) / 10);
export const storedMeasure = (f: string, v: number) => (f === "Body fat" ? v : Math.round(fromLength(v) * 100) / 100);
export interface MeasurementLatest {
  field: string;
  value: number;
  date: string;
  change: number | null;
  previousDate: string | null;
}
export type History = [string, Record<string, number>][];

export const historyOf = (records: DailyRecord[]): History =>
  records.flatMap((r) => {
    let m: Record<string, number> = {};
    try {
      m = JSON.parse(r.measurementsJson || "{}");
    } catch {
      /* unreadable: skip */
    }
    return Object.keys(m).length ? [[r.dateId, m] as [string, Record<string, number>]] : [];
  });

/** The newest value per field and how it changed since the entry before. */
export function latestMeasurements(history: History): MeasurementLatest[] {
  const sorted = [...history].sort((a, b) => b[0].localeCompare(a[0]));
  const extra = [...new Set(sorted.flatMap(([, m]) => Object.keys(m)))].filter((k) => !FIELDS.includes(k));
  return [...FIELDS, ...extra].flatMap((field) => {
    const entries = sorted.flatMap(([d, m]) => (m[field] > 0 ? [[d, m[field]] as [string, number]] : []));
    if (!entries.length) return [];
    const [nd, nv] = entries[0];
    const prev = entries[1];
    return [{ field, value: nv, date: nd, change: prev ? Math.round((nv - prev[1]) * 100) / 100 : null, previousDate: prev?.[0] ?? null }];
  });
}
export const measurementSeries = (history: History, field: string) =>
  history.flatMap(([d, m]) => (m[field] > 0 ? [[d, m[field]] as [string, number]] : [])).sort((a, b) => a[0].localeCompare(b[0]));
