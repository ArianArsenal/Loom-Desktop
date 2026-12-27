// Logging meals (port of data/food/FoodLogger.kt and FoodShortcuts.quickFoods)
import { foods } from "../api";
import { addDays, clock, stamp } from "../dates.svelte";
import { prefs } from "../prefs.svelte";
import { decodeList, list, save, uuid } from "./live.svelte";
import { editRecord, type DailyRecord } from "./records";

export interface FoodItem {
  id: number;
  name: string;
  servingUnit: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  isUserCreated: boolean;
}
export interface ConsumedFoodLog {
  id: string;
  foodName: string;
  emoji: string;
  servings: number;
  servingUnit: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  timestamp: number;
  /** Laptop only (the phone keeps whole numbers and skips this): one serving exactly, so changing the
   * servings later recomputes from it instead of from rounded totals */
  perServing?: { calories: number; protein: number; carbs: number; fats: number };
}

export const MANUAL_ENTRY = "Manual Entry";
export const ADJUSTMENT = "Adjustment";

export function mealEmoji(ts: number) {
  const h = new Date(ts).getHours();
  if (h >= 5 && h <= 9) return "🍳";
  if (h >= 10 && h <= 12) return "🍎";
  if (h >= 13 && h <= 15) return "🍛";
  if (h >= 16 && h <= 19) return "☕";
  if (h >= 20 && h <= 23) return "🍲";
  return "🌙";
}

const add = (r: DailyRecord, log: ConsumedFoodLog): DailyRecord => ({
  ...r,
  calories: r.calories + log.calories,
  protein: r.protein + log.protein,
  carbs: r.carbs + log.carbs,
  fats: r.fats + log.fats,
  consumedFoodsJson: JSON.stringify([...decodeList<ConsumedFoodLog>(r.consumedFoodsJson), log]),
});

export function logFood(food: FoodItem, servings: number, dateId = clock.today) {
  const now = stamp(dateId);
  const r = (v: number) => Math.round(v * servings);
  const log: ConsumedFoodLog = {
    id: uuid(), foodName: food.name, emoji: mealEmoji(now), servings, servingUnit: food.servingUnit,
    calories: r(food.calories), protein: r(food.protein), carbs: r(food.carbs), fats: r(food.fats), timestamp: now,
    perServing: { calories: food.calories, protein: food.protein, carbs: food.carbs, fats: food.fats },
  };
  return editRecord(dateId, (rec) => add(rec, log));
}

export function logManual(name: string, calories: number, protein: number, carbs: number, fats: number, dateId = clock.today) {
  const log: ConsumedFoodLog = {
    id: uuid(), foodName: name.trim() || MANUAL_ENTRY, emoji: "✍️", servings: 1, servingUnit: "serving",
    calories: Math.round(calories), protein: Math.round(protein), carbs: Math.round(carbs), fats: Math.round(fats), timestamp: stamp(dateId),
    perServing: { calories, protein, carbs, fats },
  };
  return editRecord(dateId, (rec) => add(rec, log));
}

export const restoreMeal = (log: ConsumedFoodLog, dateId = clock.today) => editRecord(dateId, (rec) => add(rec, log));

export function removeMeal(logId: string, dateId = clock.today) {
  return editRecord(dateId, (r) => {
    const logs = decodeList<ConsumedFoodLog>(r.consumedFoodsJson);
    const gone = logs.find((l) => l.id === logId);
    if (!gone) return r;
    return {
      ...r,
      calories: Math.max(0, r.calories - gone.calories),
      protein: Math.max(0, r.protein - gone.protein),
      carbs: Math.max(0, r.carbs - gone.carbs),
      fats: Math.max(0, r.fats - gone.fats),
      consumedFoodsJson: JSON.stringify(logs.filter((l) => l.id !== logId)),
    };
  });
}

/** A logged meal with new servings; macros come from one serving (kept exactly when the laptop logged it). */
export function changeServings(log: ConsumedFoodLog, servings: number, dateId = clock.today) {
  const old = log.servings > 0 ? log.servings : 1;
  const one = log.perServing ?? { calories: log.calories / old, protein: log.protein / old, carbs: log.carbs / old, fats: log.fats / old };
  const s = (v: number) => Math.round(v * servings);
  const updated: ConsumedFoodLog = {
    ...log, servings, perServing: one, calories: s(one.calories), protein: s(one.protein), carbs: s(one.carbs), fats: s(one.fats),
  };
  return editRecord(dateId, (r) => {
    const logs = decodeList<ConsumedFoodLog>(r.consumedFoodsJson);
    const prev = logs.find((l) => l.id === log.id);
    if (!prev) return r;
    return {
      ...r,
      calories: Math.max(0, r.calories - prev.calories + updated.calories),
      protein: Math.max(0, r.protein - prev.protein + updated.protein),
      carbs: Math.max(0, r.carbs - prev.carbs + updated.carbs),
      fats: Math.max(0, r.fats - prev.fats + updated.fats),
      consumedFoodsJson: JSON.stringify(logs.map((l) => (l.id === log.id ? updated : l))),
    };
  });
}

export type FoodLang = "all" | "en" | "fa";
/** One result per food (its servings show once it's picked); lang keeps to English or Persian names. */
/** Search results, best first (see search_foods in Rust); your favourite foods come before the rest. */
export async function searchFoods(text: string, lang: FoodLang = "all"): Promise<FoodItem[]> {
  const found = (await foods.search(text, 150, lang)) as FoodItem[];
  const seen = new Set<string>();
  const favs = new Set(prefs.json<string[]>("favorite_foods", []));
  const unique = found.filter((f) => !seen.has(f.name) && seen.add(f.name));
  return [...unique.filter((f) => favs.has(f.name)), ...unique.filter((f) => !favs.has(f.name))].slice(0, 50);
}
const PERSIAN = /[\u0600-\u06FF]/;
export const isPersianFood = (name: string) => PERSIAN.test(name);

/** Variants of one food (same name, different serving units). */
export const variantsOf = (name: string) => list<FoodItem>("food_items", { eq: { name } });

/** Shown when the search is empty: favourites first, then foods eaten in the last two weeks. */
export async function quickFoods(): Promise<FoodItem[]> {
  const favs = prefs.json<string[]>("favorite_foods", []).slice().sort();
  const records = await list<DailyRecord>("daily_records", { range: ["dateId", addDays(clock.today, -14), clock.today] });
  const recent = records
    .flatMap((r) => decodeList<ConsumedFoodLog>(r.consumedFoodsJson))
    .filter((l) => l.foodName !== MANUAL_ENTRY && l.foodName !== ADJUSTMENT)
    .sort((a, b) => b.timestamp - a.timestamp)
    .map((l) => l.foodName);
  const names = [...new Set([...favs, ...recent])].slice(0, 30);
  const found: FoodItem[] = [];
  for (const n of names) {
    const [f] = await list<FoodItem>("food_items", { eq: { name: n }, limit: 1 });
    if (f) found.push(f);
  }
  return found;
}

export async function toggleFavorite(name: string) {
  const favs = new Set(prefs.json<string[]>("favorite_foods", []));
  if (favs.has(name)) favs.delete(name);
  else favs.add(name);
  await prefs.set("favorite_foods", "stringSet", JSON.stringify([...favs]));
}

export const addToPantry = (f: Omit<FoodItem, "id" | "isUserCreated">) =>
  save<FoodItem>("food_items", { ...f, id: 0, name: f.name.trim(), servingUnit: f.servingUnit.trim(), isUserCreated: true });

/** "100 g", "1.5 cups" etc.: drops a pointless ".0" */
export const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

// ---- Shortcuts: copy a day's meals, meal templates ("meal_templates" setting)

export interface MealTemplate {
  name: string;
  logs: ConsumedFoodLog[];
}
/** The one hand-made "Adjustment" entry a day can have (Calendar's macro edit) */
const ADJUSTMENT_ID = "adjustment";
const isAdjustment = (l: ConsumedFoodLog) => l.id === ADJUSTMENT_ID;

export const mealTemplates = () => prefs.json<MealTemplate[]>("meal_templates", []);

async function addLogs(logs: ConsumedFoodLog[], dateId: string) {
  const now = Date.now();
  for (const l of logs.filter((x) => !isAdjustment(x))) await restoreMeal({ ...l, id: uuid(), timestamp: now }, dateId);
}

export interface Totals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}
/** The meals plus one "Adjustment" entry so they add up to `target` (none when they already do). */
export function withAdjustment(meals: ConsumedFoodLog[], target: Totals, timestamp: number): ConsumedFoodLog[] {
  const real = meals.filter((l) => !isAdjustment(l));
  const sum = (k: keyof Totals) => target[k] - real.reduce((a, l) => a + l[k], 0);
  const diff = { calories: sum("calories"), protein: sum("protein"), carbs: sum("carbs"), fats: sum("fats") };
  if (!diff.calories && !diff.protein && !diff.carbs && !diff.fats) return real;
  const old = meals.find(isAdjustment);
  return [...real, { id: ADJUSTMENT_ID, foodName: ADJUSTMENT, emoji: "✏️", servings: 1, servingUnit: "serving", ...diff, timestamp: old?.timestamp ?? timestamp }];
}
/** Hand-edited day totals (Calendar); the meal list gets an "Adjustment" entry so it still adds up. */
export const setTotals = (target: Totals, dateId: string) =>
  editRecord(dateId, (r) => ({
    ...r, ...target,
    consumedFoodsJson: JSON.stringify(withAdjustment(decodeList<ConsumedFoodLog>(r.consumedFoodsJson), target, stamp(dateId))),
  }));

/** Re-logs every meal of `fromDateId` today; returns how many were copied. */
export async function copyMeals(fromDateId: string, toDateId = clock.today): Promise<number> {
  const [rec] = await list<{ consumedFoodsJson: string }>("daily_records", { eq: { dateId: fromDateId } });
  const logs = decodeList<ConsumedFoodLog>(rec?.consumedFoodsJson).filter((l) => !isAdjustment(l));
  await addLogs(logs, toDateId);
  return logs.length;
}

/** Saves today's meals as a template (replacing one with the same name); false when there's nothing to save. */
export async function saveMealTemplate(name: string, fromDateId = clock.today): Promise<boolean> {
  const [rec] = await list<{ consumedFoodsJson: string }>("daily_records", { eq: { dateId: fromDateId } });
  const logs = decodeList<ConsumedFoodLog>(rec?.consumedFoodsJson).filter((l) => !isAdjustment(l));
  const clean = name.trim();
  if (!logs.length || !clean) return false;
  await prefs.setJson("meal_templates", [...mealTemplates().filter((t) => t.name.toLowerCase() !== clean.toLowerCase()), { name: clean, logs }]);
  return true;
}
export const applyMealTemplate = (t: MealTemplate) => addLogs(t.logs, clock.today);
export const deleteMealTemplate = (name: string) => prefs.setJson("meal_templates", mealTemplates().filter((t) => t.name !== name));
