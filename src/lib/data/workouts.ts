// Workouts: sets, stats, PRs and medals (port of WorkoutSets.kt, TrendMath.kt ExerciseStats,
// Achievements.kt and ExerciseCategory.kt) plus the actions the Workouts card and log dialog use.
import { toWeight, weightUnit } from "../units";
import { clock } from "../dates.svelte";
import { db } from "../api";
import { prefs } from "../prefs.svelte";
import { computeStreak } from "./habits";
import { decodeList, list, remove, save, uuid, versions } from "./live.svelte";

export interface SetLog {
  reps: number;
  weight: number;
  seconds: number;
  done: boolean;
  /** A warm-up set: shown lighter, left out of records, volume and medals (laptop for now) */
  warm?: boolean;
}
export interface Exercise {
  id: number;
  dateId: string;
  exerciseName: string;
  sets: number;
  reps: number;
  weight: number;
  weightListJson: string;
  isTimeBased: boolean;
  durationInSeconds: number;
  presetName?: string;
  isCompleted: boolean;
  setLogJson: string;
  sessionId?: string;
}
export interface PresetExercise {
  name: string;
  sets: number;
  reps: number;
  weight: number;
  weightListJson: string;
  isTimeBased: boolean;
  durationInSeconds: number;
}
export interface WorkoutPreset {
  id: number;
  presetName: string;
  exercises: PresetExercise[];
}
export interface ExerciseTemplate {
  id: number;
  name: string;
  category: string;
}

// ---- Numbers typed by the user: see numbers.ts (shared by every page)
export { number, amount, whole } from "../numbers";
import { number } from "../numbers";

export const fmtWeight = (v: number) => (v % 1 === 0 ? String(Math.trunc(v)) : String(Math.round(v * 100) / 100));
const fmt1 = (v: number) => (v % 1 === 0 ? String(Math.trunc(v)) : v.toFixed(1));
const clockLabel = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

// ---- Sets

export const MAX_SETS = 50;

/** The sets of an exercise; rows from before per-set logging are expanded from sets × reps (× weights). */
export function setsOf(e: Exercise): SetLog[] {
  const logged = decodeList<Partial<SetLog>>(e.setLogJson);
  if (logged.length) return logged.map((s) => ({ reps: s.reps ?? 0, weight: s.weight ?? 0, seconds: s.seconds ?? 0, done: s.done ?? false, ...(s.warm ? { warm: true } : {}) }));
  const perSet = decodeList<number>(e.weightListJson);
  return Array.from({ length: Math.min(Math.max(e.sets, 0), MAX_SETS) }, (_, i) => ({
    reps: e.isTimeBased ? 0 : e.reps,
    weight: e.isTimeBased ? 0 : perSet[i] ?? e.weight,
    seconds: e.isTimeBased ? e.durationInSeconds : 0,
    done: e.isCompleted,
  }));
}

export function plan(sets: number, reps: number, weight: number, perSet: number[], timed: boolean, seconds: number): SetLog[] {
  return Array.from({ length: Math.min(Math.max(sets, 0), MAX_SETS) }, (_, i) =>
    timed ? { reps: 0, weight: 0, seconds, done: false } : { reps, weight: perSet[i] ?? weight, seconds: 0, done: false },
  );
}
export const planOf = (p: PresetExercise) => plan(p.sets, p.reps, p.weight, decodeList<number>(p.weightListJson), p.isTimeBased, p.durationInSeconds);

/** The exercise with these sets stored, keeping the summary columns (Calendar, CSV, phone) in step. */
export function applySets(e: Exercise, sets: SetLog[]): Exercise {
  const weights = [...new Set(sets.map((s) => s.weight))];
  const varied = !e.isTimeBased && weights.length > 1;
  return {
    ...e,
    sets: sets.length,
    reps: e.isTimeBased ? 0 : sets[0]?.reps ?? 0,
    durationInSeconds: e.isTimeBased ? sets[0]?.seconds ?? 0 : 0,
    weight: e.isTimeBased || varied ? 0 : weights[0] ?? 0,
    weightListJson: varied ? JSON.stringify(sets.map((s) => s.weight)) : "[]",
    setLogJson: JSON.stringify(sets),
    isCompleted: sets.length > 0 && sets.every((s) => s.done),
  };
}

// Warm-up sets do not count for records, volume or medals
export const doneSets = (e: Exercise) => setsOf(e).filter((s) => s.done && !s.warm);
/** Epley estimate of the one-rep max. */
export const oneRepMaxOf = (weight: number, reps: number) => (reps <= 0 || weight <= 0 ? 0 : weight * (1 + reps / 30));

export function setSummary(sets: SetLog[], timed: boolean): string {
  if (!sets.length) return "no sets";
  if (timed) return [...new Set(sets.map((s) => s.seconds))].map((s) => `${s}s`).join(" / ");
  const reps = [...new Set(sets.map((s) => s.reps))].join("/");
  const weights = [...new Set(sets.map((s) => s.weight))];
  if (weights.length === 1 && weights[0] <= 0) return `${reps} reps`;
  const w = (kg: number) => fmtWeight(Math.round(toWeight(kg) * 10) / 10);
  if (weights.length === 1) return `${reps} reps @ ${w(weights[0])} ${weightUnit()}`;
  return `${reps} reps @ ${sets.map((s) => w(s.weight)).join(", ")} ${weightUnit()}`;
}

// ---- Stats (finished sets only)

export const topWeight = (e: Exercise) => (e.isTimeBased ? 0 : Math.max(0, ...doneSets(e).map((s) => s.weight)));
export const volume = (e: Exercise) => (e.isTimeBased ? 0 : doneSets(e).reduce((a, s) => a + s.reps * s.weight, 0));
export const oneRepMax = (e: Exercise) => (e.isTimeBased ? 0 : Math.max(0, ...doneSets(e).map((s) => oneRepMaxOf(s.weight, s.reps))));

export interface ExerciseStats {
  last: Exercise | null;
  prWeight: number;
  prVolume: number;
  prOneRepMax: number;
  /** Top weight per session, oldest first */
  sessions: [string, number][];
}

/** `history` newest first; planned-only entries are ignored. */
export function statsFrom(history: Exercise[]): ExerciseStats {
  const done = history.filter((e) => doneSets(e).length > 0);
  const byDay = new Map<string, Exercise[]>();
  for (const e of done) byDay.set(e.dateId, [...(byDay.get(e.dateId) ?? []), e]);
  return {
    last: done[0] ?? null,
    prWeight: Math.max(0, ...done.map(topWeight)),
    prVolume: Math.max(0, ...done.map(volume)),
    prOneRepMax: Math.max(0, ...done.map(oneRepMax)),
    sessions: [...byDay].map(([d, l]) => [d, Math.max(...l.map(topWeight))] as [string, number]).sort((a, b) => a[0].localeCompare(b[0])),
  };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** History of one exercise, newest first (like the phone's getExerciseHistory). */
export const historyOf = (all: Exercise[], name: string) =>
  all.filter((e) => sameName(e.exerciseName, name)).sort((a, b) => b.dateId.localeCompare(a.dateId) || b.id - a.id);
/** Records from before today, so "Last" never shows what was just logged. */
export const statsBeforeToday = (all: Exercise[], name: string) => statsFrom(historyOf(all, name).filter((e) => e.dateId < clock.today));

// ---- Body parts

export const CATEGORIES = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Cardio", "Other"];
const C = (names: string, cat: string) => names.split("|").map((n) => [n.toLowerCase(), cat] as const);
const BUILT_IN = new Map<string, string>([
  ...C("Bench Press|Incline Bench Press|Decline Bench Press|Push-ups|Dumbbell Flyes|Incline Dumbbell Press|Dumbbell Bench Press|Machine Chest Press|Cable Crossover|Pec Deck|Chest Dips", "Chest"),
  ...C("Deadlift|Pull-ups|Lat Pulldown|Barbell Row|Seated Cable Row|T-Bar Row|Dumbbell Row|Chin-ups|Straight-Arm Pulldown|Rack Pull|Back Extension|Inverted Row", "Back"),
  ...C("Overhead Press|Lateral Raises|Front Raises|Face Pulls|Dumbbell Shoulder Press|Arnold Press|Rear Delt Fly|Cable Lateral Raise|Upright Row|Shrugs", "Shoulders"),
  ...C("Dumbbell Curls|Hammer Curls|Preacher Curls|Tricep Pushdown|Skull Crushers|Overhead Tricep Extension|Barbell Curl|Cable Curl|Concentration Curl|Incline Dumbbell Curl|Close-Grip Bench Press|Tricep Dips|Tricep Kickback|Rope Pushdown|Wrist Curls", "Arms"),
  ...C("Squat|Front Squat|Leg Press|Lunges|Calf Raises|Leg Extensions|Leg Curls|Romanian Deadlift|Hip Thrust|Bulgarian Split Squat|Hack Squat|Goblet Squat|Step-ups|Glute Bridge|Seated Calf Raise|Hip Abduction|Hip Adduction|Sumo Deadlift|Walking Lunges|Wall Sit", "Legs"),
  ...C("Crunches|Plank|Russian Twists|Leg Raises|Hanging Leg Raise|Bicycle Crunch|Ab Wheel Rollout|Side Plank|Mountain Climbers|Dead Bug|Cable Crunch|Sit-ups", "Core"),
  ...C("Running|Treadmill|Cycling|Rowing Machine|Elliptical|Jump Rope|Stair Climber|Walking|Swimming|HIIT|Burpees|Jumping Jacks", "Cardio"),
  ...C("Kettlebell Swing|Farmer's Walk|Clean and Press|Thrusters|Battle Ropes|Stretching|Yoga", "Other"),
]);
export const categoryOf = (c: string) => (CATEGORIES.includes(c) ? c : "Other");
export const defaultCategory = (name: string) => BUILT_IN.get(name.trim().toLowerCase()) ?? "Other";

// ---- Medals and PRs (worked out from the log every time, never stored)

export const TIERS = [
  { label: "Bronze", factor: 1 },
  { label: "Silver", factor: 1.1 },
  { label: "Gold", factor: 1.25 },
  { label: "Platinum", factor: 1.5 },
  { label: "Diamond", factor: 2 },
] as const;
export type ScoreKind = "1rm" | "reps" | "seconds";
export interface PrEvent {
  date: string;
  records: string[];
}
export interface ExerciseAchievement {
  name: string;
  category: string;
  kind: ScoreKind;
  baseline: number;
  best: number;
  bestLabel: string;
  tier: number;
  next: number | null;
  nextTarget: number | null;
  progress: number;
  sessions: [string, number][];
  /** Newest first */
  prs: PrEvent[];
}
export interface Milestone {
  id: string;
  group: string;
  /** Its icon (one of Loom's own, uiIcons.ts) */
  emoji: string;
  title: string;
  description: string;
  current: number;
  target: number;
}
export const MILESTONE_GROUPS = ["Workouts", "Streaks", "Weight lifted", "PRs"];

interface Session {
  date: string;
  topWeight: number;
  oneRm: number;
  topSetLabel: string;
  reps: number;
  seconds: number;
}

function sessionsOf(history: Exercise[]): Session[] {
  const byDay = new Map<string, Exercise[]>();
  for (const e of history.filter((e) => doneSets(e).length > 0)) byDay.set(e.dateId, [...(byDay.get(e.dateId) ?? []), e]);
  return [...byDay.keys()].sort().map((date) => {
    const sets = byDay.get(date)!.flatMap((e) => doneSets(e).map((s) => ({ s, timed: e.isTimeBased })));
    const weighted = sets.filter((x) => !x.timed && x.s.weight > 0).map((x) => x.s);
    const bestSet = weighted.reduce<SetLog | null>((b, s) => (!b || oneRepMaxOf(s.weight, s.reps) > oneRepMaxOf(b.weight, b.reps) ? s : b), null);
    return {
      date,
      topWeight: Math.max(0, ...weighted.map((s) => s.weight)),
      oneRm: bestSet ? oneRepMaxOf(bestSet.weight, bestSet.reps) : 0,
      topSetLabel: bestSet ? `${fmt1(bestSet.weight)} kg × ${bestSet.reps}` : "",
      reps: Math.max(0, ...sets.filter((x) => !x.timed).map((x) => x.s.reps)),
      seconds: Math.max(0, ...sets.filter((x) => x.timed).map((x) => x.s.seconds)),
    };
  });
}

export function forExercise(name: string, category: string, history: Exercise[], since = ""): ExerciseAchievement | null {
  const sessions = sessionsOf(history.filter((e) => e.dateId >= since));
  if (!sessions.length) return null;
  const kind: ScoreKind = sessions.some((s) => s.oneRm > 0)
    ? "1rm"
    : sessions.some((s) => s.seconds > 0) && !sessions.some((s) => s.reps > 0)
      ? "seconds"
      : "reps";
  const score = (s: Session) => (kind === "1rm" ? s.oneRm : kind === "reps" ? s.reps : s.seconds);
  const scored = sessions.filter((s) => score(s) > 0);
  if (!scored.length) return null;

  const prs: PrEvent[] = [];
  let bW = 0, b1 = 0, bR = 0, bS = 0;
  sessions.forEach((s, i) => {
    const beaten: string[] = [];
    if (i > 0) {
      if (s.topWeight > bW && bW > 0) beaten.push(`Heaviest weight ${fmt1(s.topWeight)} kg`);
      if (s.oneRm > b1 + 0.05 && b1 > 0) beaten.push(`Best estimated 1RM ${fmt1(s.oneRm)} kg`);
      if (kind === "reps" && s.reps > bR && bR > 0) beaten.push(`Most reps ${s.reps}`);
      if (s.seconds > bS && bS > 0) beaten.push(`Longest time ${clockLabel(s.seconds)}`);
    }
    if (beaten.length) prs.push({ date: s.date, records: beaten });
    bW = Math.max(bW, s.topWeight);
    b1 = Math.max(b1, s.oneRm);
    bR = Math.max(bR, s.reps);
    bS = Math.max(bS, s.seconds);
  });

  const baseline = score(scored[0]);
  const bestSession = scored.reduce((b, s) => (score(s) > score(b) ? s : b));
  const best = score(bestSession);
  let tier = 0;
  TIERS.forEach((t, i) => {
    if (best >= baseline * t.factor - 0.001) tier = i;
  });
  const next = tier + 1 < TIERS.length ? tier + 1 : null;
  const from = baseline * TIERS[tier].factor;
  const nextTarget = next === null ? null : baseline * TIERS[next].factor;
  const progress = nextTarget === null ? 1 : Math.min(1, Math.max(0, (best - from) / (nextTarget - from)));
  const bestLabel = kind === "1rm" ? bestSession.topSetLabel : kind === "reps" ? `${bestSession.reps} reps` : clockLabel(bestSession.seconds);
  return {
    name, category: categoryOf(category), kind, baseline, best, bestLabel, tier, next, nextTarget, progress,
    sessions: scored.map((s) => [s.date, score(s)] as [string, number]), prs: prs.reverse(),
  };
}

export interface AchievementsState {
  exercises: ExerciseAchievement[];
  milestones: Milestone[];
  prsThisMonth: number;
}

export function computeAchievements(exercises: Exercise[], templates: ExerciseTemplate[], since: string, today: string): AchievementsState {
  const counted = exercises.filter((e) => e.dateId >= since && e.dateId <= today);
  const cats = new Map(templates.map((t) => [t.name.trim().toLowerCase(), t.category]));
  const groups = new Map<string, Exercise[]>();
  for (const e of counted) {
    const k = e.exerciseName.trim().toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const per = [...groups].flatMap(([k, h]) => {
    const name = h.reduce((a, b) => (b.dateId > a.dateId ? b : a)).exerciseName.trim();
    const a = forExercise(name, cats.get(k) ?? defaultCategory(name), h);
    return a ? [a] : [];
  });
  per.sort((a, b) => b.tier - a.tier || b.progress - a.progress || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  const days = [...new Set(counted.filter((e) => doneSets(e).length > 0).map((e) => e.dateId))].sort();
  const daySet = new Set(days);
  const bestStreak = days.length ? computeStreak((d) => daySet.has(d), days[0], today).best : 0;
  const tonnage = counted.reduce((a, e) => a + volume(e), 0);
  const prs = per.reduce((a, x) => a + x.prs.length, 0);
  const n = days.length;
  const m = (id: string, group: string, emoji: string, title: string, description: string, current: number, target: number): Milestone => ({
    id, group, emoji, title, description, current, target,
  });
  const milestones = [
    m("first", "Workouts", "flag-checkered", "First workout", "Finish your first exercise", n, 1),
    m("days10", "Workouts", "arm-flex", "10 workouts", "Work out on 10 different days", n, 10),
    m("days50", "Workouts", "fire", "50 workouts", "Work out on 50 different days", n, 50),
    m("days100", "Workouts", "weight-lifter", "100 workouts", "Work out on 100 different days", n, 100),
    m("days250", "Workouts", "crown", "250 workouts", "Work out on 250 different days", n, 250),
    m("streak7", "Streaks", "calendar-week", "Week streak", "Work out 7 days in a row", bestStreak, 7),
    m("streak30", "Streaks", "calendar-month-outline", "Month streak", "Work out 30 days in a row", bestStreak, 30),
    m("ton1", "Weight lifted", "weight", "1 tonne", "Lift 1,000 kg in total", tonnage, 1_000),
    m("ton10", "Weight lifted", "crane", "10 tonnes", "Lift 10,000 kg in total", tonnage, 10_000),
    m("ton100", "Weight lifted", "elephant", "100 tonnes", "Lift 100,000 kg in total", tonnage, 100_000),
    m("pr10", "PRs", "star", "10 PRs", "Beat your best 10 times", prs, 10),
    m("pr50", "PRs", "star-shooting-outline", "50 PRs", "Beat your best 50 times", prs, 50),
  ];
  const month = today.slice(0, 7);
  return { exercises: per, milestones, prsThisMonth: per.reduce((a, x) => a + x.prs.filter((p) => p.date.startsWith(month)).length, 0) };
}

export function toNextLabel(a: ExerciseAchievement): string {
  if (a.next === null) return "Top medal reached";
  const gap = Math.max(0, (a.nextTarget ?? 0) - a.best);
  const next = TIERS[a.next].label;
  return a.kind === "1rm" ? `${fmt1(gap)} kg to ${next}` : `${Math.ceil(gap)} ${a.kind === "reps" ? "reps" : "s"} to ${next}`;
}
export const scoreLabel = (kind: ScoreKind, v: number) =>
  kind === "1rm" ? `${fmt1(v)} kg` : kind === "reps" ? `${Math.ceil(v)} reps` : clockLabel(Math.ceil(v));

// ---- Actions

const exerciseRow = (p: Partial<Exercise>): Exercise => ({
  id: 0, dateId: clock.today, exerciseName: "", sets: 0, reps: 0, weight: 0, weightListJson: "[]", isTimeBased: false,
  durationInSeconds: 0, isCompleted: false, setLogJson: "[]", ...p,
});

export async function ensureTemplate(name: string, category = "") {
  const clean = name.trim();
  if (!clean) return;
  const all = await list<ExerciseTemplate>("exercise_templates");
  if (!all.some((t) => sameName(t.name, clean))) await save("exercise_templates", { id: 0, name: clean, category: category || defaultCategory(clean) });
}

/** A workout logged for an earlier day was done, so its sets are ticked. */
export async function addExercise(name: string, timed: boolean, sets: SetLog[], dateId = clock.today) {
  const clean = name.trim();
  const done = dateId < clock.today ? sets.map((s) => ({ ...s, done: true })) : sets;
  await save("exercises", applySets(exerciseRow({ dateId, exerciseName: clean, isTimeBased: timed }), done));
  await ensureTemplate(clean);
}

/** Logs a routine as one session. */
export async function logPreset(presetName: string, exercises: PresetExercise[], dateId = clock.today) {
  const session = uuid();
  const rows = exercises.map((p) => {
    const planned = planOf(p);
    const sets = dateId < clock.today ? planned.map((s) => ({ ...s, done: true })) : planned;
    return applySets(exerciseRow({ dateId, exerciseName: p.name.trim(), isTimeBased: p.isTimeBased, presetName: presetName.trim(), sessionId: session }), sets);
  });
  await db.upsertMany("exercises", rows);
  versions.bump("exercises");
}

export interface Celebration {
  exercise: string;
  record: string;
  newTier: number | null;
}

/** Writes the exercise and reports a new PR or medal (unticking never celebrates). */
async function withPrCheck(name: string, write: () => Promise<unknown>): Promise<Celebration | null> {
  const clean = name.trim();
  const since = prefs.str("achievements_since", "");
  const templates = await list<ExerciseTemplate>("exercise_templates");
  const cat = templates.find((t) => sameName(t.name, clean))?.category ?? "";
  const hist = async () => historyOf(await list<Exercise>("exercises"), clean);
  const before = forExercise(clean, cat, await hist(), since);
  await write();
  const after = forExercise(clean, cat, await hist(), since);
  if (!after) return null;
  const newPr = after.prs.length > (before?.prs.length ?? 0);
  const tierUp = before !== null && after.tier > before.tier;
  if (!newPr && !tierUp) return null;
  return { exercise: clean, record: after.prs[0]?.records[0] ?? `New best ${after.bestLabel}`, newTier: tierUp ? after.tier : null };
}

export const updateSets = (e: Exercise, sets: SetLog[]) => withPrCheck(e.exerciseName, () => save("exercises", applySets(e, sets)));
export const toggleCompletion = (e: Exercise) =>
  withPrCheck(e.exerciseName, () => save("exercises", applySets(e, setsOf(e).map((s) => ({ ...s, done: !e.isCompleted })))));

export async function updateExercise(e: Exercise) {
  await save("exercises", { ...e, exerciseName: e.exerciseName.trim() });
  await ensureTemplate(e.exerciseName);
}
export const deleteExercise = (e: Exercise) => remove("exercises", { id: e.id });
export async function restoreExercises(rows: Exercise[]) {
  await db.upsertMany("exercises", rows);
  versions.bump("exercises");
}

/** Saves a routine; returns its id (so later saves update it instead of adding a copy). */
export async function savePreset(id: number, name: string, exercises: PresetExercise[]): Promise<number> {
  const clean = exercises.map((x) => ({ ...x, name: x.name.trim() }));
  const row = await save<WorkoutPreset>("workout_presets", { id, presetName: name.trim(), exercises: clean });
  for (const x of clean) await ensureTemplate(x.name);
  return row.id;
}
export const deletePreset = (p: WorkoutPreset) => remove("workout_presets", { id: p.id });
export const restorePreset = (p: WorkoutPreset) => save("workout_presets", p);

/** Renames an exercise everywhere: the library, past logs (so history and records follow) and routines. */
/** Another library exercise already called `name` (any letter case), if there is one. */
export const nameClash = (all: ExerciseTemplate[], t: ExerciseTemplate, name: string) => all.find((x) => x.id !== t.id && sameName(x.name, name)) ?? null;

/**
 * Renames an exercise and its past logs and routines. When another exercise already has the name, `t`
 * is merged into it: its logs and routines take that name and `t` leaves the library (the caller asks
 * first). Returns how to undo it.
 */
export async function renameTemplate(t: ExerciseTemplate, newName: string): Promise<() => Promise<void>> {
  const clean = newName.trim();
  if (!clean || clean === t.name) return async () => {};
  const into = nameClash(await list<ExerciseTemplate>("exercise_templates"), t, clean);
  const target = into ? into.name : clean;
  if (into) await remove("exercise_templates", { id: t.id });
  else await save("exercise_templates", { ...t, name: clean });
  const logs = (await list<Exercise>("exercises")).filter((e) => sameName(e.exerciseName, t.name));
  if (logs.length) await db.upsertMany("exercises", logs.map((e) => ({ ...e, exerciseName: target })));
  const presets = await list<WorkoutPreset>("workout_presets");
  const changed = presets.filter((p) => p.exercises.some((x) => sameName(x.name, t.name)));
  if (changed.length)
    await db.upsertMany("workout_presets", changed.map((p) => ({ ...p, exercises: p.exercises.map((x) => (sameName(x.name, t.name) ? { ...x, name: target } : x)) })));
  versions.bump("exercises", "workout_presets", "exercise_templates");
  // Undo: exactly these logs and routines get their old name back, and the exercise its library row
  return async () => {
    await save("exercise_templates", t);
    if (logs.length) await db.upsertMany("exercises", logs);
    if (changed.length) await db.upsertMany("workout_presets", changed);
    versions.bump("exercises", "workout_presets", "exercise_templates");
  };
}
export const setTemplateCategory = (t: ExerciseTemplate, category: string) => save("exercise_templates", { ...t, category });
export const deleteTemplate = (t: ExerciseTemplate) => remove("exercise_templates", { id: t.id });

/** Medals start over from today (the log stays); returns the old date for Undo. */
export async function resetAchievements(): Promise<string> {
  const old = prefs.str("achievements_since", "");
  await prefs.set("achievements_since", "string", clock.today);
  return old;
}
export const restoreAchievementsSince = (d: string) => prefs.set("achievements_since", "string", d || null);

