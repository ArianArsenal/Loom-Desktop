// A made-up backup with a bit of everything (for screenshots and tests of the web app): habits and ticks, tasks,
// meals, water, sleep, workouts, journal entries, birthdays, a space. No real person's data.
import { zipSync, strToU8 } from "fflate";

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (n) => iso(new Date(Date.now() + n * 86_400_000));
const sets = (n, reps, weight, done = true) => JSON.stringify(Array.from({ length: n }, () => ({ reps, weight, seconds: 0, done })));

const blk = (id, type, p = {}) => ({ id, type, content: "", textFormats: [], secondaryContent: "", icon: "💡", url: "", isChecked: false, isExpanded: false, progress: 0, tableData: [], colWidths: [], rowHeights: [], calendarEvents: {}, kanbanColumns: [], sketchStrokes: [], children: [], galleryItems: [], pinnedTab: "", isLocked: false, ...p });
const tripBlocks = () => [
  blk("h1", "HEADING", { content: "Summer trip" }),
  blk("t1", "TEXT", { content: "Two weeks by the sea. Places to see, what to pack and the budget." }),
  blk("c1", "CALLOUT", { content: "Passports expire next year: renew them first!" }),
  blk("h2", "HEADING_2", { content: "To do" }),
  blk("d1", "TODO", { content: "Book the hotel", isChecked: true }),
  blk("d2", "TODO", { content: "Buy train tickets" }),
  blk("d3", "TODO", { content: "Ask Sara about the car" }),
  blk("g1", "TOGGLE", { content: "Packing list", children: [blk("g2", "BULLET", { content: "Sunscreen" }), blk("g3", "BULLET", { content: "Hat" })] }),
  blk("tb", "TABLE", { tableData: [['{"text":"Item"}', '{"text":"Cost"}'], ['{"text":"Hotel"}', '{"text":"900"}'], ['{"text":"Train"}', '{"text":"120"}']] }),
  blk("q1", "QUOTE", { content: "The world is a book, and those who do not travel read only one page." }),
];

export function sampleBackup() {
  const meals = (k) =>
    JSON.stringify([
      { id: `m${k}a`, foodName: "Oatmeal", emoji: "🥣", servings: 1, servingUnit: "1 bowl", calories: 320, protein: 12, carbs: 54, fats: 6, timestamp: Date.now() - 6 * 3_600_000 },
      { id: `m${k}b`, foodName: "Chicken salad", emoji: "🥗", servings: 1, servingUnit: "1 plate", calories: 480, protein: 38, carbs: 20, fats: 22, timestamp: Date.now() - 2 * 3_600_000 },
    ]);
  const water = JSON.stringify([{ id: "w1", containerName: "Glass", emoji: "LocalDrink", amountMl: 250, hydrationFactor: 1, timestamp: Date.now() - 3_600_000 }]);
  const record = (n, extra = {}) => ({
    dateId: day(n), waterIntakeMl: 750, calories: 800, protein: 50, carbs: 74, fats: 28, completedSkincareRoutinesJson: "[]", completedSkincareStepsJson: "[]",
    consumedFoodsJson: meals(n), waterLogsJson: water, diaryEntry: "", weightLogKg: n % 3 === 0 ? 72 - n * 0.05 : 0, sleepHours: 7 + (n % 3) * 0.5, sleepRating: 4,
    measurementsJson: "{}", completedSupplementsJson: "[]", waterGoalMl: 0, ...extra,
  });
  const note = (id, n, title, text, mood, tag = "Personal") => ({
    id, title, content: "", timestamp: Date.now() + n * 86_400_000, tag, imagesJson: "[]", blocksJson: JSON.stringify([{ id: `t${id}`, type: "text", content: text }]),
    isFavorite: id === 1, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: day(n), mood, feelingsJson: JSON.stringify(["Calm", "Grateful"]),
  });
  const habits = [
    { id: 1, name: "Drink water", orderIndex: 0 },
    { id: 2, name: "Read 20 min", orderIndex: 1 },
    { id: 3, name: "Stretch", orderIndex: 2 },
  ];
  return {
    backupVersion: 2,
    dailyRecords: [-6, -5, -4, -3, -2, -1, 0].map((n) => record(n)),
    tasks: [
      { id: 1, title: "Finish the report", description: "", targetDate: day(0), isCompleted: false, status: "TO DO", priority: 4, tagsJson: "[]", sectionId: 1, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
      { id: 2, title: "Call the dentist", description: "", targetDate: day(2), isCompleted: false, status: "TO DO", priority: 2, tagsJson: "[]", sectionId: 1, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 },
    ],
    taskSections: [{ id: 1, name: "General", orderIndex: 0 }],
    exercises: [
      { id: 1, dateId: day(-2), exerciseName: "Bench Press", sets: 3, reps: 8, weight: 60, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0, isCompleted: true, setLogJson: sets(3, 8, 60) },
      { id: 2, dateId: day(0), exerciseName: "Squat", sets: 3, reps: 5, weight: 80, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0, isCompleted: false, setLogJson: sets(3, 5, 80, false) },
    ],
    noteTags: [{ name: "Personal", colorHex: "#4CAF50" }, { name: "Work", colorHex: "#2196F3" }],
    diaryNotes: [
      note(1, 0, "A calm day", "Walked in the park and finished a book. Felt good to slow down.", 5),
      note(2, -1, "Busy at work", "Lots of meetings, but the project is moving.", 3, "Work"),
      note(3, -3, "", "Tried a new recipe tonight.", 4),
    ],
    habits: habits.map((h) => ({ ...h, archived: false, createdAt: Date.now() - 30 * 86_400_000 })),
    habitChecks: [-6, -5, -4, -3, -2, -1].flatMap((n) => [{ habitId: 1, dateId: day(n) }, ...(n % 2 ? [{ habitId: 2, dateId: day(n) }] : [])]),
    birthdays: [{ id: 1, name: "Sara", calendar: "Gregorian", month: new Date(Date.now() + 5 * 86_400_000).getMonth() + 1, day: new Date(Date.now() + 5 * 86_400_000).getDate(), year: 1998, note: "", remindDaysBefore: 1, createdAt: 0 }],
    notionSpaces: [{ id: "S1", title: "Trip ideas", icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, blocks: tripBlocks() }, { id: "S2", title: "Reading list", icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: true, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, blocks: [{ id: "r1", type: "BULLET", content: "The Little Prince", children: [] }] }],
    preferences: [{ key: "user_name", type: "string", value: "Sam" }, { key: "bio_weight", type: "float", value: "72" }, { key: "bio_height", type: "int", value: "178" }, { key: "bio_age", type: "int", value: "27" }, { key: "bio_gender", type: "string", value: "Male" }],
  };
}
export const sampleZip = () => zipSync({ "backup.json": strToU8(JSON.stringify(sampleBackup())) });
