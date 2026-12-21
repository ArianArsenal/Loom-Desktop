// Skincare routines and supplements as Home shows them (port of the phone's repository rules)
import { clock, parseDateId } from "../dates.svelte";
import { prefs } from "../prefs.svelte";
import { DAY_CODES } from "./habits";
import { addIds, decodeList, list, removeIds, toggleId } from "./live.svelte";
import { syncLinks } from "./links";
import { editRecord } from "./records";

export interface SkincareProduct {
  id: number;
  name: string;
  brand: string;
  details: string;
  timeOfUseEmoji: string;
  frequency: string;
}
export interface SkincareRoutine {
  id: number;
  name: string;
  productsJson: string;
  isPinnedToHome: boolean;
}

export const stepId = (routine: string, product: string) => `${routine}_${product}`;

/** Product names of a routine (current product objects, or the old list of plain names). */
export function productNames(json: string): string[] {
  return decodeList<SkincareProduct | string>(json).map((p) => (typeof p === "string" ? p : p.name));
}

export const pinnedRoutines = () => list<SkincareRoutine>("skincare_routines", { eq: { isPinnedToHome: true } });

/** Ticking a routine logs it and all its steps; unticking removes both. */
export async function setRoutineDone(routine: string, products: string[], done: boolean, dateId = clock.today) {
  const steps = products.map((p) => stepId(routine, p));
  const rec = await editRecord(dateId, (r) =>
    done
      ? { ...r, completedSkincareStepsJson: addIds(r.completedSkincareStepsJson, steps), completedSkincareRoutinesJson: addIds(r.completedSkincareRoutinesJson, [routine]) }
      : { ...r, completedSkincareStepsJson: removeIds(r.completedSkincareStepsJson, steps), completedSkincareRoutinesJson: removeIds(r.completedSkincareRoutinesJson, [routine]) },
  );
  await syncLinks(rec, ["skincare"], dateId);
  return rec;
}

/** One step; the routine counts as done while any of its steps is ticked. */
export async function toggleStep(routine: string, product: string, products: string[], dateId = clock.today) {
  const rec = await editRecord(dateId, (r) => {
    const steps = toggleId(r.completedSkincareStepsJson, stepId(routine, product));
    const ids = new Set(products.map((p) => stepId(routine, p)));
    const anyDone = decodeList(steps).some((s) => ids.has(s));
    return {
      ...r,
      completedSkincareStepsJson: steps,
      completedSkincareRoutinesJson: anyDone ? addIds(r.completedSkincareRoutinesJson, [routine]) : removeIds(r.completedSkincareRoutinesJson, [routine]),
    };
  });
  await syncLinks(rec, ["skincare"], dateId);
  return rec;
}

/** Morning / evening from the routine's name, like the phone's reminder hints. */
export function routineSlot(name: string): "Morning" | "Evening" | "Anytime" {
  const n = name.toLowerCase();
  const words = n.split(/[^\p{L}\p{N}]+/u);
  if (words.includes("am") || n.includes("morning") || n.includes("☀")) return "Morning";
  if (words.includes("pm") || n.includes("night") || n.includes("evening") || n.includes("🌙")) return "Evening";
  return "Anytime";
}

// ---- Supplements (the "supplements_roster" setting holds the list as JSON)

export interface SupplementItem {
  id: string;
  name: string;
  dosage: string;
  category: string;
  timeOfUse: string;
  recurrenceType: string; // DAILY | SPECIFIC_DAYS | INTERVAL
  recurrenceValue: string;
  instruction: string;
  isActive: boolean;
}

export const roster = () => prefs.json<SupplementItem[]>("supplements_roster", []);

/** Every n days from a start date: "n@yyyy-MM-dd" (older values have only "n"). */
function intervalDue(value: string, dateId: string) {
  const n = Math.max(1, parseInt(value.split("@")[0]) || 1);
  const start = value.split("@")[1]?.trim();
  const day = Math.round(Date.UTC(...(dateId.split("-").map(Number) as [number, number, number])) / 86_400_000);
  if (!start) return day % n === 0;
  const diff = day - Math.round(Date.UTC(...(start.split("-").map(Number) as [number, number, number])) / 86_400_000);
  return diff >= 0 && diff % n === 0;
}

export function supplementScheduled(s: SupplementItem, dateId: string): boolean {
  if (!s.isActive) return false;
  if (s.recurrenceType === "SPECIFIC_DAYS") return s.recurrenceValue.toUpperCase().includes(DAY_CODES[parseDateId(dateId).getDay()]);
  if (s.recurrenceType === "INTERVAL") return intervalDue(s.recurrenceValue, dateId);
  return true;
}

export async function toggleSupplement(id: string, dateId = clock.today) {
  const rec = await editRecord(dateId, (r) => ({ ...r, completedSupplementsJson: toggleId(r.completedSupplementsJson, id) }));
  await syncLinks(rec, ["supplements"], dateId);
  return rec;
}
