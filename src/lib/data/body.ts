// Body & Goals: the phone's target formula (UserPreferences.recalculateTargets) and profile actions.
// Kotlin does this in 32-bit floats; Math.fround keeps every step the same so targets match exactly.
import { clock } from "../dates.svelte";
import { laptop, prefs } from "../prefs.svelte";
import { editRecord } from "./records";
import { doneSets, type Exercise } from "./workouts";

// ---- Today's targets, the same on every page (Body & Goals, Nutrition, Home, Calendar)

/** The calorie target before a profile sets one (the phone's default) */
export const DEFAULT_CALORIES = 2800;
export interface Targets {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}
export const baseTargets = (): Targets => ({
  calories: prefs.int("target_calories", DEFAULT_CALORIES), protein: prefs.int("target_protein", 140),
  carbs: prefs.int("target_carbs", 350), fats: prefs.int("target_fats", 75),
});
/** A day with a finished set is a training day (planned rows don't count) */
export const trainedOn = (exercises: Exercise[], dateId: string) => exercises.some((e) => e.dateId === dateId && doneSets(e).length > 0);
/** Train or Rest: picked by hand on Body & Goals for that day, else from the workouts */
export function cyclingDay(dateId: string, trained: boolean): "Train" | "Rest" {
  const [day, tab] = laptop.str("calorie_cycling_day").split(":");
  if (day === dateId && (tab === "Train" || tab === "Rest")) return tab;
  return trained ? "Train" : "Rest";
}
export const setCyclingDay = (dateId: string, tab: "Train" | "Rest") => laptop.set("calorie_cycling_day", "string", `${dateId}:${tab}`);
/** With calorie cycling on (and targets not typed by hand), 10 % of calories move between training and rest days, through carbs only. */
export function targetsFor(dateId: string, trained: boolean): Targets {
  const t = baseTargets();
  // Targets typed by hand are used exactly as typed, every day
  if (!prefs.bool("bio_calorie_cycling") || targetsByHand()) return t;
  const shift = Math.round(t.calories * 0.1) * (cyclingDay(dateId, trained) === "Train" ? 1 : -1);
  return { ...t, calories: t.calories + shift, carbs: Math.max(0, t.carbs + Math.trunc(shift / 4)) };
}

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

/** Age on a day from a birth date ("YYYY-MM-DD") */
export function ageFrom(birth: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth);
  if (!m) return null;
  let age = today.getFullYear() - +m[1];
  if (today.getMonth() + 1 < +m[2] || (today.getMonth() + 1 === +m[2] && today.getDate() < +m[3])) age--;
  return age >= 0 && age < 130 ? age : null;
}
/** With a birth date saved (laptop only), the profile's age follows it, and so do the targets */
export async function syncAge() {
  const age = ageFrom(laptop.str("birth_date"));
  if (age === null || !profileSet() || age === prefs.int("bio_age", -1)) return;
  await prefs.set("bio_age", "int", age);
  await saveTargets(bio());
}

/** Targets typed by hand (Body & Goals): weigh-ins and profile changes leave them alone */
export const targetsByHand = () => laptop.bool("targets_manual");
export async function setTargetsByHand(t: Targets | null) {
  await laptop.set("targets_manual", "bool", !!t);
  if (t) {
    await prefs.set("target_calories", "int", Math.round(t.calories));
    await prefs.set("target_protein", "int", Math.round(t.protein));
    await prefs.set("target_carbs", "int", Math.round(t.carbs));
    await prefs.set("target_fats", "int", Math.round(t.fats));
  } else if (profileSet()) await saveTargets(bio());
}

async function saveTargets(b: Bio) {
  if (targetsByHand()) return;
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
