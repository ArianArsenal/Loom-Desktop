// Spaces (port of data/models/SandboxModels.kt, ui/sandbox/SandboxViewModel.kt and the hub's search
// and sorting). A space is a row in notion_spaces; its blocks are one nested JSON tree in space_blocks,
// exactly as backups carry it. Blocks keep every field the phone has, even ones this app doesn't edit.
import { openBlocks, sealBlocks, vault } from "../security/vault";
import { spacesApi } from "../api";
export { spacesApi };
import { list, remove, save, uuid, versions } from "./live.svelte";
import { normalize } from "./journal";
import { isJalali } from "../dates.svelte";

export interface TextFormatSpan {
  start: number;
  end: number;
  type: string; // BOLD | ITALIC | UNDERLINE | STRIKE | HIGHLIGHT | COLOR
  value?: string;
}
export interface GalleryItem {
  id: string;
  url: string; // a media url, or "#RRGGBB" for a solid colour
  title: string;
  comment: string;
  timestamp: number;
}
export interface ChecklistItem {
  id: string;
  text: string;
  isChecked: boolean;
}
export interface CalendarEvent {
  id: string;
  title: string;
  type: string; // Task | Checklist | Image
  details: string;
  checklist: ChecklistItem[];
  imageUrl: string;
  frequency: string;
}
export interface Block {
  id: string;
  type: string;
  content: string;
  textFormats: TextFormatSpan[];
  secondaryContent: string;
  icon: string;
  url: string;
  isChecked: boolean;
  isExpanded: boolean;
  progress: number;
  tableData: string[][];
  colWidths: number[];
  rowHeights: number[];
  calendarEvents: Record<string, CalendarEvent[]>;
  kanbanColumns: unknown[];
  sketchStrokes: unknown[];
  children: Block[];
  galleryItems: GalleryItem[];
  pinnedTab: string;
  isLocked: boolean;
  /** How far the line is indented (laptop only for now; absent = not indented) */
  indent?: number;
  /** Date blocks: their own calendar, whatever Settings says (laptop only for now; absent = follow Settings) */
  dateSystem?: "JALALI" | "GREGORIAN";
  [other: string]: unknown;
}
export interface Space {
  id: string;
  title: string;
  icon: string; // an emoji, or "iconName|#RRGGBB"
  bannerUrl: string; // "#RRGGBB", a media url, or ""
  updatedAt: number;
  isPinned: boolean;
  tagsJson: string;
  isPrivate: boolean;
  isDeleted: boolean;
  deletedAt: number;
}

/** The block types this app can show and edit (more come in later rounds). */
/** Blocks whose text is typed straight into the line. */
export const TEXT_TYPES = ["TEXT", "HEADING", "HEADING_2", "HEADING_3", "HEADING_4", "BULLET", "NUMBER", "TODO", "QUOTE", "CALLOUT", "TOGGLE"];
/** Blocks that hold other blocks. */
export const CONTAINERS = ["TOGGLE", "CARD"];
export const TRASH_DAYS = 30;
/** Blocks that show dates: each keeps its own Jalali or Gregorian choice. */
export const DATE_BLOCKS = ["CALENDAR", "COUNTDOWN", "TIMELINE", "GALLERY", "DATABASE"];
/** Whether a date block shows Jalali dates (its own choice, or Settings for blocks made before it had one). */
export const jalaliOf = (b: Pick<Block, "dateSystem">) => (b.dateSystem ? b.dateSystem === "JALALI" : isJalali());

const ZWSP = String.fromCharCode(0x200b);

export function newBlock(type = "TEXT", p: Partial<Block> = {}): Block {
  return {
    id: p.id ?? uuid(), type, content: "", textFormats: [], secondaryContent: "", icon: "💡", url: "", isChecked: false,
    isExpanded: type === "TOGGLE", progress: 0, tableData: type === "TABLE" ? [["", "", ""], ["", "", ""], ["", "", ""]] : [],
    colWidths: [], rowHeights: [], calendarEvents: {}, kanbanColumns: [], sketchStrokes: [], children: [], galleryItems: [],
    pinnedTab: "", isLocked: false, ...(DATE_BLOCKS.includes(type) ? { dateSystem: isJalali() ? "JALALI" : "GREGORIAN" } : {}), ...p,
  };
}

/**
 * A block as read from storage, with every field present. The phone keeps a zero-width space at the
 * start of typed text; here it's dropped (and the formatting moved back by one) so offsets match.
 */
export function normalizeBlock(raw: Partial<Block>): Block {
  // Its own id is kept (no new one is made just to be replaced)
  const b = { ...newBlock(raw.type ?? "TEXT", raw.id ? { id: raw.id } : {}), ...raw } as Block;
  b.children = (raw.children ?? []).map(normalizeBlock);
  if (typeof b.content === "string" && b.content.startsWith(ZWSP)) {
    b.content = b.content.slice(1);
    b.textFormats = (b.textFormats ?? []).map((f) => ({ ...f, start: Math.max(0, f.start - 1), end: Math.max(0, f.end - 1) })).filter((f) => f.end > f.start);
  }
  b.content = (b.content ?? "").replaceAll(ZWSP, "");
  return b;
}

// ---- Tree helpers (all return new trees)

export type Path = number[];

/** Every block with its path, depth-first in reading order. */
export function flatten(blocks: Block[], path: Path = []): { block: Block; path: Path }[] {
  return blocks.flatMap((b, i) => [{ block: b, path: [...path, i] }, ...flatten(b.children, [...path, i])]);
}
export function find(blocks: Block[], id: string): { block: Block; path: Path } | null {
  return flatten(blocks).find((x) => x.block.id === id) ?? null;
}
/** The list holding the block at `path`, and its index there. */
function locate(blocks: Block[], path: Path): [Block[], number] {
  let listRef = blocks;
  for (const i of path.slice(0, -1)) listRef = listRef[i].children;
  return [listRef, path[path.length - 1]];
}
const cloneTree = (blocks: Block[]): Block[] => blocks.map((b) => ({ ...b, children: cloneTree(b.children) }));

export function update(blocks: Block[], id: string, patch: Partial<Block> | ((b: Block) => Block)): Block[] {
  return blocks.map((b) => {
    if (b.id === id) return typeof patch === "function" ? patch(b) : { ...b, ...patch };
    return b.children.length ? { ...b, children: update(b.children, id, patch) } : b;
  });
}
export function removeBlock(blocks: Block[], id: string): Block[] {
  return blocks.filter((b) => b.id !== id).map((b) => (b.children.length ? { ...b, children: removeBlock(b.children, id) } : b));
}
/** Puts `nb` right after the block `afterId` (in the same list), or at the end. */
export function insertAfter(blocks: Block[], afterId: string | null, nb: Block): Block[] {
  const tree = cloneTree(blocks);
  const at = afterId ? find(tree, afterId) : null;
  if (!at) return [...tree, nb];
  const [listRef, i] = locate(tree, at.path);
  listRef.splice(i + 1, 0, nb);
  return tree;
}
/** Puts `nb` as the first child of a toggle or card. */
export function insertChild(blocks: Block[], parentId: string, nb: Block): Block[] {
  return update(blocks, parentId, (p) => ({ ...p, children: [nb, ...p.children], isExpanded: true }));
}
/** Moves a block one place up or down within its list. */
export function move(blocks: Block[], id: string, by: number): Block[] {
  const tree = cloneTree(blocks);
  const at = find(tree, id);
  if (!at) return blocks;
  const [listRef, i] = locate(tree, at.path);
  const j = i + by;
  if (j < 0 || j >= listRef.length) return blocks;
  [listRef[i], listRef[j]] = [listRef[j], listRef[i]];
  return tree;
}
/** Moves a block to sit before `beforeId` (null = end of the top list). */
export function moveBefore(blocks: Block[], id: string, beforeId: string | null): Block[] {
  const at = find(blocks, id);
  if (!at || id === beforeId) return blocks;
  if (beforeId && find(at.block.children, beforeId)) return blocks; // not into itself
  let tree = removeBlock(blocks, id);
  if (!beforeId) return [...tree, at.block];
  const target = find(tree, beforeId);
  if (!target) return blocks;
  tree = cloneTree(tree);
  const [listRef, i] = locate(tree, target.path);
  listRef.splice(i, 0, at.block);
  return tree;
}
/** Into the toggle or card just above it (as its last child). */
/** How far a line is indented (laptop: a number on the block; the phone shows the line un-indented) */
export const MAX_INDENT = 6;
export const indentOf = (b: Block) => Math.max(0, Math.min(MAX_INDENT, Math.floor(Number(b.indent) || 0)));
/** Tab: into the toggle or card just above (when it isn't indented itself), otherwise one step further in,
 * at most one step deeper than the line above it. */
export function indent(blocks: Block[], id: string): Block[] {
  const at = find(blocks, id);
  if (!at) return blocks;
  const [listRef, i] = locate(blocks, at.path);
  const prev = listRef[i - 1];
  if (!prev) return blocks;
  const level = indentOf(at.block);
  if (level === 0 && CONTAINERS.includes(prev.type)) {
    return update(removeBlock(blocks, id), prev.id, (p) => ({ ...p, children: [...p.children, at.block], isExpanded: true }));
  }
  if (level >= MAX_INDENT || level > indentOf(prev)) return blocks;
  return update(blocks, id, (b) => ({ ...b, indent: level + 1 }));
}
/** Shift+Tab: one step back out; a line that isn't indented leaves its toggle or card, to just after it. */
export function outdent(blocks: Block[], id: string): Block[] {
  const at = find(blocks, id);
  if (!at) return blocks;
  const level = indentOf(at.block);
  if (level > 0) {
    return update(blocks, id, (b) => {
      const { indent: _, ...rest } = b;
      return (level > 1 ? { ...rest, indent: level - 1 } : rest) as Block;
    });
  }
  if (at.path.length < 2) return blocks;
  let parent = blocks[at.path[0]];
  for (const i of at.path.slice(1, -1)) parent = parent.children[i];
  return insertAfter(removeBlock(blocks, id), parent.id, at.block);
}
/** A copy with new ids everywhere (duplicating a block or a whole space). */
export const reId = (b: Block): Block => ({ ...b, id: uuid(), children: b.children.map(reId) });

// ---- Text formatting spans

/** Spans after text changed from `before` to `after` (the phone's adjustFormats). */
export function adjustFormats(before: string, after: string, spans: TextFormatSpan[], caret: number): TextFormatSpan[] {
  const diff = after.length - before.length;
  if (!diff) return spans;
  const at = diff > 0 ? caret - diff : caret;
  return spans
    .map((f) => {
      if (f.end <= at) return f;
      if (at < f.start) return { ...f, start: f.start + diff, end: f.end + diff };
      return { ...f, end: f.end + diff };
    })
    .filter((f) => f.start >= 0 && f.start < f.end);
}
/** The spans of text split at `at`: what stays and what moves to the new line. */
export function splitFormats(spans: TextFormatSpan[], at: number): [TextFormatSpan[], TextFormatSpan[]] {
  const left = spans.filter((f) => f.start < at).map((f) => ({ ...f, end: Math.min(f.end, at) }));
  const right = spans.filter((f) => f.end > at).map((f) => ({ ...f, start: Math.max(0, f.start - at), end: f.end - at }));
  return [left, right];
}
/** Adds or removes a style over [start, end). Removing when the whole range already has it. */
export function toggleFormat(spans: TextFormatSpan[], start: number, end: number, type: string, value?: string): TextFormatSpan[] {
  if (start >= end) return spans;
  const same = (f: TextFormatSpan) => f.type === type && (value === undefined || f.value === value);
  const covered = spans.some((f) => same(f) && f.start <= start && f.end >= end);
  // Cut the range out of every span of this type (colours replace each other)
  const cut = spans.flatMap((f) => {
    if (f.type !== type || f.end <= start || f.start >= end) return [f];
    return [f.start < start ? { ...f, end: start } : null, f.end > end ? { ...f, start: end } : null].filter(Boolean) as TextFormatSpan[];
  });
  return covered ? cut : [...cut, { start, end, type, value: value ?? "" }];
}

// ---- Spaces

export const tagsOf = (s: Space): string[] => {
  try {
    return JSON.parse(s.tagsJson || "[]");
  } catch {
    return [];
  }
};
/**
 * Titles, and the text inside spaces (never a private space's text); Persian letters match both ways.
 * `textHits` are the spaces whose inside text holds the words (worked out by the Rust side: spacesIndex).
 */
export function filterSpaces(spaces: Space[], textHits: Set<string>, query: string, tag: string | null, sort: "LATEST" | "OLDEST" | "TITLE" = "LATEST"): Space[] {
  const q = normalize(query.trim());
  const sortFn: Record<string, (a: Space, b: Space) => number> = {
    LATEST: (a, b) => b.updatedAt - a.updatedAt,
    OLDEST: (a, b) => a.updatedAt - b.updatedAt,
    TITLE: (a, b) => (a.title || "Untitled Space").localeCompare(b.title || "Untitled Space", undefined, { sensitivity: "base" }),
  };
  return spaces
    .filter((s) => !tag || tagsOf(s).includes(tag))
    .filter((s) => !q || q.split(/\s+/).every((w) => normalize(s.title).includes(w)) || (!s.isPrivate && textHits.has(s.id)))
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || sortFn[sort](a, b));
}
/** Space ids linked from inside another live space (they're listed under it); `linksOf`: space -> linked ids. */
export function linkedChildren(spaces: Space[], linksOf: Map<string, string[]>): Map<string, string[]> {
  const live = new Set(spaces.filter((s) => !s.isDeleted).map((s) => s.id));
  const out = new Map<string, string[]>();
  for (const s of spaces) {
    if (s.isDeleted) continue;
    const kids = (linksOf.get(s.id) ?? []).filter((id) => live.has(id) && id !== s.id);
    if (kids.length) out.set(s.id, [...new Set(kids)]);
  }
  return out;
}
/** The spaces a block tree links to (the open space, before its save reaches the index). */
export const linksIn = (blocks: Block[]) => flatten(blocks).filter((x) => x.block.type === "SPACE" && x.block.url).map((x) => x.block.url);
export const expired = (s: Space, now = Date.now()) => s.isDeleted && s.deletedAt > 0 && now - s.deletedAt > TRASH_DAYS * 86_400_000;

export const loadSpaces = () => list<Space>("notion_spaces");
export async function loadBlocks(id: string): Promise<Block[]> {
  return ((await openBlocks((await spacesApi.blocks(id)) as any[])) as Partial<Block>[]).map(normalizeBlock);
}
export async function saveBlocks(id: string, blocks: Block[]) {
  // A private space is sealed when encryption is on and Loom is unlocked (see security/vault)
  let out: unknown[] = blocks;
  if (vault.ready) {
    const plain = await openBlocks(blocks as any);
    const [row] = vault.enabled ? await list<Space>("notion_spaces", { eq: { id } }) : [];
    out = row?.isPrivate ? await sealBlocks(plain) : plain;
  }
  await spacesApi.setBlocks(id, out);
  versions.bump("space_blocks");
}
export const saveSpace = (s: Space) => save<Space>("notion_spaces", { ...s });
export const touch = (s: Space) => saveSpace({ ...s, updatedAt: Date.now() });

export async function createSpace(p: Partial<Space> = {}, blocks: Block[] = [newBlock()]): Promise<Space> {
  const s: Space = {
    id: uuid(), title: "", icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]",
    isPrivate: false, isDeleted: false, deletedAt: 0, ...p,
  };
  await saveSpace(s);
  await saveBlocks(s.id, blocks.length ? blocks : [newBlock()]);
  return s;
}
export async function duplicateSpace(s: Space, blocks: Block[]): Promise<Space> {
  return createSpace({ title: (s.title.trim() || "Untitled") + " (copy)", icon: s.icon, bannerUrl: s.bannerUrl, tagsJson: s.tagsJson, isPrivate: s.isPrivate }, blocks.map(reId));
}
export const trashSpace = (s: Space) => saveSpace({ ...s, isDeleted: true, deletedAt: Date.now() });
export const restoreSpace = (s: Space) => saveSpace({ ...s, isDeleted: false, deletedAt: 0 });
export async function deleteForever(s: Space) {
  await spacesApi.setBlocks(s.id, []);
  await remove("notion_spaces", { id: s.id });
}
/** Removes trash older than 30 days (on opening Spaces, like the phone). */
export async function cleanTrash(spaces: Space[]) {
  for (const s of spaces.filter((x) => expired(x))) await deleteForever(s);
}

// ---- Table cells: stored as JSON ({"text":…,"colorHex":…}), or plain text in older spaces

export interface TableCell {
  text: string;
  colorHex?: string | null;
  isDeleted?: boolean;
  formats?: TextFormatSpan[];
}
export function parseCell(raw: string): TableCell {
  if (!raw || !raw.trim()) return { text: "" };
  try {
    const c = JSON.parse(raw);
    return typeof c === "object" && c ? { text: c.text ?? "", colorHex: c.colorHex ?? null, isDeleted: !!c.isDeleted, formats: c.formats ?? [] } : { text: raw };
  } catch {
    return { text: raw };
  }
}
export const encodeCell = (c: TableCell) =>
  JSON.stringify({ text: c.text, ...(c.colorHex ? { colorHex: c.colorHex } : {}), ...(c.isDeleted ? { isDeleted: true } : {}), ...(c.formats?.length ? { formats: c.formats } : {}) });

// ---- Progress: {"current":3,"max":43,"unit":"Reals"} (older ones only have progress 0–1)

export interface ProgressMeta {
  current: number;
  max: number;
  unit: string;
}
export function progressMeta(b: Block): ProgressMeta {
  try {
    if (b.secondaryContent.trim()) {
      const m = JSON.parse(b.secondaryContent);
      return { current: Number(m.current ?? 0), max: Number(m.max ?? 100) || 100, unit: m.unit ?? "%" };
    }
  } catch {
    /* fall back */
  }
  return { current: b.progress * 100, max: 100, unit: "%" };
}
export const withProgress = (b: Block, m: ProgressMeta): Block => ({
  ...b,
  progress: m.max > 0 ? Math.min(1, Math.max(0, m.current / m.max)) : 0,
  secondaryContent: JSON.stringify({ current: m.current, max: m.max, unit: m.unit }),
});

// ---- Gallery settings

export interface GallerySettings {
  showDate: boolean;
  showTitle: boolean;
  showComment: boolean;
  showNumbers: boolean;
}
export function gallerySettings(b: Block): GallerySettings {
  const d = { showDate: true, showTitle: true, showComment: true, showNumbers: b.isChecked };
  try {
    return b.secondaryContent.trim() ? { ...d, showNumbers: false, ...JSON.parse(b.secondaryContent) } : d;
  } catch {
    return d;
  }
}
