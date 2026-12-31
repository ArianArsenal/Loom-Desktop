// Everything Home shows, re-read when its tables change or the day rolls over.
import { addDays, clock, dayStartMillis } from "../dates.svelte";
import { db } from "../api";
import { checksByHabit, type Habit, type HabitCheck } from "../data/habits";
import { list, versions } from "../data/live.svelte";
import { placeTags, scoped } from "../data/tags";
import { getRecord, emptyRecord, type DailyRecord } from "../data/records";
import { pinnedRoutines, type SkincareRoutine } from "../data/routines";
import type { Task, TaskSection } from "../data/tasks";
import type { Birthday } from "../data/birthdays";
import { trainedOn } from "../data/body";
import type { Exercise } from "../data/workouts";

export interface NoteTag {
  name: string;
  colorHex: string;
}

class HomeData {
  record = $state<DailyRecord>(emptyRecord(""));
  habits = $state<Habit[]>([]);
  checks = $state<Map<number, Set<string>>>(new Map());
  /** Open tasks and the ones done today (all done ones too while `showAllDone`) */
  tasks = $state.raw<Task[]>([]);
  /** Done before today, so not in `tasks` unless `showAllDone` */
  doneHidden = $state(0);
  showAllDone = $state(false);
  sections = $state<TaskSection[]>([]);
  routines = $state<SkincareRoutine[]>([]);
  tagRows = $state<NoteTag[]>([]);
  /** The Tasks tags (Spaces and Diary keep their own) */
  tags = $derived(scoped(this.tagRows, "task"));
  birthdays = $state<Birthday[]>([]);
  /** A set was finished today (calorie cycling's training day) */
  trainedToday = $state(false);

  /** Starts the reloads; call once from a component (effects need a component to live in). */
  track() {
    $effect(() => {
      const today = clock.today;
      versions.of("exercises");
      list<Exercise>("exercises", { eq: { dateId: today } }).then((e) => (this.trainedToday = trainedOn(e, today)));
    });
    $effect(() => {
      versions.of("birthdays");
      list<Birthday>("birthdays").then((b) => (this.birthdays = b));
    });
    $effect(() => {
      const today = clock.today;
      versions.of("daily_records");
      getRecord(today).then((r) => (this.record = r));
    });
    $effect(() => {
      const today = clock.today;
      versions.of("habits");
      versions.of("habit_checks");
      Promise.all([
        list<Habit>("habits", { order: "orderIndex" }),
        // A year of checks is enough for streaks (capped at 365 days) and the week strip
        list<HabitCheck>("habit_checks", { range: ["dateId", addDays(today, -366), addDays(today, 7)] }),
      ]).then(([h, c]) => {
        this.habits = h;
        this.checks = checksByHabit(c);
      });
    });
    $effect(() => {
      // Years of finished tasks stay in the database: only open ones and today's done ones are read
      const start = dayStartMillis(clock.today);
      const all = this.showAllDone;
      versions.of("tasks");
      versions.of("task_sections");
      versions.of("note_tags");
      const done = { isCompleted: true };
      Promise.all([
        list<Task>("tasks", { eq: { isCompleted: false } }),
        list<Task>("tasks", all ? { eq: done } : { eq: done, range: ["completionDateMillis", start, Number.MAX_SAFE_INTEGER] }),
        db.count("tasks", { eq: done, range: ["completionDateMillis", start, Number.MAX_SAFE_INTEGER] }),
        db.count("tasks", { eq: done }),
        list<TaskSection>("task_sections", { order: "orderIndex" }),
        list<NoteTag>("note_tags"),
      ]).then(([open, finished, doneToday, doneAll, s, g]) => {
        this.tasks = [...open, ...finished];
        this.doneHidden = doneAll - doneToday;
        this.sections = s;
        this.tagRows = g;
        placeTags(g);
      });
    });
    $effect(() => {
      versions.of("skincare_routines");
      pinnedRoutines().then((r) => (this.routines = r));
    });
  }
}

export const home = new HomeData();
