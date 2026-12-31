// Skincare routines and the product library: save (keeping today's ticks and history when names
// change), delete, and library products. Port of the skincare parts of TrackerRepository.kt.
import { clock } from "../dates.svelte";
import { db } from "../api";
import { addIds, decodeList, list, remove, removeIds, save, versions } from "./live.svelte";
import { editRecord, type DailyRecord } from "./records";
import { productNames, setRoutineDone, stepId, type SkincareProduct, type SkincareRoutine } from "./routines";

export const TIMES_OF_USE: [string, string][] = [["☀️", "Morning"], ["🌙", "Night"], ["☀️/🌙", "Both"], ["💧", "As needed"]];
export const FREQUENCIES = ["Daily", "2x Week", "3x Week", "As Needed"];

export const products = (json: string): SkincareProduct[] =>
  decodeList<SkincareProduct | string>(json).map((p, i) =>
    typeof p === "string" ? { id: i, name: p, brand: "", details: "", timeOfUseEmoji: "☀️/🌙", frequency: "Daily" } : p,
  );

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The library product for a name, created when new (no duplicates whatever the case). */
export async function ensureProduct(p: Partial<SkincareProduct> & { name: string }): Promise<SkincareProduct> {
  const all = await list<SkincareProduct>("skincare_products");
  const found = all.find((x) => same(x.name, p.name));
  if (found) return found;
  return save<SkincareProduct>("skincare_products", {
    brand: "", details: "", timeOfUseEmoji: "☀️/🌙", frequency: "Daily", ...p, id: 0, name: p.name.trim(),
  });
}

/** Keeps the library entry in step with a product edited inside a routine. */
export async function updateProductByName(oldName: string, updated: SkincareProduct) {
  const existing = (await list<SkincareProduct>("skincare_products")).find((x) => same(x.name, oldName));
  if (existing) await save("skincare_products", { ...updated, id: existing.id, name: updated.name.trim() });
}

/** Saves a routine. When editing, today's ticks follow renamed products, and past days are renamed too. */
export async function saveRoutine(routine: SkincareRoutine, previous: SkincareRoutine | null, renamed: Record<string, string> = {}): Promise<number> {
  for (const p of products(routine.productsJson)) await ensureProduct(p);
  const clean = { ...routine, name: routine.name.trim() };
  const row = await save<SkincareRoutine>("skincare_routines", clean);
  if (previous) {
    const newProducts = new Set(productNames(clean.productsJson));
    await editRecord(clock.today, (r) => {
      const done = new Set(decodeList(r.completedSkincareStepsJson));
      const oldIds = productNames(previous.productsJson).map((p) => stepId(previous.name, p));
      const carried = productNames(previous.productsJson)
        .filter((p) => done.has(stepId(previous.name, p)))
        .map((p) => renamed[p] ?? p)
        .filter((p) => newProducts.has(p))
        .map((p) => stepId(clean.name, p));
      const routineDone = decodeList(r.completedSkincareRoutinesJson).includes(previous.name);
      return {
        ...r,
        completedSkincareStepsJson: addIds(removeIds(r.completedSkincareStepsJson, oldIds), carried),
        completedSkincareRoutinesJson: routineDone
          ? addIds(removeIds(r.completedSkincareRoutinesJson, [previous.name]), [clean.name])
          : r.completedSkincareRoutinesJson,
      };
    });
    await renameHistory(previous, clean, renamed);
  }
  return row.id;
}

async function renameHistory(previous: SkincareRoutine, routine: SkincareRoutine, renamed: Record<string, string>) {
  if (previous.name === routine.name && !Object.keys(renamed).length) return;
  const prefix = previous.name + "_";
  const old = (await list<DailyRecord>("daily_records")).filter(
    (r) =>
      r.dateId !== clock.today &&
      (decodeList(r.completedSkincareRoutinesJson).includes(previous.name) || decodeList(r.completedSkincareStepsJson).some((s) => s.startsWith(prefix))),
  );
  if (!old.length) return;
  const updated = old.map((r) => ({
    ...r,
    completedSkincareRoutinesJson: JSON.stringify([...new Set(decodeList(r.completedSkincareRoutinesJson).map((x) => (x === previous.name ? routine.name : x)))]),
    completedSkincareStepsJson: JSON.stringify([
      ...new Set(
        decodeList(r.completedSkincareStepsJson).map((s) => {
          if (!s.startsWith(prefix)) return s;
          const p = s.slice(prefix.length);
          return stepId(routine.name, renamed[p] ?? p);
        }),
      ),
    ]),
  }));
  await db.upsertMany("daily_records", updated);
  versions.bump("daily_records");
}

/** Deletes a routine and today's ticks for it (past days keep their history). */
export async function deleteRoutine(r: SkincareRoutine) {
  await remove("skincare_routines", { id: r.id });
  await setRoutineDone(r.name, productNames(r.productsJson), false);
}
export const restoreRoutine = (r: SkincareRoutine) => save("skincare_routines", r);
