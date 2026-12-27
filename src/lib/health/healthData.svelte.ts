// What Health shows, re-read when its tables change or the day rolls over.
import { addDays, clock } from "../dates.svelte";
import { list, versions } from "../data/live.svelte";
import { emptyRecord, getRecord, type DailyRecord } from "../data/records";
import { computeAchievements, type AchievementsState, type Exercise, type ExerciseTemplate, type WorkoutPreset } from "../data/workouts";
import { prefs } from "../prefs.svelte";
import type { SkincareProduct, SkincareRoutine } from "../data/routines";
import type { FastingSession } from "../data/trends";

const HISTORY_COLUMNS = [
  "dateId", "weightLogKg", "sleepHours", "calories", "protein", "waterIntakeMl", "waterGoalMl",
  "completedSupplementsJson", "completedSkincareRoutinesJson", "measurementsJson",
];

class HealthData {
  record = $state<DailyRecord>(emptyRecord(""));
  /** The whole workout log (small: a few hundred rows a year) for history, PRs and medals */
  exercises = $state<Exercise[]>([]);
  templates = $state<ExerciseTemplate[]>([]);
  presets = $state<WorkoutPreset[]>([]);
  routines = $state<SkincareRoutine[]>([]);
  products = $state<SkincareProduct[]>([]);
  /** The last 7 days' records, oldest first (sleep average) */
  week = $state<DailyRecord[]>([]);
  /** Every day's record, oldest first (trends, streaks, measurements): only HISTORY_COLUMNS are filled */
  history = $state.raw<DailyRecord[]>([]);
  fasts = $state<FastingSession[]>([]);
  /** Journal days and their mood (0 = none), for the mood chart and journal streak */
  journal = $state<{ dateId: string; mood: number }[]>([]);
  loaded = $state(false);

  today = $derived(this.exercises.filter((e) => e.dateId === clock.today).sort((a, b) => a.id - b.id));
  achievements: AchievementsState = $derived(
    computeAchievements(this.exercises, this.templates, prefs.str("achievements_since", ""), clock.today),
  );

  track() {
    $effect(() => {
      const today = clock.today;
      versions.of("daily_records");
      getRecord(today).then((r) => (this.record = r));
    });
    $effect(() => {
      const today = clock.today;
      versions.of("daily_records");
      list<DailyRecord>("daily_records", { range: ["dateId", addDays(today, -6), today], order: "dateId" }).then((r) => (this.week = r));
    });
    $effect(() => {
      const today = clock.today;
      versions.of("daily_records");
      // Only what charts, streaks and measurements use (not the meal and water logs of every day)
      list<DailyRecord>("daily_records", { range: ["dateId", "", today], order: "dateId", columns: HISTORY_COLUMNS }).then(
        (r) => (this.history = r),
      );
    });
    $effect(() => {
      versions.of("fasting_sessions");
      list<FastingSession>("fasting_sessions", { order: "endMillis", desc: true }).then((f) => (this.fasts = f));
    });
    $effect(() => {
      const today = clock.today;
      versions.of("diary_notes");
      list<{ dateId: string; mood: number }>("diary_notes", { range: ["dateId", "", today], columns: ["dateId", "mood"] }).then(
        (n) => (this.journal = n.map((x) => ({ dateId: x.dateId, mood: x.mood }))),
      );
    });
    $effect(() => {
      versions.of("skincare_routines");
      versions.of("skincare_products");
      Promise.all([list<SkincareRoutine>("skincare_routines", { order: "id" }), list<SkincareProduct>("skincare_products", { order: "name" })]).then(
        ([r, p]) => {
          this.routines = r;
          this.products = p;
        },
      );
    });
    $effect(() => {
      versions.of("exercises");
      versions.of("exercise_templates");
      versions.of("workout_presets");
      Promise.all([
        list<Exercise>("exercises"),
        list<ExerciseTemplate>("exercise_templates", { order: "name" }),
        list<WorkoutPreset>("workout_presets", { order: "id" }),
      ]).then(([e, t, p]) => {
        this.exercises = e;
        this.templates = t;
        this.presets = p;
        this.loaded = true;
      });
    });
  }
}

export const health = new HealthData();
