// Body & Goals: the phone's target formula (UserPreferences.recalculateTargets) and profile actions.
// Kotlin does this in 32-bit floats; Math.fround keeps every step the same so targets match exactly.
import { clock } from "../dates.svelte";
import { prefs } from "../prefs.svelte";
import { editRecord } from "./records";

export const ACTIVITIES = ["Sedentary", "Light", "Moderate", "Active", "Very Active"];
export const GOALS = ["Lose Weight", "Maintain", "Build Muscle"];
export const DIETS = ["Balanced", "High Protein", "Low Carb", "Keto"];
const FACTOR: Record<string, number> = { Sedentary: 1.2, Light: 1.375, Moderate: 1.55, Active: 1.725, "Very Active": 1.9 };

export interface Bio {
  weight: number;
  height: number;
  age: number;
  gender: string;
  activity: string;
  goal: string;
  bodyFat: number;
  diet: string;
}
export interface Targets {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

const f = Math.fround;
const toInt = (v: number) => Math.trunc(v);

/** Resting calories: Katch-McArdle with body fat, else Mifflin-St Jeor. */
export function bmrOf(b: Bio): number {
  if (b.bodyFat > 0) return f(f(370) + f(f(21.6) * f(b.weight * f(f(1) - f(b.bodyFat / 100)))));
  const base = f(f(f(10 * b.weight) + f(f(6.25) * b.height)) - f(5 * b.age));
  return b.gender === "Male" ? f(base + 5) : f(base - 161);
}
export const activityFactor = (a: string) => FACTOR[a] ?? 1.2;

export function calcTargets(b: Bio): Targets {
  let tdee = f(bmrOf(b) * f(activityFactor(b.activity)));
  tdee = f(tdee + (b.goal === "Lose Weight" ? -500 : b.goal === "Build Muscle" ? 300 : 0));
  const cals = toInt(tdee);
  let protein: number, fats: number, carbs: number;
  if (b.diet === "High Protein") {
    protein = toInt(f(b.weight * f(2.6)));
    fats = toInt(f(b.weight * f(0.8)));
    carbs = Math.max(0, toInt((cals - protein * 4 - fats * 9) / 4));
  } else if (b.diet === "Low Carb") {
    protein = toInt(f(b.weight * f(2.2)));
    carbs = toInt(f(b.weight * f(1.0)));
    fats = Math.max(0, toInt((cals - protein * 4 - carbs * 4) / 9));
  } else if (b.diet === "Keto") {
    carbs = toInt(f(f(cals * f(0.05)) / 4));
    protein = toInt(f(f(cals * f(0.25)) / 4));
    fats = Math.max(0, toInt((cals - protein * 4 - carbs * 4) / 9));
  } else {
    protein = toInt(f(b.weight * f(2.2)));
    fats = toInt(f(b.weight * f(0.8)));
    carbs = Math.max(0, toInt((cals - protein * 4 - fats * 9) / 4));
  }
  return { calories: cals, protein, carbs, fats };
}

/** The profile as stored (the phone's defaults when unset). */
export function bio(): Bio {
  return {
    weight: prefs.int("bio_weight", 70), height: prefs.int("bio_height", 175), age: prefs.int("bio_age", 21),
    gender: prefs.str("bio_gender", "Male"), activity: prefs.str("bio_activity", "Moderate"), goal: prefs.str("bio_goal", "Maintain"),
    bodyFat: prefs.int("bio_body_fat", 0), diet: prefs.str("bio_diet_type", "Balanced"),
  };
}
export const profileSet = () => prefs.values["bio_weight"] !== undefined;

async function saveTargets(b: Bio) {
  const t = calcTargets(b);
  await prefs.set("target_calories", "int", t.calories);
  await prefs.set("target_protein", "int", t.protein);
  await prefs.set("target_carbs", "int", t.carbs);
  await prefs.set("target_fats", "int", t.fats);
}

/** Edit profile: a new goal or phase length starts a new phase from today (as on the phone). */
export async function saveBio(b: Bio, phaseWeeks: number, cycling: boolean) {
  const previousWeight = prefs.values["bio_weight"] ? prefs.int("bio_weight") : null;
  const currentWeeks = prefs.int("bio_phase_weeks", 12);
  const goalChanged = prefs.values["bio_goal"] !== undefined && prefs.str("bio_goal") !== b.goal;
  await prefs.set("bio_weight", "float", b.weight);
  await prefs.set("bio_height", "int", b.height);
  await prefs.set("bio_age", "int", b.age);
  await prefs.set("bio_gender", "string", b.gender);
  await prefs.set("bio_activity", "string", b.activity);
  await prefs.set("bio_body_fat", "float", b.bodyFat);
  await prefs.set("bio_diet_type", "string", b.diet);
  await prefs.set("bio_calorie_cycling", "bool", cycling);
  if (currentWeeks !== phaseWeeks || goalChanged) {
    await prefs.set("bio_phase_weeks", "int", phaseWeeks);
    await prefs.set("bio_phase_start", "long", Date.now());
    await prefs.set("bio_phase_start_weight", "float", b.weight);
  } else if (prefs.values["bio_phase_start_weight"] === undefined) {
    await prefs.set("bio_phase_start_weight", "float", previousWeight ?? b.weight);
  }
  await prefs.set("bio_goal", "string", b.goal);
  await saveTargets(b);
}

/** Today's weight also becomes the profile weight, and the targets follow it. */
export async function logWeight(kg: number) {
  await editRecord(clock.today, (r) => ({ ...r, weightLogKg: kg }));
  if (kg <= 0) return;
  if (prefs.values["bio_phase_start_weight"] === undefined) await prefs.set("bio_phase_start_weight", "float", prefs.int("bio_weight", kg));
  await prefs.set("bio_weight", "float", kg);
  await saveTargets({ ...bio(), weight: kg });
}
/** A weigh-in on any day; only today's also updates the profile and targets (as on the phone). */
export const logWeightOn = (kg: number, dateId: string) => (dateId === clock.today ? logWeight(kg) : editRecord(dateId, (r) => ({ ...r, weightLogKg: kg })));
export const removeWeight = (dateId: string) => editRecord(dateId, (r) => ({ ...r, weightLogKg: 0 }));
export const removeTodayWeight = () => editRecord(clock.today, (r) => ({ ...r, weightLogKg: 0 }));
export const restoreWeight = (kg: number, dateId: string) => editRecord(dateId, (r) => ({ ...r, weightLogKg: kg }));

export function bmiLabel(bmi: number): [string, string] {
  if (bmi < 18.5) return ["Underweight", "#E57373"];
  if (bmi < 25) return ["Healthy", "var(--primary)"];
  if (bmi < 30) return ["Overweight", "#FFA726"];
  return ["Obese", "#E57373"];
}
