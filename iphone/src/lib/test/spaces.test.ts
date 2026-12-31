// Spaces logic: the block tree, formatting spans, search, trash, table cells, progress and gallery settings.
import { describe, expect, it } from "vitest";
import {
  adjustFormats, encodeCell, expired, filterSpaces, find, flatten, gallerySettings, indent, insertAfter, linkedChildren, linksIn, move, moveBefore,
  newBlock, normalizeBlock, outdent, parseCell, progressMeta, removeBlock, splitFormats, toggleFormat, update, withProgress, type Block, type Space,
} from "../data/spaces";

const b = (id: string, p: Partial<Block> = {}) => newBlock(p.type ?? "TEXT", { id, content: id, ...p });
const ids = (bs: Block[]): string[] => flatten(bs).map((x) => x.block.id);
const space = (p: Partial<Space>): Space => ({ id: "s", title: "", icon: "📄", bannerUrl: "", updatedAt: 0, isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, ...p });

describe("Block tree", () => {
  const tree = () => [b("a"), b("t", { type: "TOGGLE", children: [b("c1"), b("c2")] }), b("z")];
  it("finds, updates, inserts and removes at any depth", () => {
    expect(find(tree(), "c2")!.path).toEqual([1, 1]);
    expect(find(update(tree(), "c1", { content: "x" }), "c1")!.block.content).toBe("x");
    expect(ids(insertAfter(tree(), "c1", b("n")))).toEqual(["a", "t", "c1", "n", "c2", "z"]);
    expect(ids(removeBlock(tree(), "c1"))).toEqual(["a", "t", "c2", "z"]);
  });
  it("moves, drags before, indents into the toggle above and outdents", () => {
    expect(ids(move(tree(), "z", -1))).toEqual(["a", "z", "t", "c1", "c2"]);
    expect(ids(move(tree(), "a", -1))).toEqual(["a", "t", "c1", "c2", "z"]);
    expect(ids(moveBefore(tree(), "z", "c1"))).toEqual(["a", "t", "z", "c1", "c2"]);
    expect(ids(moveBefore(tree(), "t", "c1"))).toEqual(["a", "t", "c1", "c2", "z"]); // never into itself
    const indented = indent(tree(), "z");
    expect(find(indented, "z")!.path).toEqual([1, 2]);
    expect(ids(outdent(tree(), "c1"))).toEqual(["a", "t", "c2", "c1", "z"]);
  });

  it("indents any line one step deeper than the line above, and back out", () => {
    const lines = () => ["a", "b", "c"].map((id) => newBlock("TEXT", { id }));
    const lvl = (bs: Block[], id: string) => find(bs, id)!.block.indent ?? 0;
    expect(indent(lines(), "a")).toEqual(lines()); // the first line has nothing to go under
    let bs = indent(lines(), "b");
    expect(lvl(bs, "b")).toBe(1);
    expect(lvl(indent(bs, "b"), "b")).toBe(1); // never two steps deeper than the line above
    bs = indent(indent(bs, "c"), "c");
    expect(lvl(bs, "c")).toBe(2);
    bs = outdent(bs, "c");
    expect(lvl(bs, "c")).toBe(1);
    bs = outdent(bs, "b");
    expect("indent" in find(bs, "b")!.block).toBe(false);
    expect(ids(bs)).toEqual(["a", "b", "c"]);
  });
  it("reads phone blocks: zero-width space dropped with formats shifted, other fields kept", () => {
    const n = normalizeBlock({ type: "TEXT", content: "\u200BHello", textFormats: [{ start: 1, end: 6, type: "BOLD" }], kanbanColumns: [{ id: "k" }], custom: 1 } as never);
    expect(n.content).toBe("Hello");
    expect(n.textFormats).toEqual([{ start: 0, end: 5, type: "BOLD" }]);
    expect(n.kanbanColumns).toEqual([{ id: "k" }]);
    expect((n as Record<string, unknown>).custom).toBe(1);
    expect(n.children).toEqual([]);
  });
});

describe("Formatting spans", () => {
  it("shift with typing, split at Enter, and toggle on and off", () => {
    // As on the phone: typing at the start of a styled run extends it; typing before it shifts it
    expect(adjustFormats("abc", "aXbc", [{ start: 1, end: 3, type: "BOLD" }], 2)).toEqual([{ start: 1, end: 4, type: "BOLD" }]);
    expect(adjustFormats("abc", "Xabc", [{ start: 1, end: 3, type: "BOLD" }], 1)).toEqual([{ start: 2, end: 4, type: "BOLD" }]);
    expect(splitFormats([{ start: 0, end: 5, type: "BOLD" }], 2)).toEqual([[{ start: 0, end: 2, type: "BOLD" }], [{ start: 0, end: 3, type: "BOLD" }]]);
    const on = toggleFormat([], 0, 4, "BOLD");
    expect(on).toEqual([{ start: 0, end: 4, type: "BOLD", value: "" }]);
    expect(toggleFormat(on, 1, 3, "BOLD")).toEqual([{ start: 0, end: 1, type: "BOLD", value: "" }, { start: 3, end: 4, type: "BOLD", value: "" }]);
    const red = toggleFormat([], 0, 4, "COLOR", "#F44336");
    expect(toggleFormat(red, 0, 4, "COLOR", "#2196F3")).toEqual([{ start: 0, end: 4, type: "COLOR", value: "#2196F3" }]);
  });
});

describe("Spaces", () => {
  const spaces = [
    space({ id: "1", title: "Cook Book", updatedAt: 1 }),
    space({ id: "2", title: "Bugs", isPrivate: true, updatedAt: 3 }),
    space({ id: "3", title: "Tasks", isPinned: true, updatedAt: 2, tagsJson: '["Uni"]' }),
  ];
  const blocks = new Map([["1", [b("Omelette کیک")]], ["2", [b("secret fix")]], ["3", [newBlock("SPACE", { url: "1" })]]]);
  // The text inside spaces is searched on the Rust side (space_index.rs); here: which spaces it found
  it("searches titles and text (never private text), pinned first", () => {
    const none = new Set<string>();
    expect(filterSpaces(spaces, none, "", null).map((s) => s.id)).toEqual(["3", "2", "1"]);
    expect(filterSpaces(spaces, new Set(["1"]), "كيك", null).map((s) => s.id)).toEqual(["1"]);
    expect(filterSpaces(spaces, new Set(["2"]), "secret", null)).toEqual([]);
    expect(filterSpaces(spaces, none, "COOK", null).map((s) => s.id)).toEqual(["1"]);
    expect(filterSpaces(spaces, none, "", "Uni").map((s) => s.id)).toEqual(["3"]);
    expect(filterSpaces(spaces, none, "", null, "TITLE").map((s) => s.title)).toEqual(["Tasks", "Bugs", "Cook Book"]);
    expect(linkedChildren(spaces, new Map([["3", linksIn(blocks.get("3")!)]])).get("3")).toEqual(["1"]);
  });
  it("trash older than 30 days goes", () => {
    const now = Date.now();
    expect(expired(space({ isDeleted: true, deletedAt: now - 31 * 86_400_000 }), now)).toBe(true);
    expect(expired(space({ isDeleted: true, deletedAt: now - 29 * 86_400_000 }), now)).toBe(false);
    expect(expired(space({ isDeleted: false, deletedAt: 1 }), now)).toBe(false);
  });
  it("reads table cells, progress and gallery settings like the phone", () => {
    expect(parseCell("{}")).toEqual({ text: "", colorHex: null, isDeleted: false, formats: [] });
    expect(parseCell("plain")).toEqual({ text: "plain" });
    expect(parseCell(encodeCell({ text: "a", colorHex: "#FF0000" })).colorHex).toBe("#FF0000");
    const p = newBlock("PROGRESS", { progress: 0.0697, secondaryContent: '{"current":3.0,"max":43.0,"unit":"Reals"}' });
    expect(progressMeta(p)).toEqual({ current: 3, max: 43, unit: "Reals" });
    expect(withProgress(p, { current: 43, max: 43, unit: "Reals" }).progress).toBe(1);
    expect(progressMeta(newBlock("PROGRESS", { progress: 0.5 }))).toEqual({ current: 50, max: 100, unit: "%" });
    expect(gallerySettings(newBlock("GALLERY", { secondaryContent: '{"showComment":false}' }))).toEqual({ showDate: true, showTitle: true, showComment: false, showNumbers: false });
  });
});
