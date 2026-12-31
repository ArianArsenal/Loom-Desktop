import { describe, expect, it } from "vitest";
import { newBlock, parseCell } from "../data/spaces";
import { fromMarkdown, inlineMarkdown, parseInline, toMarkdown } from "../spaces/markdown";

const brief = (bs: ReturnType<typeof fromMarkdown>) => bs.map((b) => `${b.type}:${b.content}`);

describe("Markdown", () => {
  it("imports numbered and nested lists, tables, styles, toggles and equations", () => {
    const md = ["# Title", "1. one", "2. two", "  - nested bullet", "| A | B |", "|---|---|", "| 1 | 2 |", "Some **bold** and *italic* and ~~gone~~ text",
      "A [link](https://x.y) inside", "$$x^2$$", "<details><summary>More</summary>", "", "- inside", "</details>", "2 * 3 * 4 and snake_case_name"].join("\n");
    const bs = fromMarkdown(md);
    expect(brief(bs).slice(0, 3)).toEqual(["NUMBER:one", "NUMBER:two", "BULLET:nested bullet"]);
    expect(bs[3].type).toBe("TABLE");
    expect(bs[3].tableData.map((r) => r.map((c) => parseCell(c).text))).toEqual([["A", "B"], ["1", "2"]]);
    expect(bs[4].content).toBe("Some bold and italic and gone text");
    expect(bs[4].textFormats.map((f) => [f.type, bs[4].content.slice(f.start, f.end)])).toEqual([["BOLD", "bold"], ["ITALIC", "italic"], ["STRIKE", "gone"]]);
    expect(bs[5].content).toBe("A link (https://x.y) inside");
    expect(brief([bs[6]])).toEqual(["MATH:x^2"]);
    expect(bs[7].type).toBe("TOGGLE");
    expect(brief(bs[7].children)).toEqual(["BULLET:inside"]);
    expect(bs[8].content).toBe("2 * 3 * 4 and snake_case_name");
  });
  it("exports styles, numbers, cards and data blocks, and reads them back", () => {
    const card = newBlock("CARD", { content: "Plan", children: [newBlock("TODO", { content: "Buy milk" })] });
    const blocks = [
      newBlock("TEXT", { content: "Hello world", textFormats: [{ start: 0, end: 5, type: "BOLD", value: "" }] }),
      newBlock("NUMBER", { content: "a" }), newBlock("NUMBER", { content: "b" }),
      card, newBlock("DATABASE"), newBlock("TOGGLE", { content: "T", children: [newBlock("TEXT", { content: "in" })] }),
    ];
    const md = toMarkdown("Space", blocks);
    expect(md).toContain("**Hello** world");
    expect(md).toContain("1. a\n2. b");
    expect(md).toContain("```loom-CARD");
    expect(md).toContain("```loom-DATABASE");
    const back = fromMarkdown(md);
    expect(back.map((b) => b.type)).toEqual(["TEXT", "NUMBER", "NUMBER", "CARD", "DATABASE", "TOGGLE"]);
    expect(back[0].textFormats[0]).toMatchObject({ start: 0, end: 5, type: "BOLD" });
    expect(back[3].children[0].content).toBe("Buy milk");
    expect(back[5].children[0].content).toBe("in");
  });
  it("marks overlapping styles", () => {
    expect(inlineMarkdown("abc", [{ start: 0, end: 3, type: "BOLD" }, { start: 1, end: 2, type: "ITALIC" }])).toBe("**a*b*c**");
    expect(parseInline("**a*b*c**").textFormats.length).toBe(2);
  });
});
