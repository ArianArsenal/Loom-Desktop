// Sync with the phone over Wi-Fi: the Rust side (src-tauri/src/sync) does the work; this holds what
// the Sync window shows. Nothing listens unless the window is open.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type FieldDiff = { field: string; phone: unknown; laptop: unknown };
export type Conflict = {
  id: number;
  list: string;
  uid: string;
  label: string;
  /** "edit", "phoneDeleted" or "laptopDeleted" */
  what: string;
  fields: FieldDiff[];
  canKeepBoth: boolean;
};
export type Counts = { added: number; changed: number; removed: number };
export type Summary = { phone: Counts; laptop: Counts; filesIn: number; filesOut: number };
export type Status = {
  open: boolean;
  stage: "" | "waiting" | "pairing" | "syncing" | "choosing" | "done" | "error" | "closed";
  code: string;
  addresses: string[];
  port: number;
  phone: string | null;
  message: string;
  conflicts: Conflict[];
  summary: Summary | null;
  lastSync: number | null;
};
export type Choice = "phone" | "laptop" | "both";

const empty: Status = { open: false, stage: "", code: "", addresses: [], port: 0, phone: null, message: "", conflicts: [], summary: null, lastSync: null };

class SyncState {
  status = $state<Status>({ ...empty });
  #listening = false;

  async #listen() {
    if (this.#listening) return;
    this.#listening = true;
    await listen<Status>("loom://sync", (e) => (this.status = e.payload));
  }
  async refresh() {
    await this.#listen();
    this.status = await invoke<Status>("sync_info");
  }
  async open() {
    await this.#listen();
    this.status = await invoke<Status>("sync_open");
  }
  async close() {
    await invoke("sync_close");
  }
  async choose(choices: Record<number, Choice>) {
    await invoke("sync_choose", { choices });
  }
  async unpair() {
    await invoke("sync_unpair");
    await this.refresh();
  }
}

export const sync = new SyncState();

/** "consumedFoodsJson" -> "Consumed foods" */
export function fieldName(f: string): string {
  const named: Record<string, string> = {
    _parent: "Position",
    blocksJson: "Text",
    content: "Text",
    tagsJson: "Tags",
    imagesJson: "Photos",
    subtasksJson: "Subtasks",
    sectionId: "Section",
    waterIntakeMl: "Water (ml)",
    weightLogKg: "Weight (kg)",
    value: "List",
  };
  if (named[f]) return named[f];
  const words = f
    .replace(/Json$/, "")
    .replace(/Millis$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A value as a short readable text */
export function shown(field: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "(empty)";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number" && /Millis$|^timestamp$|^updatedAt$|^createdAt$/.test(field)) return v ? new Date(v).toLocaleString() : "(none)";
  if (typeof v === "string") {
    const t = v.trim();
    if ((t.startsWith("[") && t.endsWith("]")) || (t.startsWith("{") && t.endsWith("}"))) {
      try {
        const parsed = JSON.parse(t);
        if (Array.isArray(parsed)) {
          const texts = parsed.map((x) => (typeof x === "string" ? x : (x?.content ?? x?.title ?? x?.name ?? x?.text ?? x?.foodName ?? ""))).filter(Boolean);
          if (!parsed.length) return "(none)";
          return texts.length ? cut(texts.join(" · ")) : `${parsed.length} item${parsed.length === 1 ? "" : "s"}`;
        }
        if (parsed && typeof parsed === "object") return pairs(parsed);
      } catch {
        /* plain text */
      }
    }
    return cut(t);
  }
  if (v && typeof v === "object" && !Array.isArray(v)) return pairs(v as Record<string, unknown>);
  return cut(JSON.stringify(v));
}

/** {"waist": 80, "chest": 95} -> "waist 80 · chest 95" */
function pairs(o: Record<string, unknown>): string {
  const e = Object.entries(o);
  if (!e.length) return "(none)";
  return cut(e.map(([k, x]) => `${fieldName(k)} ${typeof x === "object" ? JSON.stringify(x) : x}`).join(" · "));
}

export type Part = { text: string; mark: "" | "changed" | "only"; detail?: string };

/** A list (or a list kept as JSON text), else null */
function asList(v: unknown): unknown[] | null {
  if (Array.isArray(v)) return v;
  if (typeof v === "string" && v.trim().startsWith("[")) {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** One item of a list as words: a subtask with its tick, an exercise with sets × reps… */
function itemText(x: any, ticks = false): string {
  if (x === null || typeof x !== "object") return String(x);
  const name = x.title ?? x.name ?? x.foodName ?? x.content ?? x.text ?? "";
  if ("sets" in x || "reps" in x) {
    const amount = x.isTimeBased && x.durationInSeconds ? `${x.sets || 1}× ${x.durationInSeconds} s` : `${x.sets || 1}×${x.reps ?? 0}`;
    return `${name} ${amount}${x.weight ? ` @ ${x.weight} kg` : ""}`.trim();
  }
  if ("amountMl" in x) return `${Math.round((x.amountMl ?? 0) * (x.hydrationFactor ?? 1))} ml`;
  if ("calories" in x && name) return `${name} (${Math.round(x.calories)} kcal)`;
  const tick = ticks || "isCompleted" in x || "isChecked" in x ? (x.isCompleted || x.isChecked ? " ✓" : " ☐") : "";
  return name ? `${name}${tick}` : cut(JSON.stringify(x));
}
const idOf = (x: any): string | null => (x !== null && typeof x === "object" && x.id !== undefined ? String(x.id) : null);
const nameOf = (x: any): string =>
  x !== null && typeof x === "object" ? String(x.name ?? x.title ?? x.foodName ?? x.content ?? JSON.stringify(x)).trim().toLowerCase() : JSON.stringify(x);

/** Compare two JSON values loosely: key order, 0 vs 0.0 and left-out empty defaults don't count */
function sameish(a: any, b: any): boolean {
  const blank = (v: any) => v === undefined || v === null || v === false || v === 0 || v === "" || v === "[]" || v === "{}" || (Array.isArray(v) && !v.length);
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => (k in a && k in b ? sameish(a[k], b[k]) : blank(a[k]) && blank(b[k])));
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameish(x, b[i]));
  return a === b;
}

const blankish = (v: any) => v === undefined || v === null || v === false || v === 0 || v === "" || v === "[]" || v === "{}" || (Array.isArray(v) && !v.length);
const short = (v: any): string =>
  v === undefined || v === null || v === "" ? "(empty)" : typeof v === "boolean" ? (v ? "Yes" : "No") : cut(typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, 60);

/** What differs inside two versions of one item, as this side has it ("Brand: Neutrogena") */
function detailOf(x: any, other: any): string | undefined {
  if (!x || !other || typeof x !== "object" || typeof other !== "object") return undefined;
  const keys = [...new Set([...Object.keys(x), ...Object.keys(other)])].filter((k) => k !== "id" && k !== "children");
  const diff = keys
    .filter((k) => (k in x && k in other ? !sameish(x[k], other[k]) : !(blankish(x[k]) && blankish(other[k]))))
    // The tick already shows on the item itself
    .filter((k) => k !== "isCompleted" && k !== "isChecked");
  if (!diff.length && keys.some((k) => (k === "isCompleted" || k === "isChecked") && !!x[k] !== !!other[k])) return "";
  if (!diff.length) return undefined;
  // A yes/no the other side has but this one leaves out is a "No"
  return diff.map((k) => `${fieldName(k)}: ${short(x[k] === undefined && typeof other[k] === "boolean" ? false : x[k])}`).join(" · ");
}

/**
 * Two versions of a list, item by item (matched by id, else by name): what's only on one side and
 * what differs is marked, with what differs, so a difference shows even when the names match.
 */
export function listDiff(phone: unknown, laptop: unknown): { phone: Part[]; laptop: Part[] } | null {
  const p = asList(phone);
  const l = asList(laptop);
  if (!p || !l) return null;
  // Pair the items: the same id first, then the same name (each device may have made its own ids)
  const pairP = new Map<number, number>();
  const usedL = new Set<number>();
  p.forEach((x, i) => {
    const id = idOf(x);
    const j = id === null ? -1 : l.findIndex((y, k) => !usedL.has(k) && idOf(y) === id);
    if (j >= 0) {
      pairP.set(i, j);
      usedL.add(j);
    }
  });
  p.forEach((x, i) => {
    if (pairP.has(i)) return;
    const j = l.findIndex((y, k) => !usedL.has(k) && nameOf(y) === nameOf(x));
    if (j >= 0) {
      pairP.set(i, j);
      usedL.add(j);
    }
  });
  const pairL = new Map([...pairP].map(([i, j]) => [j, i]));
  // A list of tickable things: an item without the field is simply not ticked
  const ticks = [...p, ...l].some((x: any) => x && typeof x === "object" && ("isCompleted" in x || "isChecked" in x));
  const side = (list: unknown[], pairs: Map<number, number>, other: unknown[]): Part[] =>
    list.map((x, i) => {
      const j = pairs.get(i);
      if (j === undefined) return { text: itemText(x, ticks), mark: "only" };
      const detail = detailOf(x, other[j]);
      if (detail === undefined) return { text: itemText(x, ticks), mark: "" };
      return detail ? { text: itemText(x, ticks), mark: "changed", detail } : { text: itemText(x, ticks), mark: "changed" };
    });
  return { phone: side(p, pairP, l), laptop: side(l, pairL, p) };
}

function cut(t: string): string {
  return t.length > 160 ? t.slice(0, 160) + "…" : t;
}

export function counts(c: Counts): string {
  const parts = [c.added && `${c.added} added`, c.changed && `${c.changed} changed`, c.removed && `${c.removed} removed`].filter(Boolean);
  return parts.length ? parts.join(", ") : "nothing new";
}
