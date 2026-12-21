// The open space's editor: its block tree, Undo/Redo (snapshots of the tree; typing in one block groups
// into one step), and where the caret should go next. Every block component reaches it through context.
import { getContext, setContext } from "svelte";
import {
  CONTAINERS, find, flatten, indent, insertAfter, insertChild, move, moveBefore, newBlock, outdent, removeBlock, reId, TEXT_TYPES, update,
  type Block,
  type Space,
} from "../data/spaces";

const KEY = Symbol("space-editor");
const LIMIT = 200;

export class Editor {
  blocks = $state<Block[]>([]);
  readOnly = $state(false);
  /** The block (and caret offset) that should take focus once it's drawn */
  focusAt = $state<{ id: string; at: number | "end" } | null>(null);
  /** The block whose "/" menu is open */
  slashFor = $state<string | null>(null);
  /** Where a dragged block would land */
  dropAt = $state<{ id: string; after: boolean } | null>(null);
  /** A card waiting for "delete it and everything inside?" */
  cardToDelete = $state<string | null>(null);
  canUndo = $state(false);
  canRedo = $state(false);
  /** The other spaces (for links), and how to open or create one: set by the page */
  spaces = $state<Space[]>([]);
  spaceId = $state("");
  openSpace: (id: string) => void = () => {};
  createLinkedSpace: () => Promise<Space | null> = async () => null;
  #past: string[] = [];
  #future: string[] = [];
  #group = "";
  #groupAt = 0;

  constructor(
    blocks: Block[],
    private onchange: (blocks: Block[]) => void,
  ) {
    this.blocks = blocks;
  }

  /** Replaces the tree; `group` merges quick edits of the same thing (typing) into one Undo step. */
  set(next: Block[], group = "") {
    const now = Date.now();
    if (!(group && group === this.#group && now - this.#groupAt < 1000)) {
      this.#past.push(JSON.stringify($state.snapshot(this.blocks)));
      if (this.#past.length > LIMIT) this.#past.shift();
    }
    this.#group = group;
    this.#groupAt = now;
    this.#future = [];
    this.blocks = next;
    this.#sync();
  }
  undo() {
    const prev = this.#past.pop();
    if (prev === undefined) return;
    this.#future.push(JSON.stringify($state.snapshot(this.blocks)));
    this.blocks = JSON.parse(prev);
    this.#group = "";
    this.#sync();
  }
  redo() {
    const next = this.#future.pop();
    if (next === undefined) return;
    this.#past.push(JSON.stringify($state.snapshot(this.blocks)));
    this.blocks = JSON.parse(next);
    this.#group = "";
    this.#sync();
  }
  #sync() {
    this.canUndo = this.#past.length > 0;
    this.canRedo = this.#future.length > 0;
    this.onchange(this.blocks);
  }

  // ---- Edits (each is one Undo step unless grouped)
  get = (id: string) => find(this.blocks, id)?.block ?? null;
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
    if (!b || find(b.children, targetId)) return;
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
    const at = find(this.blocks, id);
    if (!at) return null;
    let siblings = this.blocks;
    for (const i of at.path.slice(0, -1)) siblings = siblings[i].children;
    return siblings[at.path[at.path.length - 1] - 1] ?? null;
  }
  parentOf(id: string): Block | null {
    const at = find(this.blocks, id);
    if (!at || at.path.length < 2) return null;
    let p = this.blocks[at.path[0]];
    for (const i of at.path.slice(1, -1)) p = p.children[i];
    return p;
  }
  count = () => flatten(this.blocks).length;
  newLine = (type = "TEXT") => newBlock(type);
}

export const provideEditor = (e: Editor) => setContext(KEY, e);
export const useEditor = () => getContext<Editor>(KEY);
