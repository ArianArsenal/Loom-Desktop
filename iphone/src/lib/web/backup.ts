// Backups in the web app: the same ZIP as the phone and the desktop app (backup.json + media/media_*), so a backup
// from any of them opens in any other. Ported from src-tauri/src/backup.rs (export, full replace) and merge.rs
// (adding a backup on top, area by area: "both", "mine" or "theirs").
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import * as store from "./store";

type Row = Record<string, any>;
type Root = Record<string, any>;

export const LISTS: [string, string][] = [
  ["dailyRecords", "daily_records"], ["tasks", "tasks"], ["taskSections", "task_sections"], ["exercises", "exercises"],
  ["workoutPresets", "workout_presets"], ["exerciseTemplates", "exercise_templates"], ["diaryNotes", "diary_notes"],
  ["noteTags", "note_tags"], ["skincareProducts", "skincare_products"], ["skincareRoutines", "skincare_routines"], ["foodItems", "food_items"],
];
export const LATE_LISTS: [string, string][] = [["habits", "habits"], ["habitChecks", "habit_checks"], ["fastingSessions", "fasting_sessions"], ["birthdays", "birthdays"]];
const ALL_LISTS = [...LISTS, ...LATE_LISTS];
const SCALARS: [string, string, string, string][] = [
  ["targetCalories", "target_calories", "int", "2800"], ["targetProtein", "target_protein", "int", "140"], ["targetCarbs", "target_carbs", "int", "350"],
  ["targetFats", "target_fats", "int", "75"], ["defaultWaterIncrement", "default_water_ml", "int", "250"], ["appTheme", "app_theme", "string", "System"],
  ["isBiometricEnabled", "biometric_enabled", "bool", "true"], ["dayRolloverHour", "day_rollover_hour", "int", "2"],
];
const STORES: [string, string][] = [["preferences", "prefs"], ["templatePrefs", "templates"], ["reminderPrefs", "reminders"]];
const SPACE_FIELDS = ["id", "title", "icon", "bannerUrl", "updatedAt", "isPinned", "tagsJson", "isPrivate", "isDeleted", "deletedAt"];
const isMediaName = (n: string) => n.startsWith("media_") && !/[\\/]/.test(n) && !n.includes("..");

// ---- Export
export async function buildJson(): Promise<Root> {
  const out: Root = { backupVersion: 2 };
  for (const [key, table] of LISTS) out[key] = table === "food_items" ? await store.list(table, { eq: { isUserCreated: true } }) : await store.list(table);
  out.notionSpaces = await Promise.all((await store.list("notion_spaces")).map(async (s) => ({ ...s, blocks: await store.spaceBlocks(s.id) })));
  const prefs = await store.prefs("prefs");
  for (const [field, key, type, def] of SCALARS) {
    const raw = prefs.find((p) => p.key === key)?.value ?? def;
    out[field] = type === "int" ? parseInt(raw, 10) || 0 : type === "bool" ? raw === "true" : raw;
  }
  for (const [field, s] of STORES) out[field] = await store.prefs(s);
  for (const [key, table] of LATE_LISTS) out[key] = await store.list(table);
  return out;
}
export async function exportZip(): Promise<Blob> {
  const files: Record<string, Uint8Array> = { "backup.json": strToU8(JSON.stringify(await buildJson())) };
  for (const name of await store.mediaNames()) {
    if (!isMediaName(name)) continue;
    const b = await store.getMedia(name);
    // Photos are already compressed: stored as they are (faster on a phone)
    if (b) files[`media/${name}`] = new Uint8Array(await b.arrayBuffer());
  }
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v, { level: k === "backup.json" ? 6 : 0 }]])) as any);
  return new Blob([zipped as Uint8Array<ArrayBuffer>], { type: "application/zip" });
}

// ---- Reading a backup (a ZIP, or a bare backup.json from older phone versions)
export interface Backup {
  root: Root;
  media: [string, Uint8Array][];
}
export async function readBackup(file: Blob): Promise<Backup> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const media: [string, Uint8Array][] = [];
  let text: string;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes, { filter: (f) => f.name === "backup.json" || (f.name.startsWith("media/") && isMediaName(f.name.slice(6))) });
    } catch {
      throw new Error("This ZIP can't be opened");
    }
    if (!files["backup.json"]) throw new Error("This ZIP has no backup.json, so it isn't a Loom backup");
    text = strFromU8(files["backup.json"]);
    for (const [k, v] of Object.entries(files)) if (k.startsWith("media/")) media.push([k.slice(6), v]);
  } else text = new TextDecoder().decode(bytes);
  let root: unknown;
  try {
    root = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (e) {
    throw new Error(`The backup can't be read: ${(e as Error).message}`);
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) throw new Error("The backup can't be read");
  const r = root as Root;
  if (!ALL_LISTS.some(([k]) => k in r) && !("notionSpaces" in r)) throw new Error("This file isn't a Loom backup");
  return { root: r, media };
}
const items = (root: Root, key: string): Row[] => (Array.isArray(root[key]) ? root[key].filter((x: unknown) => x && typeof x === "object" && !Array.isArray(x)) : []);
const blocksOf = (sp: Row): unknown[] => (Array.isArray(sp.blocks) ? sp.blocks : (() => { try { return JSON.parse(sp.blocksJson ?? "[]"); } catch { return []; } })());

async function addMedia(media: [string, Uint8Array][], overwrite: boolean) {
  const have = new Set(await store.mediaNames());
  let n = 0;
  for (const [name, data] of media) {
    if (!overwrite && have.has(name)) continue;
    await store.putMedia(name, new Blob([data as Uint8Array<ArrayBuffer>]));
    n++;
  }
  return n;
}
async function setStore(field: string, s: string, root: Root) {
  const list = root[field];
  if (!Array.isArray(list)) return;
  await store.clearPrefStore(s);
  for (const p of list) if (typeof p?.key === "string" && typeof p?.type === "string" && typeof p?.value === "string") await store.setPref(s, p.key, p.type, p.value);
}
async function oldScalars(root: Root, onlyMissing: boolean) {
  if (root.preferences != null) return;
  const have = new Set((await store.prefs("prefs")).map((p) => p.key));
  for (const [field, key, type] of SCALARS) {
    const v = root[field];
    if (v === null || v === undefined || (onlyMissing && have.has(key))) continue;
    await store.setPref("prefs", key, type, typeof v === "string" ? v : String(v));
  }
}

// ---- Replace everything with a backup
export async function importBackup(file: Blob): Promise<string> {
  const b = await readBackup(file);
  await addMedia(b.media, true);
  await store.batch(async () => {
    for (const [, table] of ALL_LISTS) await store.clearTable(table);
    await store.clearTable("notion_spaces");
    await store.clearSpaceBlocks();
    for (const [key, table] of ALL_LISTS) {
      const rows = items(b.root, key).map((r) => (table === "food_items" ? { ...r, isUserCreated: true } : r));
      if (rows.length) await store.upsertMany(table, rows);
    }
    for (const sp of items(b.root, "notionSpaces")) {
      if (typeof sp.id !== "string") continue;
      await store.upsert("notion_spaces", Object.fromEntries(SPACE_FIELDS.filter((k) => k in sp).map((k) => [k, sp[k]])));
      await store.setSpaceBlocks(sp.id, blocksOf(sp));
    }
    for (const [field, s] of STORES) await setStore(field, s, b.root);
    await oldScalars(b.root, false);
  });
  return "";
}

// ---- Adding a backup on top (merge.rs)
export const AREAS: [string, string, string[]][] = [
  ["tasks", "Tasks", ["tasks", "taskSections"]], ["habits", "Habits", ["habits", "habitChecks"]], ["workouts", "Workout logs", ["exercises"]],
  ["library", "Exercise library", ["exerciseTemplates"]], ["routines", "Workout routines", ["workoutPresets"]],
  ["days", "Daily logs: meals, water, sleep, weight", ["dailyRecords", "foodItems"]], ["skincare", "Skincare", ["skincareRoutines", "skincareProducts"]],
  ["diary", "Journal", ["diaryNotes", "noteTags"]], ["spaces", "Spaces", ["notionSpaces", "templatePrefs"]], ["birthdays", "Birthdays", ["birthdays"]],
  ["fasting", "Fasting", ["fastingSessions"]], ["settings", "Settings, goals and supplements", ["preferences", "reminderPrefs"]],
];
const tableOf = (list: string) => ALL_LISTS.find(([k]) => k === list)?.[1];
const s = (m: Row, k: string) => (typeof m?.[k] === "string" ? m[k] : "");
const n = (m: Row, k: string) => (typeof m?.[k] === "number" ? m[k] : 0);
const key = (t: string) => t.trim().toLowerCase();
/** JSON equality that doesn't depend on the order of keys */
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Row)[k])}`).join(",")}}` : JSON.stringify(v ?? null);
const listOf = (text: string): any[] => {
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const fmt = (x: number) => (Number.isInteger(x) ? `${x}` : `${x}`);

function fileCount(root: Root, area: string, lists: string[]) {
  if (area === "settings") return Array.isArray(root.preferences) ? root.preferences.length : SCALARS.filter(([f]) => root[f] !== null && root[f] !== undefined).length;
  if (area === "days") return items(root, "dailyRecords").length + items(root, "foodItems").length;
  if (area === "skincare") return items(root, "skincareRoutines").length + items(root, "skincareProducts").length;
  return items(root, lists[0]).length;
}
async function mineCount(area: string) {
  const c = (t: string, q = {}) => store.count(t, q);
  switch (area) {
    case "tasks": return c("tasks");
    case "habits": return c("habits");
    case "workouts": return c("exercises");
    case "library": return c("exercise_templates");
    case "routines": return c("workout_presets");
    case "days": return (await c("daily_records")) + (await c("food_items", { eq: { isUserCreated: true } }));
    case "skincare": return (await c("skincare_routines")) + (await c("skincare_products"));
    case "diary": return c("diary_notes");
    case "spaces": return c("notion_spaces");
    case "birthdays": return c("birthdays");
    case "fasting": return c("fasting_sessions");
    default: return (await store.prefs("prefs")).length;
  }
}
export async function preview(file: Blob) {
  const b = await readBackup(file);
  return Promise.all(AREAS.map(async ([k, label, lists]) => ({ key: k, label, mine: await mineCount(k), file: fileCount(b.root, k, lists) })));
}

interface Result {
  added: number;
  skipped: number;
  combined: number;
  replaced: number;
  media: number;
}
export async function merge(file: Blob, choices: Record<string, string>) {
  const b = await readBackup(file);
  const r: Result = { added: 0, skipped: 0, combined: 0, replaced: 0, media: 0 };
  await store.batch(async () => {
    for (const [area, , lists] of AREAS) {
      const choice = choices[area] ?? "both";
      if (choice === "mine") continue;
      if (choice === "theirs") await replaceArea(b.root, area, lists, r);
      else await addArea(b.root, area, r);
    }
  });
  if (Object.values(choices).some((c) => c !== "mine") || Object.keys(choices).length < AREAS.length) r.media = await addMedia(b.media, false);
  return r;
}

async function replaceArea(root: Root, area: string, lists: string[], r: Result) {
  if (area === "spaces") {
    await store.clearTable("notion_spaces");
    await store.clearSpaceBlocks();
    for (const sp of items(root, "notionSpaces")) {
      await insertSpace(sp, null, new Map());
      r.replaced++;
    }
    await setStore("templatePrefs", "templates", root);
    return;
  }
  if (area === "settings") {
    await setStore("preferences", "prefs", root);
    await setStore("reminderPrefs", "reminders", root);
    await oldScalars(root, false);
    r.replaced += fileCount(root, "settings", lists);
    return;
  }
  for (const list of lists) {
    const table = tableOf(list);
    if (!table) continue;
    await store.clearTable(table);
    for (const item of items(root, list)) {
      await store.upsert(table, table === "food_items" ? { ...item, isUserCreated: true, id: 0 } : item);
      r.replaced++;
    }
  }
}

async function addArea(root: Root, area: string, r: Result) {
  switch (area) {
    case "tasks": return addTasks(root, r);
    case "habits": return addHabits(root, r);
    case "workouts":
      return addUnique(root, "exercises", "exercises", r, (m) =>
        [s(m, "dateId"), key(s(m, "exerciseName")), fmt(n(m, "sets")), fmt(n(m, "reps")), fmt(n(m, "weight")), s(m, "setLogJson"), String(m.isTimeBased === true), fmt(n(m, "durationInSeconds"))].join("|"));
    case "library": return addUnique(root, "exerciseTemplates", "exercise_templates", r, (m) => key(s(m, "name")));
    case "routines": return addNamed(root, "workoutPresets", "workout_presets", "presetName", "exercises", r);
    case "days":
      await addDays(root, r);
      return addFoods(root, r);
    case "skincare":
      await addUnique(root, "skincareProducts", "skincare_products", r, (m) => key(s(m, "name")));
      return addNamed(root, "skincareRoutines", "skincare_routines", "name", "productsJson", r);
    case "diary":
      await addTags(root, r);
      return addDiary(root, r);
    case "spaces":
      await addSpaces(root, r);
      return addStore(root, "templatePrefs", "templates");
    case "birthdays": return addUnique(root, "birthdays", "birthdays", r, (m) => `${key(s(m, "name"))}|${fmt(n(m, "month"))}|${fmt(n(m, "day"))}|${s(m, "calendar")}`);
    case "fasting": return addUnique(root, "fastingSessions", "fasting_sessions", r, (m) => fmt(n(m, "startMillis")));
    default:
      await addStore(root, "preferences", "prefs");
      await addStore(root, "reminderPrefs", "reminders");
      return oldScalars(root, true);
  }
}

async function addUnique(root: Root, list: string, table: string, r: Result, ident: (m: Row) => string) {
  const have = new Set((await store.list(table)).map(ident));
  for (const item of items(root, list)) {
    const id = ident(item);
    if (have.has(id)) {
      r.skipped++;
      continue;
    }
    have.add(id);
    await store.upsert(table, { ...item, id: 0 });
    r.added++;
  }
}
async function addNamed(root: Root, list: string, table: string, nameCol: string, bodyCol: string, r: Result) {
  const names = new Map<string, string[]>();
  for (const m of await store.list(table)) names.set(key(s(m, nameCol)), [...(names.get(key(s(m, nameCol))) ?? []), canon(m[bodyCol] ?? null)]);
  for (const item of items(root, list)) {
    // Stored rows hold JSON columns parsed (workout_presets.exercises): compare like with like
    const body = canon(typeof item[bodyCol] === "string" && table === "workout_presets" ? listOf(item[bodyCol]) : item[bodyCol] ?? null);
    const k = key(s(item, nameCol));
    const row: Row = { ...item, id: 0 };
    const bodies = names.get(k);
    if (bodies?.includes(body)) {
      r.skipped++;
      continue;
    }
    if (bodies) row[nameCol] = `${s(item, nameCol).trim()} (imported)`;
    names.set(k, [...(bodies ?? []), body]);
    await store.upsert(table, row);
    r.added++;
  }
}
async function addTasks(root: Root, r: Result) {
  const mine = await store.list("task_sections");
  const byName = new Map<string, number>(mine.map((m) => [key(s(m, "name")), n(m, "id")]));
  let order = Math.max(-1, ...mine.map((m) => n(m, "orderIndex")));
  const section = new Map<number, number>();
  for (const item of items(root, "taskSections")) {
    const k = key(s(item, "name"));
    let id = byName.get(k);
    if (id === undefined) {
      order++;
      id = (await store.upsert("task_sections", { ...item, id: 0, orderIndex: order })).id as number;
      byName.set(k, id);
      r.added++;
    }
    section.set(n(item, "id"), id);
  }
  const fallback = byName.size ? Math.min(...byName.values()) : 0;
  const ident = (m: Row) => `${key(s(m, "title"))}|${s(m, "targetDate")}|${s(m, "description").trim()}`;
  const have = new Set((await store.list("tasks")).map(ident));
  for (const item of items(root, "tasks")) {
    const id = ident(item);
    if (have.has(id)) {
      r.skipped++;
      continue;
    }
    have.add(id);
    await store.upsert("tasks", { ...item, id: 0, sectionId: section.get(n(item, "sectionId")) ?? fallback });
    r.added++;
  }
}
async function addHabits(root: Root, r: Result) {
  const mine = await store.list("habits");
  const byName = new Map<string, number>(mine.map((m) => [key(s(m, "name")), n(m, "id")]));
  let order = Math.max(-1, ...mine.map((m) => n(m, "orderIndex")));
  const map = new Map<number, number>();
  for (const item of items(root, "habits")) {
    const k = key(s(item, "name"));
    let id = byName.get(k);
    if (id !== undefined) r.skipped++;
    else {
      order++;
      id = (await store.upsert("habits", { ...item, id: 0, orderIndex: order })).id as number;
      byName.set(k, id);
      r.added++;
    }
    map.set(n(item, "id"), id);
  }
  const have = new Set((await store.list("habit_checks")).map((c) => `${c.habitId}|${c.dateId}`));
  for (const c of items(root, "habitChecks")) {
    const hid = map.get(n(c, "habitId"));
    if (hid === undefined) continue;
    const k = `${hid}|${s(c, "dateId")}`;
    if (have.has(k)) {
      r.skipped++;
      continue;
    }
    have.add(k);
    await store.upsert("habit_checks", { habitId: hid, dateId: s(c, "dateId") });
    r.added++;
  }
}
async function addDays(root: Root, r: Result) {
  for (const item of items(root, "dailyRecords")) {
    const date = s(item, "dateId");
    const [mine] = await store.list("daily_records", { eq: { dateId: date } });
    if (!mine) {
      await store.upsert("daily_records", item);
      r.added++;
      continue;
    }
    const day: Row = { ...mine };
    let changed = false;
    const foods = listOf(s(mine, "consumedFoodsJson"));
    const ids = new Set(foods.map((f) => String(f?.id ?? "")));
    const sigs = new Set(foods.map((f) => `${f?.foodName ?? ""}|${JSON.stringify(f?.timestamp ?? null)}`));
    for (const f of listOf(s(item, "consumedFoodsJson"))) {
      const id = typeof f?.id === "string" ? f.id : "";
      const sig = `${f?.foodName ?? ""}|${JSON.stringify(f?.timestamp ?? null)}`;
      if ((id && ids.has(id)) || sigs.has(sig)) continue;
      for (const k of ["calories", "protein", "carbs", "fats"]) day[k] = Math.round((Number(day[k]) || 0) + (Number(f?.[k]) || 0));
      ids.add(id);
      sigs.add(sig);
      foods.push(f);
      changed = true;
    }
    day.consumedFoodsJson = JSON.stringify(foods);
    const water = listOf(s(mine, "waterLogsJson"));
    const wids = new Set(water.map((w) => w?.id).filter((x) => typeof x === "string"));
    for (const w of listOf(s(item, "waterLogsJson"))) {
      const id = typeof w?.id === "string" ? w.id : "";
      if (id && wids.has(id)) continue;
      if (id) wids.add(id);
      day.waterIntakeMl = Math.round(n(day, "waterIntakeMl") + (Number(w?.amountMl) || 0) * (typeof w?.hydrationFactor === "number" ? w.hydrationFactor : 1));
      water.push(w);
      changed = true;
    }
    day.waterLogsJson = JSON.stringify(water);
    for (const col of ["completedSkincareRoutinesJson", "completedSkincareStepsJson", "completedSupplementsJson"]) {
      const list = listOf(s(mine, col));
      const seen = new Set(list.map(canon));
      for (const v of listOf(s(item, col)))
        if (!seen.has(canon(v))) {
          seen.add(canon(v));
          list.push(v);
          changed = true;
        }
      day[col] = JSON.stringify(list);
    }
    for (const col of ["weightLogKg", "sleepHours", "sleepRating", "waterGoalMl"])
      if (n(day, col) === 0 && n(item, col) !== 0) {
        day[col] = item[col];
        changed = true;
      }
    if (!s(day, "diaryEntry").trim() && s(item, "diaryEntry").trim()) {
      day.diaryEntry = item.diaryEntry;
      changed = true;
    }
    const obj = (t: string) => {
      try {
        const v = JSON.parse(t);
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
      } catch {
        return {};
      }
    };
    const meas = obj(s(mine, "measurementsJson"));
    for (const [k, v] of Object.entries(obj(s(item, "measurementsJson"))))
      if (!(k in meas)) {
        meas[k] = v;
        changed = true;
      }
    day.measurementsJson = JSON.stringify(meas);
    if (changed) {
      await store.upsert("daily_records", day);
      r.combined++;
    } else r.skipped++;
  }
}
async function addFoods(root: Root, r: Result) {
  const names = new Set((await store.list("food_items", { columns: ["name"] })).map((f) => key(s(f, "name"))));
  for (const item of items(root, "foodItems")) {
    const k = key(s(item, "name"));
    if (names.has(k)) {
      r.skipped++;
      continue;
    }
    names.add(k);
    await store.upsert("food_items", { ...item, id: 0, isUserCreated: true });
    r.added++;
  }
}
async function addTags(root: Root, r: Result) {
  const have = new Set((await store.list("note_tags")).map((m) => key(s(m, "name"))));
  for (const item of items(root, "noteTags")) {
    const k = key(s(item, "name"));
    if (have.has(k)) continue;
    have.add(k);
    await store.upsert("note_tags", item);
    r.added++;
  }
}
async function addDiary(root: Root, r: Result) {
  const mine = await store.list("diary_notes");
  const byDay = new Map<string, Row>(mine.filter((m) => s(m, "dateId")).map((m) => [s(m, "dateId"), m]));
  const same = (a: Row, b: Row) => s(a, "title") === s(b, "title") && s(a, "blocksJson") === s(b, "blocksJson") && s(a, "content") === s(b, "content");
  const undated = mine.filter((m) => !s(m, "dateId"));
  const locked = (m: Row) => s(m, "blocksJson").startsWith("enc") || s(m, "title").startsWith("enc");
  for (const item of items(root, "diaryNotes")) {
    const date = s(item, "dateId");
    const existing = date ? byDay.get(date) : undated.find((m) => same(m, item));
    if (!existing) {
      const row = await store.upsert("diary_notes", { ...item, id: 0 });
      if (date) byDay.set(date, row);
      r.added++;
      continue;
    }
    if (same(existing, item) || locked(existing) || locked(item)) {
      r.skipped++;
      continue;
    }
    const note: Row = { ...existing };
    const blocks = listOf(s(note, "blocksJson"));
    const seen = new Set(blocks.map(canon));
    const have = new Set(blocks.map((b) => b?.id).filter((x) => typeof x === "string"));
    let added = false;
    for (const b0 of listOf(s(item, "blocksJson"))) {
      let b = b0;
      if (seen.has(canon(b))) continue;
      if (typeof b?.id === "string" && have.has(b.id)) {
        b = { ...b, id: `imported-${b.id}` };
        if (seen.has(canon(b))) continue;
      }
      blocks.push(b);
      seen.add(canon(b));
      added = true;
    }
    const images = listOf(s(note, "imagesJson"));
    const imgSeen = new Set(images.map(canon));
    for (const i of listOf(s(item, "imagesJson")))
      if (!imgSeen.has(canon(i))) {
        images.push(i);
        imgSeen.add(canon(i));
        added = true;
      }
    if (!s(note, "title").trim() && s(item, "title").trim()) {
      note.title = item.title;
      added = true;
    }
    if (!added) {
      r.skipped++;
      continue;
    }
    note.blocksJson = JSON.stringify(blocks);
    note.imagesJson = JSON.stringify(images);
    await store.upsert("diary_notes", note);
    byDay.set(date, note);
    r.combined++;
  }
}
function relink(v: any, ids: Map<string, string>): any {
  if (typeof v === "string") return ids.get(v) ?? v;
  if (Array.isArray(v)) return v.map((x) => relink(x, ids));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, relink(x, ids)]));
  return v;
}
async function insertSpace(sp: Row, newId: string | null, ids: Map<string, string>) {
  const row = Object.fromEntries(SPACE_FIELDS.filter((k) => k in sp).map((k) => [k, sp[k]]));
  if (newId) row.id = newId;
  await store.upsert("notion_spaces", row);
  await store.setSpaceBlocks(row.id, relink(blocksOf(sp), ids));
}
async function addSpaces(root: Root, r: Result) {
  const here: [string, string, string][] = [];
  for (const m of await store.list("notion_spaces")) here.push([s(m, "id"), s(m, "title"), canon(await store.spaceBlocks(s(m, "id")))]);
  const find = (title: string, blocks: string) => here.find(([, t, b]) => t === title && b === blocks)?.[0];
  const spaces = items(root, "notionSpaces");
  const ids = new Map<string, string>();
  const done = new Set<string>();
  for (const sp of spaces) {
    const id = s(sp, "id");
    const found = find(s(sp, "title"), canon(blocksOf(sp)));
    if (found !== undefined) {
      if (found !== id) ids.set(id, found);
      done.add(id);
    }
  }
  for (const sp of spaces) {
    const id = s(sp, "id");
    if (!done.has(id) && here.some(([h]) => h === id)) ids.set(id, crypto.randomUUID());
  }
  for (const sp of spaces) {
    const id = s(sp, "id");
    if (done.has(id)) {
      r.skipped++;
      continue;
    }
    const blocks = canon(relink(blocksOf(sp), ids));
    if (find(s(sp, "title"), blocks) !== undefined) {
      r.skipped++;
      continue;
    }
    const newId = ids.get(id) ?? null;
    await insertSpace(sp, newId, ids);
    here.push([newId ?? id, s(sp, "title"), blocks]);
    r.added++;
  }
}
async function addStore(root: Root, field: string, st: string) {
  const list = root[field];
  if (!Array.isArray(list)) return;
  const mine = new Map((await store.prefs(st)).map((p) => [p.key, p.value]));
  for (const p of list) {
    if (typeof p?.key !== "string" || typeof p?.type !== "string" || typeof p?.value !== "string") continue;
    const m = mine.get(p.key);
    if (m === undefined) {
      await store.setPref(st, p.key, p.type, p.value);
      continue;
    }
    let a: unknown, b: unknown;
    try {
      a = JSON.parse(m);
      b = JSON.parse(p.value);
    } catch {
      continue;
    }
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    const seen = new Set(a.map(canon));
    const before = a.length;
    for (const x of b) if (!seen.has(canon(x))) (a.push(x), seen.add(canon(x)));
    if (a.length !== before) await store.setPref(st, p.key, p.type, JSON.stringify(a));
  }
}
