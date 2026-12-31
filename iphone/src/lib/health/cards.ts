// Health's cards and their order (port of HealthCardOrder.kt). Ids match the phone's settings.
import { prefs } from "../prefs.svelte";

export const HEALTH_CARDS = ["trends", "workout", "nutrition", "supplements", "skincare", "hydration", "sleep", "bio", "measurements", "fasting"];

const TITLES: Record<string, string> = {
  trends: "Trends & Streaks", workout: "Workouts", nutrition: "Nutrition", supplements: "Supplements", skincare: "Skincare",
  hydration: "Hydration", sleep: "Sleep", bio: "Body & Goals", measurements: "Measurements", fasting: "Fasting",
};
export const healthCardTitle = (id: string) => TITLES[id] ?? id;

// Hidden cards used to be saved by their old titles, and Space cards as "space_card_<id>"
const LEGACY: Record<string, string> = {
  "Trends & Streaks": "trends", "Workout Tracker": "workout", "Nutrition Engine": "nutrition", "Supplements & Vitamins": "supplements",
  "Skincare Routine": "skincare", "Hydration Engine": "hydration", "Sleep & Recovery": "sleep", "Bio Engine": "bio",
  "Body Measurements": "measurements", "Fasting Timer": "fasting",
};
export const migrateId = (id: string) => LEGACY[id] ?? (id.startsWith("space_card_") ? "space_" + id.slice("space_card_".length) : id);
export const migrateHidden = (hidden: string[]) => [...new Set(hidden.map(migrateId))];

/** The saved order without cards that no longer exist, plus new cards at the end. */
/** `pinned` = the "space_<blockId>" ids of Space cards pinned to Health now (they come first, as on the phone). */
export function healthOrder(pinned: string[] = []): string[] {
  const saved = prefs.json<string[]>("health_card_order", []).map(migrateId);
  const all = [...pinned, ...HEALTH_CARDS];
  const kept = [...new Set(saved)].filter((id) => all.includes(id));
  return [...kept, ...all.filter((id) => !kept.includes(id))];
}
