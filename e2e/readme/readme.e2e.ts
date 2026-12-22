// The README's pictures, from made-up demo data (never the user's own):
//   npx wdio run e2e/wdio.conf.ts --spec e2e/readme/readme.e2e.ts
// Saves PNGs to docs/screenshots/. Not part of the normal test run (it lives outside specs/).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { $, browser, call, card, dataDir, dayOffset, fixture, go, loadFixture, reload, resize, today } from "../helpers";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "docs", "screenshots");
const DAY = 86_400_000;
const shot = async (name: string) => {
  await browser.pause(350);
  await browser.saveScreenshot(path.join(out, `${name}.png`));
};
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const setTheme = async (t: "Light" | "Dark") => {
  await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: t });
  await reload();
};

// ---- Demo data: "Sam", a student who trains push/pull/legs
const block = (type: string, p: Record<string, any> = {}) => ({
  id: crypto.randomUUID(), type, content: "", textFormats: [], secondaryContent: "", icon: "💡", url: "", isChecked: false, isExpanded: false,
  progress: 0, tableData: [], colWidths: [], rowHeights: [], calendarEvents: {}, kanbanColumns: [], sketchStrokes: [], children: [],
  galleryItems: [], pinnedTab: "", isLocked: false, ...p,
});
const space = (id: string, title: string, icon: string, banner: string, tags: string[], blocks: any[], ago = 0) => ({
  id, title, icon, bannerUrl: banner, updatedAt: Date.now() - ago, isPinned: false, tagsJson: JSON.stringify(tags), isPrivate: false, isDeleted: false, deletedAt: 0, blocks,
});
const card_ = (text: string, priority: number, tags: string[] = [], subtasks: [string, boolean][] = []) => ({
  id: crypto.randomUUID(), text, description: "", priority, tags, subtasks: subtasks.map(([t, c]) => ({ id: crypto.randomUUID(), text: t, isChecked: c })),
});
const event = (title: string, day: number, start: number, mins: number, color: string) =>
  block("TIMELINE_CARD", { content: title, secondaryContent: JSON.stringify({ dayIndex: day, startTimeMin: start * 60, durationMin: mins, colorHex: color }) });

function demo() {
  const f = fixture();
  /** n days ago at hh:mm */
  const at = (n: number, h: number, m = 0) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  const rec = (n: number) => {
    const meals = [
      { id: `b${n}`, foodName: "Oats with banana", emoji: "🥣", servings: 1, servingUnit: "1 bowl", calories: 420, protein: 16, carbs: 72, fats: 9, timestamp: at(n, 8, 10) },
      { id: `l${n}`, foodName: "Chicken rice bowl", emoji: "🍛", servings: 1, servingUnit: "1 plate", calories: 680, protein: 48, carbs: 80, fats: 16, timestamp: at(n, 12, 15) },
      { id: `s${n}`, foodName: "Greek yogurt", emoji: "🥛", servings: 1, servingUnit: "200 g", calories: 190, protein: 20, carbs: 8, fats: 8, timestamp: at(n, 10, 30) },
      // Past days have dinner too, and sizes change from day to day
      ...(n === 0 ? [] : [{ id: `d${n}`, foodName: "Salmon and potatoes", emoji: "🐟", servings: 1, servingUnit: "1 plate", calories: 520 + ((n * 53) % 9) * 45, protein: 38, carbs: 45 + ((n * 7) % 5) * 6, fats: 18, timestamp: at(n, 19, 30) }]),
      ...(n % 3 === 1 ? [{ id: `p${n}`, foodName: "Protein shake", emoji: "🥤", servings: 1, servingUnit: "1 glass", calories: 240, protein: 30, carbs: 12, fats: 4, timestamp: at(n, 18, 15) }] : []),
    ];
    const water = Array.from({ length: n === 0 ? 5 : 8 + (n % 3) }, (_, i) => ({
      id: `w${n}-${i}`, containerName: "Glass", emoji: "LocalDrink", amountMl: 250, hydrationFactor: 1, timestamp: Date.now() - n * DAY - (10 - i) * 3_600_000,
    }));
    return {
      dateId: dayOffset(-n), waterIntakeMl: water.reduce((a, w) => a + w.amountMl, 0),
      calories: meals.reduce((a, m) => a + m.calories, 0), protein: meals.reduce((a, m) => a + m.protein, 0),
      carbs: meals.reduce((a, m) => a + m.carbs, 0), fats: meals.reduce((a, m) => a + m.fats, 0),
      completedSkincareRoutinesJson: n === 0 ? '["Morning"]' : '["Morning","Night"]', completedSkincareStepsJson: "[]",
      consumedFoodsJson: JSON.stringify(meals), waterLogsJson: JSON.stringify(water),
      diaryEntry: "", weightLogKg: n % 3 === 0 ? 70.4 - n * 0.06 : 0, sleepHours: n === 0 ? 0 : Math.round((7.2 + 0.6 * Math.sin(n * 0.9) + 0.3 * Math.cos(n * 2.3)) * 4) / 4,
      sleepRating: n === 0 ? 0 : 3 + (n % 3), measurementsJson: "{}", completedSupplementsJson: n === 0 ? '["sup1"]' : '["sup1","sup2"]', waterGoalMl: 0,
    };
  };
  let exId = 1;
  const ex = (n: number, name: string, weight: number, reps: number, sets = 3) => ({
    id: exId++, dateId: dayOffset(-n), exerciseName: name, sets, reps, weight, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0, isCompleted: true,
    setLogJson: JSON.stringify(Array.from({ length: sets }, () => ({ reps, weight, seconds: 0, done: true }))),
  });
  const exercises = [];
  for (let w = 0; w < 4; w++) {
    const b = 21 - w * 7;
    exercises.push(ex(b + 1, "Bench Press", 60 + w * 2.5, 8), ex(b + 1, "Overhead Press", 35 + w * 2.5, 8), ex(b + 1, "Lateral Raises", 8, 15));
    exercises.push(ex(b, "Deadlift", 100 + w * 5, 5), ex(b, "Pull-ups", 0, 8 + w), ex(b, "Barbell Row", 55 + w * 2.5, 10));
    exercises.push(ex(b - 2, "Squat", 80 + w * 5, 6), ex(b - 2, "Romanian Deadlift", 70 + w * 2.5, 10));
  }
  exercises.push(ex(0, "Bench Press", 70, 8), ex(0, "Overhead Press", 45, 6, 2));
  const long = Date.now() - 90 * DAY;
  const habit = (id: number, name: string, emoji: string, area: string, time: string) => ({ id, name, emoji, area, timeOfDay: time, daysOfWeek: "", orderIndex: id, archived: false, createdAt: long });
  const checks: { habitId: number; dateId: string }[] = [];
  for (let n = 1; n < 80; n++) {
    if (n < 24 || n % 4) checks.push({ habitId: 1, dateId: dayOffset(-n) });
    if (n % 7 < 5) checks.push({ habitId: 2, dateId: dayOffset(-n) });
    if (n % 3) checks.push({ habitId: 3, dateId: dayOffset(-n) });
    if (n < 12) checks.push({ habitId: 4, dateId: dayOffset(-n) });
  }
  checks.push({ habitId: 1, dateId: today() });
  const note = (id: number, n: number, title: string, tag: string, mood: number, text: string, pinned = false) => ({
    id, title, content: "", timestamp: Date.now() - n * DAY, tag, imagesJson: "[]",
    blocksJson: JSON.stringify(text.split("\n").map((t, i) => ({ id: `${id}-${i}`, type: "text", content: t }))),
    isFavorite: false, isPrivate: false, isPinned: pinned, isChecklistMode: false, dateId: dayOffset(-n), mood, feelingsJson: n % 2 ? '["Calm","Grateful"]' : '["Focused"]',
  });
  /** The month and day `d` days from now */
  const md = (d: number) => {
    const t = new Date(Date.now() + d * DAY);
    return { month: t.getMonth() + 1, day: t.getDate() };
  };
  const study = space("S1", "Semester plan", "pencil_ruler|#3F51B5", "#5C6BC0", ["University"], [
    block("HEADING", { content: "This week" }),
    block("TODO", { content: "Finish the algorithms problem set", isChecked: true }),
    block("TODO", { content: "Read chapter 6 for databases" }),
    block("PROGRESS", { content: "Thesis draft", progress: 0.42, secondaryContent: '{"current":21.0,"max":50.0,"unit":"pages"}' }),
    block("KANBAN", {
      content: "Courses",
      kanbanColumns: [
        { id: "k1", title: "To Do", cards: [card_("Networks lab report", 4, ["Lab"]), card_("Review lecture 9", 2)] },
        { id: "k2", title: "In Progress", cards: [card_("Databases project", 5, ["Team"], [["Schema", true], ["API", false], ["Slides", false]])] },
        { id: "k3", title: "Done", cards: [card_("Algorithms quiz", 3, ["Quiz"])] },
      ],
    }),
    block("DATABASE", {
      secondaryContent: JSON.stringify({
        properties: [
          { id: "p1", name: "Course", type: "TEXT", options: {} },
          { id: "p2", name: "Status", type: "STATUS", options: {} },
          { id: "p3", name: "Credits", type: "NUMBER", options: {} },
          { id: "p4", name: "Grade", type: "NUMBER", options: {} },
          { id: "p5", name: "Points", type: "FORMULA", options: { __formula: "{Credits} * {Grade}" } },
        ],
        calculations: { "2": "SUM", "4": "SUM" },
      }),
      tableData: [["Algorithms", "Done", "6", "28", ""], ["Databases", "In Progress", "9", "", ""], ["Networks", "In Progress", "6", "", ""], ["Statistics", "Done", "6", "30", ""]],
    }),
    block("CHART", { content: "Mon: 3\nTue: 5\nWed: 2\nThu: 6\nFri: 4", secondaryContent: "BAR" }),
    block("TIMELINE", {
      content: "Weekly schedule",
      secondaryContent: JSON.stringify({ mode: "WEEKDAYS", startDayOfWeek: 2, granularityMin: 30, startHour: 8, endHour: 20 }),
      children: [
        event("Algorithms", 0, 9, 120, "#3F51B5"), event("Gym", 0, 17, 90, "#E91E63"), event("Databases", 1, 11, 90, "#009688"),
        event("Study group", 2, 14, 120, "#FF9800"), event("Gym", 2, 17, 90, "#E91E63"), event("Networks lab", 3, 9, 180, "#8E24AA"),
        event("Gym", 4, 17, 90, "#E91E63"), event("Library", 5, 10, 150, "#607D8B"),
      ],
    }),
    block("TIMER", { secondaryContent: JSON.stringify({ workMin: 25, breakMin: 5, mode: "WORK", endsAt: 0, remainingSec: 1122 }) }),
  ]);
  const trip = space("S2", "Trip to Lisbon", "plane|#00897B", "#26A69A", ["Travel"], [
    block("COUNTDOWN", { secondaryContent: JSON.stringify({ targetTimeMillis: Date.now() + 23 * DAY + 5 * 3_600_000, title: "Flight leaves" }) }),
    block("HEADING_2", { content: "Packing" }),
    block("TODO", { content: "Passport", isChecked: true }),
    block("TODO", { content: "Adapter" }),
    block("CALLOUT", { content: "Check in opens 24 hours before.", icon: "✈️", secondaryContent: "#26A69A" }),
  ], DAY);
  const recipes = space("S3", "Recipes", "dish|#E65100", "#FB8C00", ["Food"], [
    block("HEADING", { content: "High-protein breakfast" }),
    block("NUMBER", { content: "Whisk 3 eggs with cottage cheese" }),
    block("NUMBER", { content: "Cook slowly, fold in spinach" }),
  ], 3 * DAY);
  return {
    ...f,
    dailyRecords: Array.from({ length: 28 }, (_, n) => rec(n)),
    tasks: [
      { id: 1, title: "Submit networks lab", description: "", targetDate: today(), isCompleted: false, status: "IN PROGRESS", priority: 5, tagsJson: "[]", sectionId: 1, subtasksJson: JSON.stringify([{ id: "s1", title: "Measurements", isCompleted: true }, { id: "s2", title: "Write-up", isCompleted: false }]), isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 2, title: "Email thesis supervisor", description: "", targetDate: today(), isCompleted: false, status: "TO DO", priority: 3, tagsJson: "[]", sectionId: 1, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 3, title: "Weekly review", description: "", targetDate: today(), isCompleted: false, status: "TO DO", priority: 2, tagsJson: "[]", sectionId: 2, subtasksJson: "[]", isRecurring: true, recurringInterval: "1 WEEKS", completionDateMillis: 0 },
      { id: 4, title: "Fix the portfolio site", description: "", targetDate: dayOffset(3), isCompleted: false, status: "TO DO", priority: 3, tagsJson: "[]", sectionId: 2, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 5, title: "Pay rent", description: "", targetDate: dayOffset(-1), isCompleted: true, status: "DONE", priority: 4, tagsJson: "[]", sectionId: 2, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: Date.now() - DAY },
    ],
    taskSections: [{ id: 1, name: "Uni", orderIndex: 0 }, { id: 2, name: "Life", orderIndex: 1 }],
    noteTags: [{ name: "Personal", colorHex: "#4CAF50" }, { name: "Gym", colorHex: "#F44336" }, { name: "Uni", colorHex: "#3F51B5" }, { name: "University", colorHex: "#3F51B5" }, { name: "Travel", colorHex: "#26A69A" }, { name: "Food", colorHex: "#FB8C00" }],
    habits: [habit(1, "Read 20 min", "📖", "Mind", "Evening"), habit(2, "Gym", "🏋️", "Body", "Afternoon"), habit(3, "No phone in bed", "📵", "Mind", "Evening"), habit(4, "Stretch", "🧘", "Body", "Morning")],
    habitChecks: checks,
    exercises,
    exerciseTemplates: ["Bench Press:Chest", "Overhead Press:Shoulders", "Lateral Raises:Shoulders", "Deadlift:Back", "Pull-ups:Back", "Barbell Row:Back", "Squat:Legs", "Romanian Deadlift:Legs"].map((s, i) => ({ id: i + 1, name: s.split(":")[0], category: s.split(":")[1] })),
    workoutPresets: [{ id: 1, presetName: "Push", exercises: [{ name: "Bench Press", sets: 3, reps: 8, weight: 70, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0 }, { name: "Overhead Press", sets: 3, reps: 8, weight: 45, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0 }] }],
    diaryNotes: [
      note(1, 0, "A good day", "Personal", 5, "Finally finished the networks measurements.\nGym after class, bench felt strong."),
      note(2, 1, "Library day", "Uni", 4, "Read two chapters for databases.\nNeed to start the thesis intro."),
      note(3, 3, "Leg day", "Gym", 3, "Squats were heavy today, slept badly."),
      note(4, 6, "Evening walk", "Personal", 5, "Long walk by the river with friends.", true),
    ],
    birthdays: [
      { id: 1, name: "Mum", calendar: "Gregorian", ...md(9), year: 1970, note: "", remindDaysBefore: 3, createdAt: long },
      { id: 2, name: "Leo", calendar: "Gregorian", ...md(20), year: 2001, note: "", remindDaysBefore: 0, createdAt: long },
    ],
    notionSpaces: [study, trip, recipes],
    preferences: [
      ...f.preferences.filter((p: any) => !["user_name", "app_theme", "water_daily_goal"].includes(p.key)),
      { key: "user_name", type: "string", value: "Sam" },
      { key: "app_theme", type: "string", value: "Light" },
      { key: "water_daily_goal", type: "int", value: "2500" },
      { key: "bio_weight", type: "float", value: "70.0" },
      { key: "bio_height", type: "int", value: "178" },
      { key: "bio_age", type: "int", value: "23" },
      { key: "bio_gender", type: "string", value: "Male" },
      { key: "bio_activity", type: "string", value: "Active" },
      { key: "bio_goal", type: "string", value: "Build Muscle" },
      { key: "bio_diet_type", type: "string", value: "Balanced" },
      { key: "target_calories", type: "int", value: "2700" },
      { key: "target_protein", type: "int", value: "140" },
    ],
  };
}

describe("README screenshots", () => {
  before(async () => {
    fs.mkdirSync(out, { recursive: true });
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1440, 900);
    await loadFixture(demo());
  });

  it("Home in light and dark (the hero pair)", async () => {
    for (const t of ["Light", "Dark"] as const) {
      await setTheme(t);
      await go("/");
      await shot(`home-${t.toLowerCase()}`);
    }
    await setTheme("Light");
  });

  it("each page", async () => {
    for (const [page, name] of [["/health", "health"], ["/calendar", "calendar"], ["/habits", "habits"], ["/diary", "diary"], ["/settings", "settings"]]) {
      await go(page);
      await shot(name);
    }
    await go("/spaces?id=S1");
    await $('section[aria-label="Space"] input[aria-label="Title"]').waitForExist();
    await shot("spaces");
  });

  it("Spaces blocks close-up", async () => {
    await go("/spaces?id=S1");
    const scrollTo = (sel: string) => browser.execute((s) => document.querySelector(s)?.scrollIntoView({ block: "start" }), sel);
    await scrollTo('[data-row-id] [aria-label="Column To Do"]');
    await browser.execute(() => document.querySelector('[aria-label="Column To Do"]')?.closest("[data-row-id]")?.scrollIntoView({ block: "start" }));
    await shot("spaces-kanban-database");
    await browser.execute(() => document.querySelector(".timeline")?.closest("[data-row-id]")?.scrollIntoView({ block: "start" }));
    await shot("spaces-timeline-timer");
  });

  it("dialogs", async () => {
    await go("/health");
    await btn(card("Workouts"), "+ Log").click();
    await $("dialog[open]").waitForExist();
    await shot("dialog-workout");
    await closeDialogs();
    await go("/");
    await card("Nutrition Log").$("button=+ Log Meal").click();
    await $("dialog[open]").waitForExist();
    await shot("dialog-meal");
    await closeDialogs();
  });

  it("the loom command", async () => {
    const exe = path.join(root, "src-tauri", "target", "release", "loom.exe");
    const run = (...args: string[]) => execFileSync(exe, args, { env: { ...process.env, LOOM_DATA_DIR: dataDir, NO_COLOR: "1" }, encoding: "utf8" }).replace(/\x1b\[[0-9;]*m/g, "").trimEnd();
    const lines = [
      ["loom help", run("help")],
      ['loom add "Buy milk" --date tomorrow', run("add", "Buy milk", "--date", "tomorrow")],
      ["loom water 500", run("water", "500")],
    ];
    await browser.execute((ls: string[][]) => {
      const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
      const term = document.createElement("div");
      term.id = "readme-term";
      term.style.cssText = "position:fixed;inset:40px auto auto 40px;z-index:999;width:860px;border-radius:12px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.45);font:14px/1.5 'Cascadia Mono',Consolas,monospace;background:#0c0c0c;color:#cccccc";
      term.innerHTML =
        `<div style="background:#1f1f1f;color:#ddd;padding:8px 14px;font:13px 'Segoe UI',sans-serif">PowerShell</div>` +
        `<pre style="margin:0;padding:14px 18px;white-space:pre-wrap">` +
        ls.map(([cmd, res]) => `<span style="color:#6a9955">PS C:\\Users\\sam&gt;</span> <span style="color:#f9f1a5">${esc(cmd)}</span>\n${esc(res)}\n`).join("\n") +
        `</pre>`;
      document.body.append(term);
    }, lines);
    await browser.pause(200);
    await $("#readme-term").saveScreenshot(path.join(out, "loom-command.png"));
    await browser.execute(() => document.getElementById("readme-term")?.remove());
  });
});
