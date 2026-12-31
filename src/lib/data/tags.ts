// Tags are kept apart for Spaces, Tasks and Diary. The phone has one tag list (note_tags, keyed by name), so
// that list stays as it is and a laptop setting says which of the three each tag belongs to, with an optional
// colour of its own there: { name: { space?: colour, task?: colour, diary?: colour } } ("" = the tag's colour).
// A tag no one has placed yet (an old one, or one that came from the phone) goes where it's used, or to all three.
import type { NoteTag } from "../home/homeData.svelte";
import { laptop } from "../prefs.svelte";
import { decodeList, list, remove, save } from "./live.svelte";
import { extrasAll, hasPrivateTag, privateTags, setExtrasAll, setPrivateTags, tagsOfEntry } from "./journalTags";

export type TagScope = "space" | "task" | "diary";
export const SCOPES: TagScope[] = ["space", "task", "diary"];
type ScopeMap = Record<string, Partial<Record<TagScope, string>>>;
const KEY = "tag_scopes";
const DEFAULT_DIARY_TAG = "Personal";

const scopes = (): ScopeMap => laptop.json<ScopeMap>(KEY, {});
const setScopes = (m: ScopeMap) => laptop.setJson(KEY, m);
const HEX = /^#[0-9a-f]{6}$/i;

/** The tags of one part of Loom, each with the colour it has there. Reactive (reads the laptop setting). */
export function scoped(rows: NoteTag[], scope: TagScope): NoteTag[] {
  const m = scopes();
  return rows
    .filter((t) => !m[t.name] || m[t.name][scope] !== undefined)
    .map((t) => {
      const own = m[t.name]?.[scope];
      return own && HEX.test(own) ? { ...t, colorHex: own } : t;
    });
}
export const colorOf = (tags: NoteTag[], name: string, fallback = "var(--primary)") =>
  tags.find((t) => t.name === name && HEX.test(t.colorHex))?.colorHex ?? fallback;

type Spaceish = { id: string; tagsJson: string };
type Taskish = { id: number; tagsJson: string };
type Noteish = { id: number; tag: string; isPrivate: boolean };
async function usage() {
  const [spaces, tasks, notes] = await Promise.all([
    list<Spaceish & Record<string, unknown>>("notion_spaces"),
    list<Taskish & Record<string, unknown>>("tasks"),
    list<Noteish & Record<string, unknown>>("diary_notes"),
  ]);
  return { spaces, tasks, notes };
}

// While a tag is being made, edited, deleted or put back, placing waits (it would see a half-done change)
let busy = 0;
let gen = 0;
async function guarded<T>(f: () => Promise<T>): Promise<T> {
  busy++;
  gen++;
  try {
    return await f();
  } finally {
    busy--;
  }
}

/** Places every tag that isn't placed yet: where it's used, or everywhere. Drops tags that are gone. */
export async function placeTags(_rows?: NoteTag[]) {
  if (busy) return;
  const at = gen;
  const [rows, u] = await Promise.all([list<NoteTag>("note_tags"), usage()]);
  if (busy || gen !== at) return;
  const m = { ...scopes() };
  const names = new Set(rows.map((t) => t.name));
  const loose = rows.filter((t) => !m[t.name]);
  const gone = Object.keys(m).filter((n) => !names.has(n));
  if (!loose.length && !gone.length) return;
  for (const n of gone) delete m[n];
  const inSpaces = new Set(u.spaces.flatMap((s) => decodeList<string>(s.tagsJson)));
  const inTasks = new Set(u.tasks.flatMap((t) => decodeList<string>(t.tagsJson)));
  const inDiary = new Set(u.notes.map((n) => n.tag));
  for (const t of loose) {
    const where: TagScope[] = [];
    if (inSpaces.has(t.name)) where.push("space");
    if (inTasks.has(t.name)) where.push("task");
    if (inDiary.has(t.name)) where.push("diary");
    m[t.name] = Object.fromEntries((where.length ? where : SCOPES).map((s) => [s, ""]));
  }
  await setScopes(m);
}

/** Puts one tag's name in place of another (or takes it away, when `to` is null) on everything in a scope. */
async function retag(scope: TagScope, from: string, to: string | null) {
  const u = await usage();
  const changed: (() => Promise<unknown>)[] = [];
  const swap = (json: string) => {
    const l = decodeList<string>(json);
    if (!l.includes(from)) return null;
    const next = l.flatMap((x) => (x === from ? (to && !l.includes(to) ? [to] : []) : [x]));
    return JSON.stringify(next);
  };
  if (scope === "space")
    for (const s of u.spaces) {
      const j = swap(s.tagsJson);
      if (j !== null) {
        await save("notion_spaces", { ...s, tagsJson: j });
        changed.push(() => save("notion_spaces", { ...s }));
      }
    }
  if (scope === "task")
    for (const t of u.tasks) {
      const j = swap(t.tagsJson);
      if (j !== null) {
        await save("tasks", { ...t, tagsJson: j });
        changed.push(() => save("tasks", { ...t }));
      }
    }
  if (scope === "diary") {
    // Entries can have several tags (the first gives the colour) and a tag can be private: the renamed tag
    // takes its place, a deleted one comes off (the next tag becomes the first, else "Personal"), and an
    // entry is private exactly when one of its tags is
    const extrasBefore = extrasAll();
    const privBefore = privateTags();
    const privAfter = privBefore.flatMap((t) => (t === from ? (to ? [to] : []) : [t]));
    const extras = { ...extrasBefore };
    for (const n of u.notes) {
      const all = tagsOfEntry(n, extrasBefore);
      if (!all.includes(from)) continue;
      const next = [...new Set(all.flatMap((x) => (x === from ? (to ? [to] : []) : [x])))];
      const tag = next[0] ?? DEFAULT_DIARY_TAG;
      const rest = next.slice(1);
      if (rest.length) extras[String(n.id)] = rest;
      else delete extras[String(n.id)];
      const isPrivate = hasPrivateTag(all, privBefore) || hasPrivateTag(next, privAfter) ? hasPrivateTag(next, privAfter) : n.isPrivate;
      if (tag !== n.tag || isPrivate !== n.isPrivate) {
        await save("diary_notes", { ...n, tag, isPrivate });
        changed.push(() => save("diary_notes", { ...n }));
      }
    }
    await setExtrasAll(extras);
    await setPrivateTags(privAfter);
    changed.push(() => setExtrasAll(extrasBefore), () => setPrivateTags(privBefore));
  }
  return changed;
}

/** A new tag in one scope. A tag of that name elsewhere is shared by name, with this colour here. */
export const createTag = (scope: TagScope, name: string, colorHex: string) => guarded(() => create(scope, name, colorHex));
async function create(scope: TagScope, name: string, colorHex: string) {
  name = name.trim();
  const rows = await list<NoteTag>("note_tags");
  const row = rows.find((t) => t.name === name);
  const m = { ...scopes() };
  if (!row) await save("note_tags", { name, colorHex });
  const color = row && row.colorHex.toLowerCase() !== colorHex.toLowerCase() ? colorHex : "";
  m[name] = { ...(row ? (m[name] ?? {}) : {}), [scope]: color };
  await setScopes(m);
  return name;
}

/** Names already taken in a scope (for "You already have this tag"). */
export async function namesIn(scope: TagScope) {
  return scoped(await list<NoteTag>("note_tags"), scope).map((t) => t.name.toLowerCase());
}

/** Renames and/or recolours a tag in one scope only; whatever uses it there follows. Returns Undo. */
export const editTag = (scope: TagScope, tag: NoteTag, name: string, colorHex: string) => guarded(() => edit(scope, tag, name, colorHex));
async function edit(scope: TagScope, tag: NoteTag, name: string, colorHex: string): Promise<() => Promise<void>> {
  name = name.trim();
  const before = { ...scopes() };
  const rows = await list<NoteTag>("note_tags");
  const row = rows.find((t) => t.name === tag.name);
  const others = SCOPES.filter((s) => s !== scope && before[tag.name]?.[s] !== undefined);
  const m: ScopeMap = JSON.parse(JSON.stringify(before));
  let changed: (() => Promise<unknown>)[] = [];
  const made: string[] = [];
  if (name === tag.name) {
    if (!others.length && row) {
      await save("note_tags", { ...row, colorHex });
      m[name] = { [scope]: "" };
    } else m[name] = { ...(m[name] ?? {}), [scope]: row && row.colorHex.toLowerCase() === colorHex.toLowerCase() ? "" : colorHex };
  } else {
    const target = rows.find((t) => t.name === name);
    if (!target) {
      await save("note_tags", { name, colorHex });
      made.push(name);
    }
    m[name] = { ...(target ? (m[name] ?? {}) : {}), [scope]: target && target.colorHex.toLowerCase() === colorHex.toLowerCase() ? "" : target ? colorHex : "" };
    changed = await retag(scope, tag.name, name);
    if (others.length) delete m[tag.name]![scope];
    else {
      delete m[tag.name];
      if (row) await remove("note_tags", { name: tag.name });
    }
  }
  await setScopes(m);
  return () => guarded(async () => {
    if (row) await save("note_tags", { ...row });
    for (const n of made) await remove("note_tags", { name: n });
    for (const c of changed) await c();
    await setScopes(before);
  });
}

/** Deletes a tag from one scope (it stays in the others). Things there lose it; diary entries go to "Personal". */
export const deleteTag = (scope: TagScope, tag: NoteTag) => guarded(() => del(scope, tag));
async function del(scope: TagScope, tag: NoteTag): Promise<() => Promise<void>> {
  const before = { ...scopes() };
  const rows = await list<NoteTag>("note_tags");
  const row = rows.find((t) => t.name === tag.name);
  const changed = await retag(scope, tag.name, null);
  const m: ScopeMap = JSON.parse(JSON.stringify(before));
  const others = SCOPES.filter((s) => s !== scope && m[tag.name]?.[s] !== undefined);
  if (others.length) delete m[tag.name]![scope];
  else {
    delete m[tag.name];
    if (row) await remove("note_tags", { name: tag.name });
  }
  await setScopes(m);
  return () => guarded(async () => {
    if (row) await save("note_tags", { ...row });
    for (const c of changed) await c();
    await setScopes(before);
  });
}
