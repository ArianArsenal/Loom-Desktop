// Home's cards and their order (port of HomeCardOrder.kt). Ids match the phone's settings;
// "pinned_<blockId>" entries are Space cards pinned to Home.
import { prefs } from "../prefs.svelte";

export const BUILT_IN = ["Today", "Habits", "Nutrition", "Hydration", "Skincare", "Tasks"];

export const cardTitle = (id: string) =>
  ({ Nutrition: "Nutrition Log", Skincare: "Skincare Routines", Tasks: "Tasks & Deadlines" })[id] ?? id;

/** The saved order without cards that no longer exist, plus new ones (pinned Space cards go before
 * the trackers, as on the phone). `pinned` = the "pinned_<blockId>" ids of cards pinned to Home now. */
export function homeOrder(pinned: string[] = []): string[] {
  const saved = prefs.json<string[]>("home_card_order", []);
  const all = [...BUILT_IN.slice(0, 2), ...pinned, ...BUILT_IN.slice(2)];
  const kept = [...new Set(saved)].filter((id) => all.includes(id));
  return [...kept, ...all.filter((id) => !kept.includes(id))];
}
