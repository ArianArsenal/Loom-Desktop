// What Health shows, re-read when its tables change or the day rolls over.
import { clock } from "../dates.svelte";
import { list, versions } from "../data/live.svelte";
import { emptyRecord, getRecord, type DailyRecord } from "../data/records";
import { computeAchievements, type AchievementsState, type Exercise, type ExerciseTemplate, type WorkoutPreset } from "../data/workouts";
import { prefs } from "../prefs.svelte";

class HealthData {
  record = $state<DailyRecord>(emptyRecord(""));
  /** The whole workout log (small: a few hundred rows a year) for history, PRs and medals */
  exercises = $state<Exercise[]>([]);
  templates = $state<ExerciseTemplate[]>([]);
  presets = $state<WorkoutPreset[]>([]);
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
