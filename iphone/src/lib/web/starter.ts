// Starter data for a new phone, as the desktop app has it (src-tauri/src/starter.rs, from the phone app): the
// exercise library, task sections, journal tags and skincare products. Each list is filled only while it's empty;
// newer built-in exercises are added once per library version, so ones the user deleted don't come back.
import { list, prefs, setPref, upsertMany } from "./store";

export const LIBRARY_VERSION = 2;
export const BUILT_IN_EXERCISES: [string, string][] = [["Bench Press","Chest"],["Incline Bench Press","Chest"],["Decline Bench Press","Chest"],["Push-ups","Chest"],["Dumbbell Flyes","Chest"],["Squat","Legs"],["Front Squat","Legs"],["Leg Press","Legs"],["Lunges","Legs"],["Calf Raises","Legs"],["Leg Extensions","Legs"],["Leg Curls","Legs"],["Deadlift","Back"],["Romanian Deadlift","Legs"],["Pull-ups","Back"],["Lat Pulldown","Back"],["Barbell Row","Back"],["Seated Cable Row","Back"],["Overhead Press","Shoulders"],["Lateral Raises","Shoulders"],["Front Raises","Shoulders"],["Face Pulls","Shoulders"],["Dumbbell Curls","Arms"],["Hammer Curls","Arms"],["Preacher Curls","Arms"],["Tricep Pushdown","Arms"],["Skull Crushers","Arms"],["Overhead Tricep Extension","Arms"],["Crunches","Core"],["Plank","Core"],["Russian Twists","Core"],["Leg Raises","Core"],["Incline Dumbbell Press","Chest"],["Dumbbell Bench Press","Chest"],["Machine Chest Press","Chest"],["Cable Crossover","Chest"],["Pec Deck","Chest"],["Chest Dips","Chest"],["T-Bar Row","Back"],["Dumbbell Row","Back"],["Chin-ups","Back"],["Straight-Arm Pulldown","Back"],["Rack Pull","Back"],["Back Extension","Back"],["Inverted Row","Back"],["Dumbbell Shoulder Press","Shoulders"],["Arnold Press","Shoulders"],["Rear Delt Fly","Shoulders"],["Cable Lateral Raise","Shoulders"],["Upright Row","Shoulders"],["Shrugs","Shoulders"],["Barbell Curl","Arms"],["Cable Curl","Arms"],["Concentration Curl","Arms"],["Incline Dumbbell Curl","Arms"],["Close-Grip Bench Press","Arms"],["Tricep Dips","Arms"],["Tricep Kickback","Arms"],["Rope Pushdown","Arms"],["Wrist Curls","Arms"],["Hip Thrust","Legs"],["Bulgarian Split Squat","Legs"],["Hack Squat","Legs"],["Goblet Squat","Legs"],["Step-ups","Legs"],["Glute Bridge","Legs"],["Seated Calf Raise","Legs"],["Hip Abduction","Legs"],["Hip Adduction","Legs"],["Sumo Deadlift","Legs"],["Walking Lunges","Legs"],["Wall Sit","Legs"],["Hanging Leg Raise","Core"],["Bicycle Crunch","Core"],["Ab Wheel Rollout","Core"],["Side Plank","Core"],["Mountain Climbers","Core"],["Dead Bug","Core"],["Cable Crunch","Core"],["Sit-ups","Core"],["Running","Cardio"],["Treadmill","Cardio"],["Cycling","Cardio"],["Rowing Machine","Cardio"],["Elliptical","Cardio"],["Jump Rope","Cardio"],["Stair Climber","Cardio"],["Walking","Cardio"],["Swimming","Cardio"],["HIIT","Cardio"],["Burpees","Cardio"],["Jumping Jacks","Cardio"],["Kettlebell Swing","Other"],["Farmer's Walk","Other"],["Clean and Press","Other"],["Thrusters","Other"],["Battle Ropes","Other"],["Stretching","Other"],["Yoga","Other"]];
const TASK_SECTIONS = ["General", "Work", "Study", "Health & Fitness"];
const NOTE_TAGS: [string, string][] = [["Personal", "#4CAF50"], ["Work", "#2196F3"], ["Study", "#9C27B0"], ["Health", "#F44336"]];
const SKINCARE_PRODUCTS = ["Cleanser", "Vitamin C", "Hyaluronic Acid", "Niacinamide", "Salicylic Acid", "Moisturizer", "Sunscreen", "Retinol", "Toner", "Eye Cream"];

export async function seed() {
  const templates = await list("exercise_templates");
  if (!templates.length) await upsertMany("exercise_templates", BUILT_IN_EXERCISES.map(([name, category]) => ({ id: 0, name, category })));
  if (!(await list("task_sections")).length) await upsertMany("task_sections", TASK_SECTIONS.map((name, i) => ({ id: 0, name, orderIndex: i })));
  if (!(await list("note_tags")).length) await upsertMany("note_tags", NOTE_TAGS.map(([name, colorHex]) => ({ name, colorHex })));
  if (!(await list("skincare_products")).length)
    await upsertMany("skincare_products", SKINCARE_PRODUCTS.map((name) => ({ id: 0, name, brand: "", details: "", timeOfUseEmoji: "☀️/🌙", frequency: "Daily" })));
  const version = Number((await prefs("prefs")).find((p) => p.key === "exercise_library_version")?.value ?? 0);
  if (version < LIBRARY_VERSION) {
    const have = new Set((await list("exercise_templates")).map((t) => String(t.name).toLowerCase()));
    const missing = BUILT_IN_EXERCISES.filter(([n]) => !have.has(n.toLowerCase()));
    if (missing.length) await upsertMany("exercise_templates", missing.map(([name, category]) => ({ id: 0, name, category })));
    await setPref("prefs", "exercise_library_version", "int", String(LIBRARY_VERSION));
  }
}
