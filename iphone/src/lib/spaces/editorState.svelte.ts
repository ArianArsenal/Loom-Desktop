// The open space's editor: its block tree, Undo/Redo (earlier trees; typing in one block groups into one
// step), and where the caret should go next. Every block component reaches it through context.
// The tree is never changed in place: every edit makes a new tree that shares the untouched blocks, so
// Undo keeps the old trees themselves (no copies) and an id -> block index is built once per change.
import { getContext, setContext } from "svelte";
import {
  CONTAINERS, flatten, indent, insertAfter, insertChild, move, moveBefore, newBlock, outdent, removeBlock, reId, TEXT_TYPES, update,
  type Block,
  type Space,
} from "../data/spaces";

const KEY = Symbol("space-editor");
/** An Undo step: the tree as it was (trees are never changed in place) and the page's own fields */
type Step = { blocks: Block[]; page: unknown };
/** A block, where it sits, and whether it (or a block it's inside) is locked */
type Place = { block: Block; path: number[]; parent: Block | null; locked: boolean };
const LIMIT = 200;

export class Editor {
  blocks = $state.raw<Block[]>([]);
  readOnly = $state(false);
  /** Nothing works at all, not even ticking a to-do (a space in the trash). readOnly alone still lets locked blocks be used. */
  frozen = $state(false);
  /** The block (and caret offset) that should take focus once it's drawn */
  focusAt = $state<{ id: string; at: number | "end" } | null>(null);
  /** The block whose "/" menu is open */
  slashFor = $state<string | null>(null);
  /** Where a dragged block would land */
  dropAt = $state<{ id: string; after: boolean } | null>(null);
  /** A card waiting for "delete it and everything inside?" */
  cardToDelete = $state<string | null>(null);
  /** Whole blocks picked by dragging across lines, Ctrl+A twice, or Shift+click on a handle */
  selected = $state<string[]>([]);
  /** The timeline event whose canvas fills the page (null = the space itself) */
  canvas = $state<string | null>(null);
  /** Draw every block of a very long page (finding, printing) */
  showAll = $state(false);
  canUndo = $state(false);
  canRedo = $state(false);
  /** The other spaces (for links), and how to open or create one: set by the page */
  spaces = $state<Space[]>([]);
  spaceId = $state("");
  openSpace: (id: string) => void = () => {};
  /** Shows a timeline event's canvas as the page (the Spaces page sets how: it keeps it in the address) */
  openCanvas: (id: string | null) => void = (id) => {
    this.canvas = id;
  };
  createLinkedSpace: () => Promise<Space | null> = async () => null;
  /** Page fields (title, icon, cover, tags) kept with the blocks in Undo: read and written by the page */
  pageState: { get: () => unknown; set: (v: unknown) => void } | null = null;
  #past: Step[] = [];
  #future: Step[] = [];
  #group = "";
  #groupAt = 0;

  /** Changes kept out of Undo (a running timer): the latest value per block, put back after Undo/Redo */
  #quiet = new Map<string, Partial<Block>>();

  constructor(
    blocks: Block[],
    /** `quiet`: a change that isn't an edit (a timer ticking over), so the page's "last edited" stays */
    private onchange: (blocks: Block[], quiet?: boolean) => void,
  ) {
    this.blocks = blocks;
  }

  /** Replaces the tree; `group` merges quick edits of the same thing (typing) into one Undo step. */
  set(next: Block[], group = "") {
    const now = Date.now();
    if (!(group && group === this.#group && now - this.#groupAt < 1000)) {
      this.#past.push(this.#snap());
      if (this.#past.length > LIMIT) this.#past.shift();
    }
    this.#group = group;
    this.#groupAt = now;
    this.#future = [];
    this.blocks = next;
    this.#sync();
  }
  #snap = (): Step => ({ blocks: this.blocks, page: this.pageState?.get() ?? null });
  #restore({ blocks, page }: Step) {
    const pageChanged = JSON.stringify(page) !== JSON.stringify(this.pageState?.get() ?? null);
    const blocksChanged = blocks !== this.blocks;
    if (page !== null && pageChanged) this.pageState?.set(page);
    // A timer keeps running through Undo: its latest state goes back into the older tree
    let tree = blocks;
    for (const [id, patch] of this.#quiet) tree = update(tree, id, patch);
    this.blocks = tree;
    return blocksChanged;
  }
  /** Changes a block without an Undo step or a new "last edited" (a timer starting, pausing, ending). */
  quiet(id: string, patch: Partial<Block>) {
    this.#quiet.set(id, { ...this.#quiet.get(id), ...patch });
    this.blocks = update(this.blocks, id, patch);
    this.onchange(this.blocks, true);
  }
  /** Records a change of the page's own fields (title, icon…) as an Undo step; `before` is the old value. */
  pageChanged(before: unknown, group = "") {
    const now = Date.now();
    if (!(group && group === this.#group && now - this.#groupAt < 1000)) {
      this.#past.push({ blocks: this.blocks, page: before });
      if (this.#past.length > LIMIT) this.#past.shift();
    }
    this.#group = group;
    this.#groupAt = now;
    this.#future = [];
    this.canUndo = true;
    this.canRedo = false;
  }
  undo() {
    const prev = this.#past.pop();
    if (prev === undefined) return;
    this.#future.push(this.#snap());
    const changed = this.#restore(prev);
    this.#group = "";
    this.#sync(changed);
  }
  redo() {
    const next = this.#future.pop();
    if (next === undefined) return;
    this.#past.push(this.#snap());
    const changed = this.#restore(next);
    this.#group = "";
    this.#sync(changed);
  }
  #sync(save = true) {
    this.canUndo = this.#past.length > 0;
    this.canRedo = this.#future.length > 0;
    if (save) this.onchange(this.blocks);
  }

  // ---- Where each block is: built once per tree (reading it from a $derived follows the tree)
  #ix: { tree: Block[]; map: Map<string, Place> } | null = null;
  #index(): Map<string, Place> {
    const tree = this.blocks;
    if (this.#ix?.tree === tree) return this.#ix.map;
    const map = new Map<string, Place>();
    const walk = (list: Block[], path: number[], parent: Block | null, lockedAbove: boolean) => {
      list.forEach((b, i) => {
        const at = [...path, i];
        const locked = lockedAbove || b.isLocked;
        map.set(b.id, { block: b, path: at, parent, locked });
        if (b.children.length) walk(b.children, at, b, locked);
      });
    };
    walk(tree, [], null, false);
    this.#ix = { tree, map };
    return map;
  }

  // ---- Edits (each is one Undo step unless grouped)
  get = (id: string) => this.#index().get(id)?.block ?? null;
  /** Inside a locked block (or the editor is read-only): the block can't be moved, removed or unlocked. */
  isFixed(id: string): boolean {
    if (this.readOnly) return true;
    const ix = this.#index();
    const p = ix.get(id)?.parent;
    return !!p && !!ix.get(p.id)?.locked;
  }
  /** Read-only: the whole editor, the block itself, or a locked block it sits inside (a card's lines). */
  isReadOnly(id: string): boolean {
    if (this.readOnly) return true;
    return !!this.#index().get(id)?.locked;
  }
  /** Locked blocks can still be used (tick a to-do, run a timer, move a kanban card, fill a table cell), just not
   *  edited. Only a space in the trash stops that. */
  canUse(_id: string): boolean {
    return !this.frozen;
  }
  update = (id: string, patch: Partial<Block> | ((b: Block) => Block), group = "") => this.set(update(this.blocks, id, patch), group);
  insertAfter(afterId: string | null, nb: Block, focus = true) {
    this.set(insertAfter(this.blocks, afterId, nb));
    if (focus) this.focus(nb.id, 0);
  }
  insertChild(parentId: string, nb: Block, focus = true) {
    this.set(insertChild(this.blocks, parentId, nb));
    if (focus) this.focus(nb.id, 0);
  }
  remove = (id: string) => this.set(removeBlock(this.blocks, id));
  /** Removes a block and returns how to put it back where it was (for a message bar's Undo). */
  removeWithUndo(id: string): () => void {
    const b = this.get(id);
    if (!b) return () => {};
    const kept = $state.snapshot(b) as Block;
    const before = this.previousSibling(id)?.id ?? null;
    const parent = this.parentOf(id)?.id ?? null;
    this.remove(id);
    return () => {
      if (this.get(kept.id)) return;
      if (before && this.get(before)) this.set(insertAfter(this.blocks, before, kept));
      else if (parent && this.get(parent)) this.set(insertChild(this.blocks, parent, kept));
      else this.set([kept, ...this.blocks]);
    };
  }
  /** Drops a dragged block before or after another. */
  moveTo(id: string, targetId: string, after: boolean) {
    if (id === targetId) return;
    const b = this.get(id);
    if (!b || flatten(b.children).some((x) => x.block.id === targetId)) return;
    const rest = removeBlock(this.blocks, id);
    this.set(after ? insertAfter(rest, targetId, b) : moveBefore([...rest, b], id, targetId));
  }
  move = (id: string, by: number) => this.set(move(this.blocks, id, by));
  moveBefore = (id: string, beforeId: string | null) => this.set(moveBefore(this.blocks, id, beforeId));
  indent = (id: string) => this.set(indent(this.blocks, id));
  outdent = (id: string) => this.set(outdent(this.blocks, id));
  duplicate(id: string) {
    const b = this.get(id);
    if (b) this.insertAfter(id, reId($state.snapshot(b) as Block), false);
  }
  focus(id: string, at: number | "end" = "end") {
    this.focusAt = { id, at };
  }
  /** Text lines in reading order, skipping folded toggles' children (for moving up and down). */
  visibleText(): Block[] {
    const out: Block[] = [];
    const walk = (bs: Block[]) => {
      for (const b of bs) {
        if (TEXT_TYPES.includes(b.type) || b.type === "CARD") out.push(b);
        if (CONTAINERS.includes(b.type) && (b.type === "CARD" || b.isExpanded)) walk(b.children);
      }
    };
    walk(this.blocks);
    return out;
  }
  neighbour(id: string, by: 1 | -1): Block | null {
    const v = this.visibleText();
    const i = v.findIndex((b) => b.id === id);
    return i < 0 ? null : (v[i + by] ?? null);
  }
  /** The block before this one in its own list (Backspace joins onto it). */
  previousSibling(id: string): Block | null {
    const at = this.#index().get(id);
    if (!at) return null;
    const siblings = at.parent ? at.parent.children : this.blocks;
    return siblings[at.path[at.path.length - 1] - 1] ?? null;
  }
  parentOf(id: string): Block | null {
    return this.#index().get(id)?.parent ?? null;
  }
  count = () => this.#index().size;

  // ---- Whole-block selection
  /** The list the editor shows: the space, or the open timeline event's canvas */
  get shown(): Block[] {
    return (this.canvas && this.get(this.canvas)?.children) || this.blocks;
  }
  /** Blocks in reading order, inside what's shown */
  #order = () => flatten(this.shown).map((x) => x.block.id);
  /** Keeps only blocks whose parent isn't picked too (a card brings its lines along) */
  #topMost(ids: string[]) {
    const set = new Set(ids);
    return ids.filter((id) => {
      for (let p = this.parentOf(id); p; p = this.parentOf(p.id)) if (set.has(p.id)) return false;
      return true;
    });
  }
  selectRange(fromId: string, toId: string) {
    const order = this.#order();
    const [a, b] = [order.indexOf(fromId), order.indexOf(toId)].sort((x, y) => x - y);
    if (a < 0) return;
    this.selected = this.#topMost(order.slice(a, b + 1));
  }
  /** Shift+click: from the first picked block (or this one) to this one */
  extendSelection(id: string) {
    this.selectRange(this.selected[0] ?? id, id);
  }
  selectAll() {
    this.selected = this.shown.map((b) => b.id);
  }
  clearSelection() {
    if (this.selected.length) this.selected = [];
  }
  /** The picked blocks, copied, in reading order */
  selectedBlocks(): Block[] {
    const set = new Set(this.selected);
    return flatten(this.blocks)
      .filter((x) => set.has(x.block.id))
      .map((x) => $state.snapshot(x.block) as Block);
  }
  /** Removes the picked blocks in one Undo step; returns how to bring them back. */
  deleteSelected(): () => void {
    const before = this.blocks;
    const ids = this.selected.filter((id) => !this.isFixed(id));
    let tree = this.blocks;
    for (const id of ids) tree = removeBlock(tree, id);
    this.selected = [];
    if (!ids.length) return () => {};
    // Never leave the page without a line to type in
    if (!this.canvas && !tree.length) tree = [newBlock("TEXT")];
    this.set(tree);
    return () => this.set(before);
  }
  duplicateSelected() {
    const copies = this.selectedBlocks().map(reId);
    const lastId = this.selected.at(-1);
    if (!lastId || !copies.length) return;
    this.pasteBlocks(copies, lastId);
    this.selected = copies.map((b) => b.id);
  }
  /** Puts blocks after `afterId` (an empty text line there is replaced), or at the end of what's shown. */
  pasteBlocks(blocks: Block[], afterId: string | null) {
    if (!blocks.length) return;
    let tree = this.blocks;
    const at = afterId ? this.get(afterId) : null;
    let anchor = afterId;
    if (!at) {
      anchor = this.shown.at(-1)?.id ?? null;
      if (!anchor && this.canvas) {
        tree = update(tree, this.canvas, (c) => ({ ...c, children: blocks }));
        this.set(tree);
        return;
      }
    }
    for (const b of blocks) {
      tree = insertAfter(tree, anchor, b);
      anchor = b.id;
    }
    if (at && at.type === "TEXT" && !at.content && !at.children.length) tree = removeBlock(tree, at.id);
    this.set(tree);
    const lastText = [...blocks].reverse().find((b) => TEXT_TYPES.includes(b.type));
    if (lastText) this.focus(lastText.id, "end");
  }
  newLine = (type = "TEXT") => newBlock(type);
}

export const provideEditor = (e: Editor) => setContext(KEY, e);
export const useEditor = () => getContext<Editor>(KEY);
