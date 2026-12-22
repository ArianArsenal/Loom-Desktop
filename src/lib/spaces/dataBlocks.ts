// The logic of the data and time blocks, ported from the phone so both read the same data the same way:
// chart text, database schema (sort, filter, totals, formulas), timeline lanes, timer and countdown.
import { normalize } from "../data/journal";
import { number } from "../data/workouts";
import type { Block } from "../data/spaces";

// ---- Chart: one "Label: value" (or "Label, value") per line in content; type BAR | LINE | PIE in secondaryContent
export function parseChart(text: string): [string, number][] {
  const out: [string, number][] = [];
  for (const line of text.split("\n")) {
    let cut = line.lastIndexOf(":");
    if (cut < 0) cut = line.lastIndexOf(",");
    if (cut < 0) continue;
    const v = number(line.slice(cut + 1));
    if (v === null) continue;
    out.push([line.slice(0, cut).trim(), v]);
  }
  return out;
}
export const chartText = (points: [string, number][]) => points.map(([l, v]) => `${l}: ${fmt(v)}`).join("\n");

/** 3 → "3", 2.5 → "2.5", 1.23456 → "1.23" (the phone's formatNumber) */
export function fmt(v: number): string {
  if (v % 1 === 0 && Math.abs(v) < 1e15) return String(Math.trunc(v));
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

// ---- Database: schema JSON in secondaryContent, rows in tableData (one string per property)
export type PropertyType = "TEXT" | "NUMBER" | "CHECKBOX" | "DATE" | "SELECT" | "MULTI_SELECT" | "STATUS" | "PROGRESS" | "FORMULA" | "URL" | "MEDIA" | "SPACE";
export const PROPERTY_TYPES: PropertyType[] = ["TEXT", "NUMBER", "CHECKBOX", "DATE", "SELECT", "MULTI_SELECT", "STATUS", "PROGRESS", "FORMULA", "URL", "MEDIA", "SPACE"];
export interface Property {
  id: string;
  name: string;
  type: PropertyType;
  options: Record<string, string>;
}
export interface Schema {
  properties: Property[];
  calculations: Record<string, string>; // column index → SUM | AVG | MIN | MAX
  sortColumn: number;
  sortDesc: boolean;
  filterColumn: number;
  filterText: string;
}
export const FORMULA_KEY = "__formula";
export const DEFAULT_STATUSES: Record<string, string> = { "Not Started": "#9E9E9E", "In Progress": "#2196F3", Done: "#4CAF50" };
export const newProperty = (name = "New Property", type: PropertyType = "TEXT"): Property => ({ id: crypto.randomUUID(), name, type, options: {} });

export function getSchema(b: Block): Schema {
  const base: Schema = { properties: [newProperty("Name", "TEXT"), newProperty("Tags", "MULTI_SELECT")], calculations: {}, sortColumn: -1, sortDesc: false, filterColumn: -1, filterText: "" };
  if (!b.secondaryContent.trim()) return base;
  try {
    const s = JSON.parse(b.secondaryContent);
    return {
      ...base,
      ...s,
      properties: Array.isArray(s.properties) ? s.properties.map((p: Partial<Property>) => ({ ...newProperty(), ...p, options: p.options ?? {} })) : base.properties,
      calculations: s.calculations ?? {},
    };
  } catch {
    return base;
  }
}

/** The phone's date cell format, "Mar 4, 2026" */
export const dbDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const parseDbDate = (v: string) => {
  const t = Date.parse(v + " UTC");
  return Number.isNaN(t) ? null : t;
};

/** Row indexes in display order (filter, then sort with empty cells last), as databaseRowOrder. */
export function rowOrder(s: Schema, rows: string[][]): number[] {
  let order = rows.map((_, i) => i);
  const f = s.filterColumn;
  if (f >= 0 && f < s.properties.length && s.filterText.trim()) {
    const needle = normalize(s.filterText.trim());
    order = order.filter((i) => normalize(rows[i][f] ?? "").includes(needle));
  }
  const c = s.sortColumn;
  if (c >= 0 && c < s.properties.length) {
    const type = s.properties[c].type;
    const key = (i: number): number | string | null => {
      const v = rows[i][c] ?? "";
      if (!v.trim()) return null;
      if (type === "NUMBER" || type === "PROGRESS") return number(v);
      if (type === "DATE") return parseDbDate(v) ?? v.toLowerCase();
      if (type === "CHECKBOX") return v === "true" ? 1 : 0;
      return v.toLowerCase();
    };
    order = [...order].sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      if (ka === null && kb === null) return 0;
      if (ka === null) return 1;
      if (kb === null) return -1;
      const r = typeof ka === typeof kb ? (ka < kb ? -1 : ka > kb ? 1 : 0) : String(ka) < String(kb) ? -1 : String(ka) > String(kb) ? 1 : 0;
      return s.sortDesc ? -r : r;
    });
  }
  return order;
}

/** + − × ÷ and brackets over numbers and {Column} values; empty cells count 0; null = "Error". */
export function evaluate(formula: string, columns: Record<string, string>): number | null {
  const names = new Map(Object.keys(columns).map((k) => [k.trim().toLowerCase(), k]));
  let unknown = false;
  const text = formula.replace(/\{([^}]*)\}/g, (_, n: string) => {
    const k = names.get(n.trim().toLowerCase());
    const v = k === undefined ? null : columns[k] ?? "";
    const num = v === null ? null : v.trim() === "" ? 0 : number(v);
    if (num === null) {
      unknown = true;
      return "0";
    }
    return `(${num})`;
  });
  if (unknown) return null;
  const s = text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
  let i = 0;
  const skip = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const fail = () => {
    throw new Error("bad");
  };
  function expr(): number {
    let v = term();
    for (;;) {
      skip();
      if (s[i] === "+") (i++, (v += term()));
      else if (s[i] === "-" || s[i] === "−") (i++, (v -= term()));
      else return v;
    }
  }
  function term(): number {
    let v = factor();
    for (;;) {
      skip();
      if (s[i] === "*" || s[i] === "×") (i++, (v *= factor()));
      else if (s[i] === "/" || s[i] === "÷") (i++, (v /= factor()));
      else return v;
    }
  }
  function factor(): number {
    skip();
    const c = s[i];
    if (c === "(") {
      i++;
      const v = expr();
      skip();
      if (s[i] !== ")") fail();
      i++;
      return v;
    }
    if (c === "-" || c === "−") return i++, -factor();
    if (c === "+") return i++, factor();
    if (c === undefined || !/[\d.,]/.test(c)) fail();
    const start = i;
    while (i < s.length && /[\d.,]/.test(s[i])) i++;
    const n = Number(s.slice(start, i).replace(",", "."));
    if (Number.isNaN(n)) fail();
    return n;
  }
  try {
    const v = expr();
    skip();
    return i === s.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
/** A formula cell's value; old formula columns with nothing written add up the row's numbers. */
export function formulaValue(p: Property, row: string[], names: string[]): number | null {
  const f = p.options[FORMULA_KEY] ?? "";
  if (!f.trim()) return row.map((v) => number(v)).reduce<number>((a, n) => a + (n ?? 0), 0);
  return evaluate(f, Object.fromEntries(names.map((n, i) => [n, row[i] ?? ""])));
}
export function calculate(kind: string, nums: number[]): number {
  if (kind === "SUM") return nums.reduce((a, b) => a + b, 0);
  if (kind === "AVG") return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
  if (kind === "MIN") return nums.length ? Math.min(...nums) : 0;
  if (kind === "MAX") return nums.length ? Math.max(...nums) : 0;
  return 0;
}

// ---- Kanban: kanbanColumns [{id,title,cards:[{id,text,description,priority 1-5,subtasks,tags}]}]
export interface KanbanCard {
  id: string;
  text: string;
  description: string;
  priority: number;
  subtasks: { id: string; text: string; isChecked: boolean }[];
  tags: string[];
}
export interface KanbanColumn {
  id: string;
  title: string;
  cards: KanbanCard[];
}
export const newColumn = (title: string): KanbanColumn => ({ id: crypto.randomUUID(), title, cards: [] });
export const newCard = (text = ""): KanbanCard => ({ id: crypto.randomUUID(), text, description: "", priority: 1, subtasks: [], tags: [] });
export function kanbanColumns(b: Block): KanbanColumn[] {
  const cols = (b.kanbanColumns ?? []) as Partial<KanbanColumn>[];
  if (!cols.length) return [newColumn("To Do"), newColumn("In Progress"), newColumn("Done")];
  return cols.map((c) => ({ id: c.id ?? crypto.randomUUID(), title: c.title ?? "", cards: (c.cards ?? []).map((k) => ({ ...newCard(), ...k })) }));
}
/** Moves a card to column `to` before position `at` (or the end). */
export function moveCard(cols: KanbanColumn[], cardId: string, to: string, at = -1): KanbanColumn[] {
  const card = cols.flatMap((c) => c.cards).find((k) => k.id === cardId);
  if (!card) return cols;
  return cols.map((c) => {
    const cards = c.cards.filter((k) => k.id !== cardId);
    if (c.id !== to) return { ...c, cards };
    const pos = at < 0 ? cards.length : Math.min(at, cards.length);
    return { ...c, cards: [...cards.slice(0, pos), card, ...cards.slice(pos)] };
  });
}
export const PRIORITY_COLORS = ["", "#4CAF50", "#8BC34A", "#FFEB3B", "#FF9800", "#F44336"];

// ---- Timeline: settings in secondaryContent, events are TIMELINE_CARD children with their meta
export interface TimelineSettings {
  mode: "WEEKDAYS" | "TEMPLATE" | "LIVE" | "CUSTOM";
  startDayOfWeek: number; // java Calendar: 1 = Sunday … 7 = Saturday
  granularityMin: number;
  liveStartDateMillis: number;
  startHour: number;
  endHour: number;
  customDays: string[];
}
export interface TimelineMeta {
  dayIndex: number;
  startTimeMin: number;
  durationMin: number;
  colorHex: string;
}
export function timelineSettings(b: Block): TimelineSettings {
  const base: TimelineSettings = { mode: "WEEKDAYS", startDayOfWeek: 2, granularityMin: 30, liveStartDateMillis: Date.now(), startHour: 0, endHour: 24, customDays: ["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6", "Day 7"] };
  try {
    return b.secondaryContent.trim() ? { ...base, ...JSON.parse(b.secondaryContent) } : base;
  } catch {
    return base;
  }
}
export function timelineMeta(b: Block): TimelineMeta {
  const base: TimelineMeta = { dayIndex: 0, startTimeMin: 0, durationMin: 0, colorHex: "#4CAF50" };
  try {
    return b.secondaryContent.trim() ? { ...base, ...JSON.parse(b.secondaryContent) } : base;
  } catch {
    return base;
  }
}
/** The row labels; `liveLabel` writes a LIVE day in the block's own calendar (default: the phone's English). */
export function dayLabels(s: TimelineSettings, liveLabel?: (d: Date) => string): string[] {
  if (s.mode === "TEMPLATE") return [1, 2, 3, 4, 5, 6, 7].map((i) => `Day ${i}`);
  if (s.mode === "CUSTOM") return [...s.customDays, ...Array(7).fill("")].slice(0, 7);
  if (s.mode === "LIVE") {
    return [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = new Date(s.liveStartDateMillis);
      d.setDate(d.getDate() + i);
      if (liveLabel) return liveLabel(d);
      return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} (${d.toLocaleDateString("en-US", { weekday: "short" })})`;
    });
  }
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return [0, 1, 2, 3, 4, 5, 6].map((i) => names[(s.startDayOfWeek - 1 + i) % 7]);
}
/** Side-by-side lanes for overlapping events on a day: id → [lane, lanes that day]. */
export function lanes(metas: Record<string, TimelineMeta>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  const byDay = new Map<number, [string, TimelineMeta][]>();
  for (const e of Object.entries(metas)) byDay.set(e[1].dayIndex, [...(byDay.get(e[1].dayIndex) ?? []), e]);
  for (const events of byDay.values()) {
    const ends: number[] = [];
    const laneOf: Record<string, number> = {};
    events.sort((a, b) => a[1].startTimeMin - b[1].startTimeMin || b[1].durationMin - a[1].durationMin);
    for (const [id, m] of events) {
      let lane = ends.findIndex((e) => e <= m.startTimeMin);
      if (lane < 0) lane = ends.push(0) - 1;
      ends[lane] = m.startTimeMin + Math.max(1, m.durationMin);
      laneOf[id] = lane;
    }
    for (const [id, l] of Object.entries(laneOf)) out[id] = [l, ends.length];
  }
  return out;
}
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// ---- Timer (Pomodoro) and countdown, in secondaryContent
export interface TimerMeta {
  workMin: number;
  breakMin: number;
  mode: "WORK" | "BREAK";
  endsAt: number;
  remainingSec: number;
}
export function timerMeta(b: Block): TimerMeta {
  const base: TimerMeta = { workMin: 25, breakMin: 5, mode: "WORK", endsAt: 0, remainingSec: -1 };
  try {
    return b.secondaryContent.trim() ? { ...base, ...JSON.parse(b.secondaryContent) } : base;
  } catch {
    return base;
  }
}
/** Seconds left now: running (endsAt), paused (remainingSec) or fresh (the whole length). */
export function timeLeft(m: TimerMeta, now: number): number {
  const max = (m.mode !== "BREAK" ? m.workMin : m.breakMin) * 60;
  if (m.endsAt > 0) return Math.min(max, Math.max(0, Math.floor((m.endsAt - now + 999) / 1000)));
  if (m.remainingSec >= 0) return Math.min(m.remainingSec, max);
  return max;
}
export interface CountdownMeta {
  targetTimeMillis: number;
  title: string;
}
export function countdownMeta(b: Block): CountdownMeta {
  try {
    return { targetTimeMillis: 0, title: "Countdown", ...JSON.parse(b.secondaryContent || "{}") };
  } catch {
    return { targetTimeMillis: 0, title: "Countdown" };
  }
}
/** [days, hours, minutes, seconds] left */
export function parts(ms: number): [number, number, number, number] {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
}
