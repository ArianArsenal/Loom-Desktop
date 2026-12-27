// The supplement stack and its categories (settings "supplements_roster" / "supplement_categories").
// Port of the roster actions in HealthViewModel.kt.
import { clock } from "../dates.svelte";
import { prefs } from "../prefs.svelte";
import { syncLinks } from "./links";
import { addIds, decodeList, removeIds } from "./live.svelte";
import { editRecord, getRecord } from "./records";
import { roster, type SupplementItem } from "./routines";

export const SUPPLEMENT_TIMES = ["Morning", "Afternoon", "Evening", "Before Bed", "Anytime"];
export const INSTRUCTIONS = ["None", "With Food", "Empty Stomach", "With Water"];
export const WEEK = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
export const timeRank = (t: string) => ((i) => (i < 0 ? SUPPLEMENT_TIMES.length : i))(SUPPLEMENT_TIMES.indexOf(t));

const S = (id: string, name: string, dosage: string, timeOfUse: string, instruction: string): SupplementItem => ({
  id, name, dosage, category: "Supplement", timeOfUse, recurrenceType: "DAILY", recurrenceValue: "", instruction, isActive: false,
});
/** Suggestions in "My stack" (the phone's supplementTemplates) */
export const SUGGESTIONS: SupplementItem[] = [
  S("t1", "Vitamin D3", "2000 IU", "Morning", "With Food"), S("t2", "Vitamin C", "500mg", "Anytime", "None"),
  S("t3", "Magnesium", "200mg", "Before Bed", "None"), S("t4", "Zinc", "15mg", "Evening", "With Food"),
  S("t5", "Omega-3 Fish Oil", "1000mg", "Morning", "With Food"), S("t6", "Creatine", "5g", "Anytime", "With Water"),
  S("t7", "Whey Protein", "30g", "Anytime", "With Water"), S("t8", "Multivitamin", "1 pill", "Morning", "With Food"),
  S("t9", "B-Complex", "1 cap", "Morning", "With Food"), S("t10", "Iron", "18mg", "Anytime", "With Food"),
  S("t11", "Vitamin B12", "1000mcg", "Morning", "None"), S("t12", "Ashwagandha", "500mg", "Evening", "None"),
  S("t13", "Probiotics", "1 cap", "Morning", "Empty Stomach"),
];

export const categories = () => prefs.json<string[]>("supplement_categories", ["Supplement", "Medication", "Pre-workout"]);

// Writes go one after another, each on the latest list (quick taps never lose a change)
let queue: Promise<unknown> = Promise.resolve();
function edit(transform: (items: SupplementItem[], cats: string[]) => [SupplementItem[], string[]]) {
  const run = queue.then(async () => {
    const [items, cats] = transform(roster(), categories());
    await prefs.setJson("supplements_roster", items);
    await prefs.setJson("supplement_categories", cats);
    // A habit linked to "all supplements taken" follows the stack (an item added, paused, removed…)
    await syncLinks(await getRecord(clock.today), ["supplements"]);
  });
  queue = run.catch(() => {});
  return run;
}

export const saveItem = (item: SupplementItem) =>
  edit((items, cats) => {
    const clean = { ...item, name: item.name.trim(), dosage: item.dosage.trim() };
    return [items.some((i) => i.id === clean.id) ? items.map((i) => (i.id === clean.id ? clean : i)) : [...items, clean], cats];
  });

/** On/off in the stack; a suggestion becomes the user's own item. */
export const toggleActive = (item: SupplementItem) =>
  edit((items, cats) => {
    const i = items.findIndex((x) => x.id === item.id);
    if (i >= 0) return [items.map((x, j) => (j === i ? { ...x, isActive: !x.isActive } : x)), cats];
    return [[...items, { ...item, id: crypto.randomUUID(), isActive: true }], cats];
  });

/** Removes an item; returns whether it was taken today (so Undo can tick it again). */
export async function deleteItem(id: string): Promise<boolean> {
  const taken = decodeList((await getRecord(clock.today)).completedSupplementsJson).includes(id);
  await editRecord(clock.today, (r) => ({ ...r, completedSupplementsJson: removeIds(r.completedSupplementsJson, [id]) }));
  await edit((items, cats) => [items.filter((i) => i.id !== id), cats]);
  return taken;
}
/** Undo of a delete: the item comes back, ticked again if it was taken today. */
export async function restoreItem(item: SupplementItem, taken = false) {
  if (taken) await editRecord(clock.today, (r) => ({ ...r, completedSupplementsJson: addIds(r.completedSupplementsJson, [item.id]) }));
  await edit((items, cats) => [items.some((i) => i.id === item.id) ? items : [...items, item], cats]);
}

export const addCategory = (name: string) =>
  edit((items, cats) => {
    const clean = name.trim();
    return [items, !clean || cats.some((c) => c.toLowerCase() === clean.toLowerCase()) ? cats : [...cats, clean]];
  });

/** Items of a removed category move to "Other". */
export const deleteCategory = (name: string) =>
  edit((items, cats) => {
    const moved = items.map((i) => (i.category === name ? { ...i, category: "Other" } : i));
    const left = cats.filter((c) => c !== name);
    return [moved, moved.some((i) => i.category === "Other") && !left.includes("Other") ? [...left, "Other"] : left];
  });

/** Every n days counted from a start day: "n@yyyy-MM-dd". */
export const encodeInterval = (days: number, start: string) => `${days}@${start}`;
export const intervalDays = (v: string) => Math.max(1, parseInt(v.split("@")[0]) || 1);
export const intervalStart = (v: string) => v.split("@")[1]?.trim() || null;

export function scheduleText(i: SupplementItem): string {
  if (i.recurrenceType === "SPECIFIC_DAYS")
    return i.recurrenceValue.split(",").map((d) => d.trim()).filter(Boolean).map((d) => d[0] + d.slice(1).toLowerCase()).join(", ");
  if (i.recurrenceType === "INTERVAL") return `Every ${intervalDays(i.recurrenceValue)} days`;
  return "Daily";
}
