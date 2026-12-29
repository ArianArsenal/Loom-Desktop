// Habits that tick themselves: a habit can be linked to the water goal, the skincare routines or
// today's supplements. Kept in the "habit_links" setting ({"<habitId>": "water" | ...}), which travels
// in backups like every other setting. The check only follows its source right after that source
// changes, so ticking or unticking the habit by hand always sticks until then.
import { clock } from "../dates.svelte";
import { prefs } from "../prefs.svelte";
import { decodeList, list, remove, save } from "./live.svelte";
import { getRecord, type DailyRecord } from "./records";
import { productNames, roster, stepId, supplementScheduled, type SkincareRoutine, type SupplementItem } from "./routines";

export type LinkKind = "water" | "skincare" | "supplements";

export const LINK_LABELS: Record<LinkKind, string> = {
  water: "Completes automatically when you reach your water goal",
  skincare: "Completes automatically when all your skincare routines are done",
  supplements: "Completes automatically when all of today's supplements are taken",
};

export const habitLinks = (): Record<string, LinkKind> => prefs.json<Record<string, LinkKind>>("habit_links", {});
export const linkOf = (habitId: number): LinkKind | undefined => habitLinks()[String(habitId)];

/** Whether a link's condition holds for a day; null when it can't be judged (nothing to do today). */
export function linkMet(
  kind: LinkKind,
  rec: Pick<DailyRecord, "waterIntakeMl" | "completedSkincareStepsJson" | "completedSkincareRoutinesJson" | "completedSupplementsJson">,
  ctx: { waterGoal: number; routines: SkincareRoutine[]; supplements: SupplementItem[]; dateId: string },
): boolean | null {
  if (kind === "water") return rec.waterIntakeMl >= Math.max(1, ctx.waterGoal);
  if (kind === "skincare") {
    if (!ctx.routines.length) return null;
    const steps = new Set(decodeList(rec.completedSkincareStepsJson));
    const named = decodeList(rec.completedSkincareRoutinesJson);
    return ctx.routines.every((r) => {
      const products = productNames(r.productsJson);
      return products.length ? products.every((p) => steps.has(stepId(r.name, p))) : named.includes(r.name);
    });
  }
  const due = ctx.supplements.filter((s) => supplementScheduled(s, ctx.dateId));
  if (!due.length) return null;
  const taken = decodeList(rec.completedSupplementsJson);
  return due.every((s) => taken.includes(s.id));
}

/** Updates the linked habits of `kinds` for a day so their tick matches the source. */
export async function syncLinks(rec: DailyRecord, kinds: LinkKind[], dateId = clock.today) {
  const links = Object.entries(habitLinks()).filter(([, k]) => kinds.includes(k));
  if (!links.length) return;
  const routines = kinds.includes("skincare") ? await list<SkincareRoutine>("skincare_routines", { eq: { isPinnedToHome: true } }) : [];
  const ctx = { waterGoal: prefs.int("water_daily_goal", 3000), routines, supplements: roster(), dateId };
  for (const [id, kind] of links) {
    const met = linkMet(kind, rec, ctx);
    if (met === null) continue;
    const habitId = Number(id);
    try {
      const has = (await list("habit_checks", { eq: { habitId, dateId } })).length > 0;
      if (met && !has) await save("habit_checks", { habitId, dateId });
      if (!met && has) await remove("habit_checks", { habitId, dateId });
    } catch {
      // The linked habit was deleted: nothing to tick
    }
  }
}

/** Links (or unlinks, with null) a habit, and ticks it now if today's source is already done. */
export async function setLink(habitId: number, kind: LinkKind | null) {
  const links = { ...habitLinks() };
  if (links[String(habitId)] === (kind ?? undefined)) return;
  if (kind) links[String(habitId)] = kind;
  else delete links[String(habitId)];
  await prefs.setJson("habit_links", links);
  if (kind) await syncLinks(await getRecord(clock.today), [kind]);
}
