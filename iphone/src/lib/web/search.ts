// Searches, as the desktop app's Rust core does them: foods (db/mod.rs search_foods), the spaces index and
// search (space_index.rs), and the one search over everything (lib.rs search_all).
import { allSpaceBlocks, builtInFoods, list, loadFoods } from "./store";

type Row = Record<string, any>;

// ---- Foods
const PERSIAN_ALIASES: [string, string][] = [
  ["kebab", "کباب"], ["kabab", "کباب"], ["kabob", "کباب"], ["koobideh", "کوبیده"], ["joojeh", "جوجه"], ["jujeh", "جوجه"],
  ["ghormeh", "قورمه"], ["ghorme", "قورمه"], ["sabzi", "سبزی"], ["gheymeh", "قیمه"], ["fesenjan", "فسنجان"], ["fesenjoon", "فسنجان"],
  ["tahdig", "ته دیگ"], ["polo", "پلو"], ["polow", "پلو"], ["chelo", "چلو"], ["zereshk", "زرشک"], ["baghali", "باقالی"],
  ["ash", "آش"], ["reshteh", "رشته"], ["abgoosht", "آبگوشت"], ["dizi", "دیزی"], ["kotlet", "کتلت"], ["kuku", "کوکو"], ["kookoo", "کوکو"],
  ["halim", "حلیم"], ["sholeh", "شله"], ["doogh", "دوغ"], ["kashk", "کشک"], ["lavash", "لواش"], ["barbari", "بربری"], ["sangak", "سنگک"],
  ["taftoon", "تافتون"], ["mast", "ماست"], ["khoresh", "خورش"], ["khoresht", "خورش"], ["adas", "عدس"], ["dolmeh", "دلمه"],
  ["mirza ghasemi", "میرزا قاسمی"], ["kashke bademjan", "کشک بادمجان"], ["bademjan", "بادمجان"], ["faloodeh", "فالوده"], ["bastani", "بستنی"],
];
const SPELLINGS: [string, string][] = [["nan", "naan"], ["yoghurt", "yogurt"], ["yoghourt", "yogurt"], ["donut", "doughnut"], ["ketchup", "catsup"], ["bbq", "barbecue"], ["hummous", "hummus"], ["houmous", "hummus"]];
const COMMON = ["breast", "white", "cooked", "raw", "plain", "boiled", "grilled", "roasted", "steamed", "fresh", "whole", "baked"];
const ODD = ["feet", "skin", "kiev", "back", "liver", "gizzard", "giblets", "neck", "heart", "cake", "milk", "chips", "split", "dirty"];
const PERSIAN = /[\u0600-\u06FF]/;
const persianFix = (s: string) => s.replaceAll("ي", "ی").replaceAll("ى", "ی").replaceAll("ك", "ک").replace(/[\u200c\u200d]/g, " ");
const isWordChar = (c: string) => /[\p{L}\p{N}]/u.test(c);
const clean = (s: string) =>
  s.split(/\s+/).map((w) => [...w].filter(isWordChar).join("").toLowerCase()).filter(Boolean);
const nameWords = (lower: string) => lower.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Lower is better: the name itself, whole words, words at the start, usual foods, short names */
function rank(name: string, words: string[]): number[] {
  const lower = name.toLowerCase();
  const nw = nameWords(lower);
  const typed = words.join(" ");
  const exact = lower.trim() === typed ? 0 : 1;
  const starts = lower.startsWith(typed) || (nw[0] !== undefined && nw[0] === words[0]) ? 0 : 1;
  const whole = words.every((q) => nw.some((w) => w === q || (w.startsWith(q) && [...q].length >= 4))) ? 0 : 1;
  const usual = nw.filter((w) => COMMON.includes(w)).length - 2 * nw.filter((w) => ODD.includes(w)).length;
  return [exact, whole, starts, -usual, [...name].length];
}
const byRank = (words: string[]) => (a: Row, b: Row) => {
  const ra = rank(a.name, words), rb = rank(b.name, words);
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
  return 0;
};
/** Every word starts a word of the name (like SQLite's full-text prefix match) */
const prefixMatch = (name: string, words: string[]) => {
  const nw = nameWords(persianFix(name).toLowerCase());
  return words.every((q) => nw.some((w) => w.startsWith(q)));
};

export async function searchFoods(text: string, limit = 30, lang = "all"): Promise<Row[]> {
  await loadFoods();
  const pool = (await list("food_items")).filter((f) => (lang === "fa" ? PERSIAN.test(f.name) : lang === "en" ? !PERSIAN.test(f.name) : true));
  const t = persianFix(text);
  const words = clean(t).map((w) => SPELLINGS.find(([a]) => a === w)?.[1] ?? w);
  if (!words.length) return [];
  const fts = (ws: string[]) => pool.filter((f) => prefixMatch(f.name, ws)).slice(0, 600);
  let found = fts(words).sort((a, b) => (a.isUserCreated === b.isUserCreated ? byRank(words)(a, b) : a.isUserCreated ? -1 : 1)).slice(0, limit);
  if (lang !== "en") {
    const typed = words.join(" ");
    const persian = PERSIAN_ALIASES.filter(([en]) => typed.includes(en)).map(([, fa]) => fa);
    if (persian.length) {
      const more = fts(clean(persian.join(" "))).sort((a, b) => [...a.name].length - [...b.name].length);
      for (const m of more) if (found.length < limit && !found.some((f) => f.id === m.id)) found.push(m);
    }
  }
  if (found.length < limit) {
    const needle = t.split(/\s+/).filter(Boolean).join(" ").toLowerCase();
    const more = pool
      .filter((f) => persianFix(f.name).toLowerCase().includes(needle))
      .sort((a, b) => (a.isUserCreated === b.isUserCreated ? [...a.name].length - [...b.name].length : a.isUserCreated ? -1 : 1))
      .slice(0, limit)
      .sort(byRank(words));
    for (const m of more) if (found.length < limit && !found.some((f) => f.id === m.id)) found.push(m);
  }
  return found;
}
export const foodsReady = () => !!builtInFoods();

// ---- Spaces: links, pinned cards and text, kept per space and worked out again only when its blocks change
export const fold = (t: string) => t.toLowerCase().replaceAll("ي", "ی").replaceAll("ك", "ک").replaceAll("ى", "ی");
const cellText = (raw: string) => {
  if (!raw?.trim()) return "";
  try {
    const c = JSON.parse(raw);
    return c && typeof c === "object" && !Array.isArray(c) ? String(c.text ?? "") : raw;
  } catch {
    return raw;
  }
};
interface Summary {
  links: string[];
  pins: Row[];
  text: string;
}
export function summarize(blocks: unknown[]): Summary {
  const s: Summary = { links: [], pins: [], text: "" };
  const parts: string[] = [];
  const seen = new Set<string>();
  const add = (t: unknown) => typeof t === "string" && t && parts.push(t.replaceAll("\u200b", ""));
  const walk = (list: unknown) => {
    for (const b of Array.isArray(list) ? (list as Row[]) : []) {
      add(b.content);
      for (const row of b.tableData ?? []) for (const c of row ?? []) add(cellText(String(c ?? "")));
      for (const g of b.galleryItems ?? []) (add(g.title), add(g.comment));
      for (const day of Object.values(b.calendarEvents ?? {})) for (const ev of (day as Row[]) ?? []) (add(ev.title), add(ev.details));
      if (b.type === "SPACE" && b.url && !seen.has(b.url)) (seen.add(b.url), s.links.push(b.url));
      else if (b.type === "CARD" && String(b.pinnedTab ?? "").trim()) s.pins.push(structuredClone(b));
      if (b.children) walk(b.children);
    }
  };
  walk(blocks);
  s.text = fold(parts.join(" "));
  return s;
}
const index = new Map<string, { raw: unknown[]; s: Summary }>();
async function summaries() {
  const rows = await allSpaceBlocks();
  const live = new Set(rows.map(([id]) => id));
  for (const k of index.keys()) if (!live.has(k)) index.delete(k);
  for (const [id, raw] of rows) if (index.get(id)?.raw !== raw) index.set(id, { raw, s: summarize(raw) });
  return index;
}
export async function spacesIndex() {
  return [...(await summaries())].filter(([, v]) => v.s.links.length || v.s.pins.length).map(([id, v]) => ({ id, links: v.s.links, pins: v.s.pins }));
}
export async function spacesSearch(text: string) {
  const words = fold(text.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return [...(await summaries())].filter(([, v]) => words.every((w) => v.s.text.includes(w))).map(([id]) => id);
}

// ---- One search over everything (Ctrl+K)
export async function searchAll(text: string) {
  const q = fold(text.trim());
  if ([...q].length < 2) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const has = (hay: string) => {
    const h = fold(hay);
    return words.every((w) => h.includes(w));
  };
  const s = (v: Row, k: string) => (typeof v[k] === "string" ? v[k] : "");
  const out: Row[] = [];
  const inside = new Set(await spacesSearch(text));
  for (const sp of (await list("notion_spaces")).filter((x) => x.isDeleted !== true)) {
    const titled = has(s(sp, "title"));
    if (titled || (sp.isPrivate !== true && inside.has(sp.id))) out.push({ kind: "space", id: sp.id, title: s(sp, "title"), detail: titled ? "Space" : "Space · in its text" });
  }
  for (const n of (await list("diary_notes")).filter((x) => x.isPrivate !== true))
    if (has(`${s(n, "title")} ${s(n, "content")} ${s(n, "blocksJson")}`))
      out.push({ kind: "diary", id: n.id, date: s(n, "dateId"), title: s(n, "title") || s(n, "dateId"), detail: `Journal · ${s(n, "dateId")}` });
  for (const t of await list("tasks"))
    if (has(`${s(t, "title")} ${s(t, "description")}`))
      out.push({ kind: "task", id: t.id, title: s(t, "title"), detail: `Task${t.isCompleted ? " · done" : ""}${s(t, "targetDate") ? ` · ${s(t, "targetDate")}` : ""}` });
  for (const h of (await list("habits")).filter((x) => x.archived !== true)) if (has(s(h, "name"))) out.push({ kind: "habit", id: h.id, title: s(h, "name"), detail: "Habit" });
  for (const f of await searchFoods(text, 5)) out.push({ kind: "food", id: f.id, title: s(f, "name"), detail: `Food · ${f.calories} kcal · ${s(f, "servingUnit")}` });
  return out.slice(0, 60);
}
