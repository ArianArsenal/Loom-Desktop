// The web app's storage: the same tables, rows and settings stores as the desktop app's SQLite database
// (src-tauri/src/db), kept in the browser's IndexedDB. Everything is read into memory once when Loom opens
// (one person's data is small), so reads are instant; every write goes to IndexedDB before it's answered.
// Rows follow the same rules as the Rust side: each column gets its kind's empty value when missing, empty
// optional fields are left out, and a missing or 0 id on an auto-id table makes a new row.
import schemaJson from "./schema.json";

type Row = Record<string, any>;
interface Column {
  name: string;
  kind: string;
  notNull: boolean;
}
interface Table {
  name: string;
  columns: Column[];
  primaryKey: string[];
  autoGenerate: boolean;
  fts: boolean;
}
export interface Query {
  eq?: Row;
  range?: [string, any, any];
  order?: string;
  desc?: boolean;
  limit?: number;
  columns?: string[];
}

const TABLES = new Map<string, Table>((schemaJson as { tables: Table[] }).tables.filter((t) => !t.fts).map((t) => [t.name, t]));
export const tableNames = () => [...TABLES.keys()];
export function tableOf(name: string): Table {
  const t = TABLES.get(name);
  if (!t) throw new Error(`unknown table ${name}`);
  return t;
}
function columnOf(t: Table, name: string): Column {
  const c = t.columns.find((x) => x.name === name);
  if (!c) throw new Error(`unknown column ${t.name}.${name}`);
  return c;
}

// ---- Values, as SQLite would keep them (to_sql then from_sql in db/mod.rs)
function value(c: Column, v: any): any {
  if (v === null || v === undefined) {
    if (!c.notNull) return null;
    v = null;
  }
  switch (c.kind) {
    case "bool":
      return typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : false;
    case "int":
      return typeof v === "number" ? Math.round(v) : typeof v === "boolean" ? Number(v) : 0;
    case "real":
      return typeof v === "number" ? v : 0;
    case "json": {
      if (typeof v === "string") {
        try {
          return JSON.parse(v);
        } catch {
          return [];
        }
      }
      return v ?? [];
    }
    default:
      return typeof v === "string" ? v : v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}
/** A row as stored: every column, empty optional ones left out */
function normalize(t: Table, row: Row): Row {
  const out: Row = {};
  for (const c of t.columns) {
    const v = value(c, row[c.name]);
    if (v !== null) out[c.name] = v;
  }
  return out;
}
const keyOf = (t: Table, row: Row) => t.primaryKey.map((k) => String(row[k] ?? "")).join("\u0001");

// ---- IndexedDB
const DB_NAME = "loom";
let idb: IDBDatabase | null = null;
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ["rows", "prefs", "space_blocks", "media", "meta"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Couldn't save (is the phone's storage full?)"));
  });
const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

// ---- In memory
const tables = new Map<string, Map<string, Row>>();
const prefStores = new Map<string, Map<string, { key: string; type: string; value: string }>>();
const blocks = new Map<string, unknown[]>();
const nextId = new Map<string, number>();
let ready: Promise<void> | null = null;

/** Reads everything once (and asks the browser to keep it, so it isn't cleared when space runs low) */
export function init(): Promise<void> {
  ready ??= (async () => {
    idb = await openDb();
    navigator.storage?.persist?.().catch(() => {});
    for (const n of TABLES.keys()) tables.set(n, new Map());
    prefStores.clear();
    blocks.clear();
    const tx = idb.transaction(["rows", "prefs", "space_blocks"], "readonly");
    const [rowKeys, rowVals, prefKeys, prefVals, blockKeys, blockVals] = await Promise.all([
      req(tx.objectStore("rows").getAllKeys()),
      req(tx.objectStore("rows").getAll()),
      req(tx.objectStore("prefs").getAllKeys()),
      req(tx.objectStore("prefs").getAll()),
      req(tx.objectStore("space_blocks").getAllKeys()),
      req(tx.objectStore("space_blocks").getAll()),
    ]);
    rowKeys.forEach((k, i) => {
      const [table, key] = String(k).split("\u0002");
      tables.get(table)?.set(key, rowVals[i]);
    });
    prefKeys.forEach((k, i) => {
      const [store, key] = String(k).split("\u0002");
      if (!prefStores.has(store)) prefStores.set(store, new Map());
      prefStores.get(store)!.set(key, prefVals[i]);
    });
    blockKeys.forEach((k, i) => blocks.set(String(k), blockVals[i]));
    for (const [n, t] of TABLES) if (t.autoGenerate) nextId.set(n, Math.max(0, ...[...tables.get(n)!.values()].map((r) => Number(r[t.primaryKey[0]]) || 0)) + 1);
  })();
  return ready;
}

// ---- Built-in foods (static-web/foods.json), part of food_items but never stored: loaded when first needed
let foods: Map<string, Row> | null = null;
let foodsLoading: Promise<void> | null = null;
export function loadFoods(): Promise<void> {
  foodsLoading ??= (async () => {
    const res = await fetch(`${import.meta.env.BASE_URL ?? "/"}foods.json`.replace(/\/{2,}/g, "/"));
    const list: [number, string, string, number, number, number, number][] = await res.json();
    foods = new Map(list.map(([id, name, servingUnit, calories, protein, carbs, fats]) => [String(id), { id, name, servingUnit, calories, protein, carbs, fats, isUserCreated: false }]));
    const last = list.at(-1)?.[0] ?? 0;
    nextId.set("food_items", Math.max(nextId.get("food_items") ?? 1, last + 1));
  })();
  return foodsLoading;
}
export const builtInFoods = () => foods;

/** All rows of a table (built-in foods included once loaded; ones the user replaced or removed left out) */
function allRows(name: string): Row[] {
  const mine = tables.get(name)!;
  if (name !== "food_items" || !foods) return [...mine.values()];
  const hidden = hiddenFoods();
  const out = [...mine.values()];
  for (const [k, f] of foods) if (!mine.has(k) && !hidden.has(k)) out.push(f);
  return out;
}
const hiddenFoods = () => new Set<string>(JSON.parse(prefStores.get("web")?.get("hidden_foods")?.value ?? "[]"));

// ---- Reads
function matches(t: Table, r: Row, q: Query): boolean {
  for (const [k, v] of Object.entries(q.eq ?? {})) {
    const c = columnOf(t, k);
    const want = value(c, v);
    const have = r[k] ?? (c.notNull ? value(c, null) : null);
    if (c.kind === "json" ? JSON.stringify(have) !== JSON.stringify(want) : have !== want) return false;
  }
  if (q.range) {
    const [k, from, to] = q.range;
    const c = columnOf(t, k);
    const v = r[k];
    if (v === undefined || v === null || v < value(c, from) || v > value(c, to)) return false;
  }
  return true;
}
export async function list(name: string, q: Query = {}): Promise<Row[]> {
  await init();
  const t = tableOf(name);
  if (name === "food_items") await loadFoods();
  let out = allRows(name).filter((r) => matches(t, r, q));
  if (q.order) {
    const k = q.order;
    columnOf(t, k);
    out.sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (q.desc ? -1 : 1));
  }
  if (q.limit !== undefined) out = out.slice(0, q.limit);
  if (q.columns?.length) out = out.map((r) => Object.fromEntries(q.columns!.filter((c) => c in r).map((c) => [c, r[c]])));
  return out.map((r) => structuredClone(r));
}
export async function count(name: string, q: Query = {}) {
  await init();
  const t = tableOf(name);
  if (name === "food_items") await loadFoods();
  return allRows(name).filter((r) => matches(t, r, q)).length;
}

// ---- Writes: each change is written to IndexedDB before it's answered. Inside batch() (an import) the changes
// are gathered and written in one go at the end: all of it is kept, or none (then memory is read back).
type Op = { store: string; key: string; value?: unknown; del?: boolean; clear?: boolean };
let gathering: Op[] | null = null;
async function write(ops: Op[]) {
  if (gathering) return void gathering.push(...ops);
  if (!ops.length) return;
  const stores = [...new Set(ops.map((o) => o.store))];
  const tx = idb!.transaction(stores, "readwrite");
  for (const o of ops) {
    const st = tx.objectStore(o.store);
    if (o.clear) st.clear();
    else if (o.del) st.delete(o.key);
    else st.put(o.value, o.key);
  }
  await done(tx);
}
/** Runs `f` with every write it makes saved together at the end (one transaction) */
export async function batch<T>(f: () => Promise<T>): Promise<T> {
  await init();
  if (gathering) return f();
  gathering = [];
  try {
    const out = await f();
    const ops = gathering;
    gathering = null;
    await write(ops);
    return out;
  } catch (e) {
    gathering = null;
    // Nothing was written: memory goes back to what's stored
    ready = null;
    await init();
    throw e;
  }
}
const putRows = (name: string, rows: Row[]) => {
  const t = tableOf(name);
  return write(rows.map((r) => ({ store: "rows", key: `${name}\u0002${keyOf(t, r)}`, value: r })));
};
function prepare(name: string, row: Row): Row {
  const t = tableOf(name);
  const pk = t.primaryKey[0];
  const r = normalize(t, row);
  if (t.autoGenerate && !(Number(row[pk]) > 0)) {
    const id = nextId.get(name) ?? 1;
    nextId.set(name, id + 1);
    r[pk] = id;
  } else if (t.autoGenerate) nextId.set(name, Math.max(nextId.get(name) ?? 1, Number(r[pk]) + 1));
  return r;
}
export async function upsert(name: string, row: Row): Promise<Row> {
  return (await upsertMany(name, [row]))[0];
}
export async function upsertMany(name: string, rows: Row[]): Promise<Row[]> {
  await init();
  const t = tableOf(name);
  const prepared = rows.map((r) => prepare(name, r));
  await putRows(name, prepared);
  const m = tables.get(name)!;
  for (const r of prepared) m.set(keyOf(t, r), r);
  return prepared.map((r) => structuredClone(r));
}
export async function remove(name: string, eq: Row): Promise<number> {
  await init();
  const t = tableOf(name);
  if (!Object.keys(eq).length) throw new Error("refusing to delete without a condition");
  if (name === "food_items") await loadFoods();
  const gone = allRows(name).filter((r) => matches(t, r, { eq }));
  if (!gone.length) return 0;
  const ops: Op[] = [];
  const m = tables.get(name)!;
  const hidden = hiddenFoods();
  for (const r of gone) {
    const k = keyOf(t, r);
    ops.push({ store: "rows", key: `${name}\u0002${k}`, del: true });
    m.delete(k);
    if (name === "food_items" && foods?.has(k)) hidden.add(k);
  }
  if (name === "food_items" && hidden.size) {
    const p = { key: "hidden_foods", type: "string", value: JSON.stringify([...hidden]) };
    ops.push({ store: "prefs", key: "web\u0002hidden_foods", value: p });
    if (!prefStores.has("web")) prefStores.set("web", new Map());
    prefStores.get("web")!.set("hidden_foods", p);
  }
  await write(ops);
  return gone.length;
}
/** Every row of a table (your own foods only: the built-in ones stay) */
export async function clearTable(name: string) {
  await init();
  const t = tableOf(name);
  const m = tables.get(name)!;
  await write([...m.values()].map((r) => ({ store: "rows", key: `${name}\u0002${keyOf(t, r)}`, del: true })));
  m.clear();
}
/** Every setting of one store */
export async function clearPrefStore(store: string, keep: string[] = []) {
  await init();
  const m = prefStores.get(store);
  if (!m) return;
  const gone = [...m.keys()].filter((k) => !keep.includes(k));
  await write(gone.map((k) => ({ store: "prefs", key: `${store}\u0002${k}`, del: true })));
  for (const k of gone) m.delete(k);
}
/** Every space's blocks */
export async function clearSpaceBlocks() {
  await init();
  await write([...blocks.keys()].map((k) => ({ store: "space_blocks", key: k, del: true })));
  blocks.clear();
}
/** Empties every table, settings store and space (Erase all, Replace with a backup); photos stay unless `media` */
export async function clearAll(media = false) {
  await init();
  await write(["rows", "prefs", "space_blocks", ...(media ? ["media"] : [])].map((store) => ({ store, key: "", clear: true })));
  for (const m of tables.values()) m.clear();
  prefStores.clear();
  blocks.clear();
  for (const [n, t] of TABLES) if (t.autoGenerate) nextId.set(n, n === "food_items" && foods ? Math.max(...[...foods.keys()].map(Number)) + 1 : 1);
}

// ---- Settings stores
export async function prefs(store: string) {
  await init();
  return [...(prefStores.get(store)?.values() ?? [])].sort((a, b) => (a.key < b.key ? -1 : 1)).map((p) => ({ ...p }));
}
export async function setPref(store: string, key: string, type: string, val: string | null) {
  await init();
  await write([val === null ? { store: "prefs", key: `${store}\u0002${key}`, del: true } : { store: "prefs", key: `${store}\u0002${key}`, value: { key, type, value: val } }]);
  if (!prefStores.has(store)) prefStores.set(store, new Map());
  if (val === null) prefStores.get(store)!.delete(key);
  else prefStores.get(store)!.set(key, { key, type, value: val });
}

// ---- Spaces' block trees
export async function spaceBlocks(id: string) {
  await init();
  return structuredClone(blocks.get(id) ?? []);
}
export async function setSpaceBlocks(id: string, b: unknown[]) {
  await init();
  await write([{ store: "space_blocks", key: id, value: b }]);
  blocks.set(id, structuredClone(b));
}
export const allSpaceBlocks = async () => {
  await init();
  return [...blocks.entries()];
};

// ---- Photos and other media: kept as files inside IndexedDB, under the phone's own url form
export const MEDIA_PREFIX = "file:///data/user/0/com.example.loom/files/";
export const mediaName = (url: string) => url.split(/[\\/]/).pop() ?? "";
const TYPE_BY_EXT: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", webm: "audio/webm", mp4: "video/mp4", mov: "video/quicktime", pdf: "application/pdf" };
const typeFromName = (name: string) => TYPE_BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? "";
// Kept as raw bytes, not as a Blob: some Safari versions can't store files in IndexedDB
export async function putMedia(name: string, data: Blob) {
  await init();
  const bytes = await data.arrayBuffer();
  await write([{ store: "media", key: name, value: { type: data.type, bytes } }]);
}
export async function getMedia(name: string): Promise<Blob | undefined> {
  await init();
  const v = await req(idb!.transaction("media", "readonly").objectStore("media").get(name));
  if (!v) return undefined;
  if (v instanceof Blob) return v;
  return new Blob([v.bytes], { type: v.type || typeFromName(name) });
}
export async function mediaNames(): Promise<string[]> {
  await init();
  return (await req(idb!.transaction("media", "readonly").objectStore("media").getAllKeys())).map(String);
}
