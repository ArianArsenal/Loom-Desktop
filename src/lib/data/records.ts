// One row per (logical) day: water, macros, meals, skincare/supplement ticks… (DailyRecord)
import { list, save } from "./live.svelte";

export interface DailyRecord {
  dateId: string;
  waterIntakeMl: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  completedSkincareRoutinesJson: string;
  completedSkincareStepsJson: string;
  consumedFoodsJson: string;
  waterLogsJson: string;
  diaryEntry: string;
  weightLogKg: number;
  sleepHours: number;
  sleepRating: number;
  measurementsJson: string;
  completedSupplementsJson: string;
  waterGoalMl: number;
}

export const emptyRecord = (dateId: string): DailyRecord => ({
  dateId, waterIntakeMl: 0, calories: 0, protein: 0, carbs: 0, fats: 0,
  completedSkincareRoutinesJson: "[]", completedSkincareStepsJson: "[]", consumedFoodsJson: "[]",
  waterLogsJson: "[]", diaryEntry: "", weightLogKg: 0, sleepHours: 0, sleepRating: 0,
  measurementsJson: "{}", completedSupplementsJson: "[]", waterGoalMl: 0,
});

export async function getRecord(dateId: string): Promise<DailyRecord> {
  const [r] = await list<DailyRecord>("daily_records", { eq: { dateId } });
  return r ?? emptyRecord(dateId);
}

// Edits run one after another, each on the freshest copy (like the phone's recordLock)
let queue: Promise<unknown> = Promise.resolve();

export function editRecord(dateId: string, transform: (r: DailyRecord) => DailyRecord): Promise<DailyRecord> {
  const run = queue.then(async () => save<DailyRecord>("daily_records", transform(await getRecord(dateId))));
  queue = run.catch(() => {});
  return run;
}
