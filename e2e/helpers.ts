// Shared test helpers: a realistic backup built around "today", app calls and small UI helpers.
import { browser, $, $$, expect } from "@wdio/globals";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".data");

const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayOffset = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const today = () => dayOffset(0);
const DAY_CODES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
export const todayCode = () => DAY_CODES[new Date().getDay()];
export const otherDayCode = () => DAY_CODES[(new Date().getDay() + 3) % 7];

/** The test backup: rollover 0 so "today" is the calendar day while tests run (any hour). */
export function fixture(over: Record<string, any> = {}) {
  const long = Date.now() - 40 * 86_400_000;
  const routineProducts = (names: string[]) =>
    JSON.stringify(names.map((n, i) => ({ id: i + 1, name: n, brand: "", details: "", timeOfUseEmoji: "☀️/🌙", frequency: "Daily" })));
  return {
    backupVersion: 2,
    dailyRecords: [
      {
        dateId: today(), waterIntakeMl: 500, calories: 900, protein: 50, carbs: 100, fats: 20,
        completedSkincareRoutinesJson: "[]", completedSkincareStepsJson: "[]",
        consumedFoodsJson: JSON.stringify([
          { id: "m1", foodName: "Oats", emoji: "🍳", servings: 1, servingUnit: "1 bowl", calories: 400, protein: 20, carbs: 60, fats: 8, timestamp: Date.now() - 3_600_000 },
          { id: "m2", foodName: "Chicken", emoji: "🍛", servings: 2, servingUnit: "100 g", calories: 500, protein: 30, carbs: 40, fats: 12, timestamp: Date.now() - 1_800_000 },
        ]),
        waterLogsJson: JSON.stringify([
          { id: "w1", containerName: "Glass", emoji: "LocalDrink", amountMl: 250, hydrationFactor: 1, timestamp: Date.now() - 7_200_000 },
          { id: "w2", containerName: "Glass", emoji: "LocalDrink", amountMl: 250, hydrationFactor: 1, timestamp: Date.now() - 3_600_000 },
        ]),
        diaryEntry: "", weightLogKg: 0, sleepHours: 0, sleepRating: 0, measurementsJson: "{}", completedSupplementsJson: "[]", waterGoalMl: 0,
      },
    ],
    tasks: [
      { id: 1, title: "Overdue report", description: "", targetDate: dayOffset(-2), isCompleted: false, status: "TO DO", priority: 5, tagsJson: "[]", sectionId: 1, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 2, title: "Due today task", description: "", targetDate: today(), isCompleted: false, status: "IN PROGRESS", priority: 3, tagsJson: "[]", sectionId: 1, subtasksJson: JSON.stringify([{ id: "s1", title: "First step", isCompleted: false }, { id: "s2", title: "Second step", isCompleted: true }]), isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 3, title: "Someday idea", description: "", targetDate: "", isCompleted: false, status: "TO DO", priority: 1, tagsJson: "[]", sectionId: 2, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 4, title: "Weekly review", description: "", targetDate: today(), isCompleted: false, status: "TO DO", priority: 2, tagsJson: "[]", sectionId: 2, subtasksJson: "[]", isRecurring: true, recurringInterval: "1 WEEKS", completionDateMillis: 0 },
      { id: 5, title: "Finished long ago", description: "", targetDate: dayOffset(-5), isCompleted: true, status: "DONE", priority: 3, tagsJson: "[]", sectionId: 1, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: Date.now() - 4 * 86_400_000 },
    ],
    taskSections: [
      { id: 1, name: "Uni", orderIndex: 0 },
      { id: 2, name: "Code", orderIndex: 1 },
    ],
    noteTags: [{ name: "University", colorHex: "#6B8E76" }],
    skincareProducts: [],
    skincareRoutines: [
      { id: 1, name: "Morning", productsJson: routineProducts(["Cleanser", "Moisturizer", "Sunscreen"]), isPinnedToHome: true },
      { id: 2, name: "Night", productsJson: JSON.stringify(["Cleanser", "Retinol"]), isPinnedToHome: true },
    ],
    foodItems: [{ id: 90001, name: "Test Shake", servingUnit: "1 glass", calories: 300, protein: 30, carbs: 20, fats: 10, isUserCreated: true }],
    notionSpaces: [],
    preferences: [
      { key: "user_name", type: "string", value: "Arian" },
      { key: "day_rollover_hour", type: "int", value: "0" },
      { key: "target_calories", type: "int", value: "2000" },
      { key: "target_protein", type: "int", value: "150" },
      { key: "target_carbs", type: "int", value: "200" },
      { key: "target_fats", type: "int", value: "60" },
      { key: "water_daily_goal", type: "int", value: "1000" },
      { key: "default_water_ml", type: "int", value: "250" },
      { key: "week_start", type: "string", value: "SATURDAY" },
      { key: "app_theme", type: "string", value: "Light" },
      { key: "favorite_foods", type: "stringSet", value: '["Test Shake"]' },
      {
        key: "supplements_roster", type: "string",
        value: JSON.stringify([
          { id: "sup1", name: "Vitamin D3", dosage: "2000 IU", category: "Supplement", timeOfUse: "Morning", recurrenceType: "DAILY", recurrenceValue: "", instruction: "None", isActive: true },
          { id: "sup2", name: "Zinc", dosage: "15 mg", category: "Supplement", timeOfUse: "Evening", recurrenceType: "SPECIFIC_DAYS", recurrenceValue: otherDayCode(), instruction: "None", isActive: true },
          { id: "sup3", name: "Paused", dosage: "", category: "Supplement", timeOfUse: "Morning", recurrenceType: "DAILY", recurrenceValue: "", instruction: "None", isActive: false },
        ]),
      },
    ],
    templatePrefs: [],
    reminderPrefs: [],
    habits: [
      { id: 1, name: "Read 20 min", emoji: "📖", area: "Mind", timeOfDay: "Evening", daysOfWeek: "", orderIndex: 0, archived: false, createdAt: long },
      { id: 2, name: "Gym", emoji: "🏋️", area: "Body", timeOfDay: "Afternoon", daysOfWeek: todayCode(), orderIndex: 1, archived: false, createdAt: long },
      { id: 3, name: "Not today habit", emoji: "🚫", area: "Body", timeOfDay: "Morning", daysOfWeek: otherDayCode(), orderIndex: 2, archived: false, createdAt: long },
      { id: 4, name: "Archived habit", emoji: "📦", area: "Mind", timeOfDay: "Morning", daysOfWeek: "", orderIndex: 3, archived: true, createdAt: long },
    ],
    // Read has been done the 3 days before today: a 3-day streak
    habitChecks: [1, 2, 3].map((n) => ({ habitId: 1, dateId: dayOffset(-n) })),
    fastingSessions: [],
    birthdays: [],
    ...over,
  };
}

/** The fixture plus three habits linked to water, skincare and supplements (ids 5, 6, 7). */
export function linkedFixture() {
  const f = fixture();
  const habit = (id: number, name: string, emoji: string) => ({
    id, name, emoji, area: "Body", timeOfDay: "Anytime", daysOfWeek: "", orderIndex: id, archived: false, createdAt: Date.now() - 40 * 86_400_000,
  });
  return {
    habits: [...f.habits, habit(5, "3L Water Daily", "💧"), habit(6, "Daily Skincare", "🧴"), habit(7, "Daily Pills", "💊")],
    preferences: [...f.preferences, { key: "habit_links", type: "string", value: '{"5":"water","6":"skincare","7":"supplements"}' }],
  };
}

export const isFullscreen = () => call<boolean>("plugin:window|is_fullscreen", { label: "main" });

/** The fixture plus a workout history, routines, the exercise library and a body profile. */
export function healthFixture() {
  const f = fixture();
  const ex = (id: number, date: string, name: string, weight: number, reps: number, sets = 3, timed = false) => ({
    id, dateId: date, exerciseName: name, sets, reps: timed ? 0 : reps, weight: timed ? 0 : weight, weightListJson: "[]",
    isTimeBased: timed, durationInSeconds: timed ? reps : 0, isCompleted: true,
    setLogJson: JSON.stringify(Array.from({ length: sets }, () => ({ reps: timed ? 0 : reps, weight: timed ? 0 : weight, seconds: timed ? reps : 0, done: true }))),
  });
  const preset = (name: string, sets: number, reps: number, weight = 0) => ({ name, sets, reps, weight, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0 });
  return {
    exercises: [
      ex(1, dayOffset(-20), "Bench Press", 60, 5),
      ex(2, dayOffset(-10), "Bench Press", 70, 5),
      ex(3, dayOffset(-10), "Push-ups", 0, 20, 2),
    ],
    exerciseTemplates: [
      { id: 1, name: "Bench Press", category: "Chest" },
      { id: 2, name: "Push-ups", category: "Chest" },
      { id: 3, name: "Squat", category: "Legs" },
      { id: 4, name: "Lateral Raises", category: "Shoulders" },
      { id: 5, name: "Neck Curl", category: "Other" },
    ],
    workoutPresets: [{ id: 3, presetName: "PPL – Push", exercises: [preset("Bench Press", 3, 8), preset("Lateral Raises", 2, 15)] }],
    preferences: [
      ...f.preferences.filter((p: any) => !p.key.startsWith("target_")),
      { key: "bio_weight", type: "float", value: "66.0" },
      { key: "bio_height", type: "int", value: "173" },
      { key: "bio_age", type: "int", value: "22" },
      { key: "bio_gender", type: "string", value: "Male" },
      { key: "bio_activity", type: "string", value: "Active" },
      { key: "bio_goal", type: "string", value: "Build Muscle" },
      { key: "bio_diet_type", type: "string", value: "Balanced" },
      { key: "bio_body_fat", type: "float", value: "0.0" },
      { key: "bio_phase_weeks", type: "int", value: "12" },
      { key: "bio_phase_start", type: "long", value: String(Date.now() - 10 * 86_400_000) },
      { key: "bio_phase_start_weight", type: "float", value: "65.0" },
      { key: "target_calories", type: "int", value: "3122" },
      { key: "target_protein", type: "int", value: "145" },
      { key: "target_carbs", type: "int", value: "518" },
      { key: "target_fats", type: "int", value: "52" },
    ],
  };
}

/** Calls a Rust command from the page. */
export function call<T = any>(cmd: string, args: Record<string, any> = {}): Promise<T> {
  return browser.executeAsync(
    (c: string, a: any, done: (v: any) => void) => {
      (window as any).__TAURI_INTERNALS__.invoke(c, a).then(done, (e: any) => done({ __error: String(e) }));
    },
    cmd,
    args,
  ) as Promise<T>;
}

/** Replaces all app data with the fixture (through the real import) and reloads the app. */
export async function loadFixture(over: Record<string, any> = {}) {
  const file = path.join(dataDir, `fixture-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(fixture(over)));
  const r = await call("backup_import", { path: file });
  if (r && typeof r === "object" && r.__error) throw new Error(r.__error);
  await reload();
}

export async function reload() {
  await browser.execute(() => location.reload());
  await $("main h1, main header h1").waitForExist({ timeout: 10_000 });
}

export const rows = (table: string, query: Record<string, any> = {}) => call<any[]>("db_list", { table, query });

/** Sets the window's content size (the app does it; WebDriver can't size Tauri windows). */
export async function resize(width: number, height: number) {
  await call("test_resize", { width, height });
  await browser.waitUntil(async () => Math.abs((await browser.execute(() => innerWidth)) - width) < 40, { timeout: 3000 });
}

export async function go(href: string) {
  const link = $(`nav a[href="${href}"]`);
  if (await link.isExisting()) await link.click();
  // Pages without a sidebar link (Habits, a Calendar day): the app's own navigation
  else await browser.executeAsync((h: string, done: () => void) => (window as any).__loom.goto(h).then(done), href);
}

/**
 * How the card columns end: each column's bottom (page coordinates), where the page's content ends,
 * how far each title sits below its card's top, and which column each card is in.
 */
export const columnLayout = () =>
  browser.execute(() => {
    const main = document.querySelector("main")!;
    const pageBottom = Math.max(main.scrollHeight, main.clientHeight);
    const cols = [...document.querySelectorAll(".masonry .col")];
    return {
      filled: !!document.querySelector(".masonry.fill"),
      pageBottom,
      bottoms: cols.map((c) => {
        const cards = c.querySelectorAll("section.card");
        const last = cards[cards.length - 1];
        return last ? last.getBoundingClientRect().bottom + main.scrollTop : 0;
      }),
      titleGaps: [...document.querySelectorAll(".masonry section.card")].map(
        (card) => (card.querySelector("h2")?.getBoundingClientRect().top ?? card.getBoundingClientRect().top) - card.getBoundingClientRect().top,
      ),
      placement: Object.fromEntries(
        cols.flatMap((c, i) => [...c.querySelectorAll("section.card h2")].map((h) => [h.textContent ?? "", i])),
      ) as Record<string, number>,
    };
  });

/** Every column ends on the same line, at the bottom of the page (24 px padding), titles at the top. */
export async function expectColumnsFilled() {
  const l = await columnLayout();
  expect(l.filled).toBe(true);
  const top = Math.max(...l.bottoms);
  for (const b of l.bottoms) expect(Math.abs(b - top)).toBeLessThan(2);
  expect(Math.abs(l.pageBottom - 24 - top)).toBeLessThan(3);
  for (const g of l.titleGaps) expect(g).toBeLessThan(40);
  return l;
}

/** The Home card whose title is `title`. */
export const card = (title: string) => $(`//section[contains(@class,"card")][.//h2[normalize-space()="${title}"]]`);

export async function clickText(scope: WebdriverIO.Element | ChainablePromiseElement, text: string, tag = "*") {
  const el = await (scope as any).$(`.//${tag}[normalize-space()="${text}"]`);
  await el.click();
}

/** The check row (button role=checkbox) with this title inside `scope`. */
export const checkRow = (scope: any, title: string) =>
  scope.$(`.//button[@role="checkbox"][.//span[contains(@class,"title") and normalize-space()="${title}"]]`);

export async function expectChecked(el: any, checked: boolean) {
  await expect(el).toHaveAttribute("aria-checked", String(checked));
}

/** The open <dialog>. */
export const dialog = () => $("dialog[open]");

export const snackbarText = () => $("div.snack span");

type ChainablePromiseElement = ReturnType<typeof $>;
export { $, $$, browser, expect };
