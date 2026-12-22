import { describe, expect, it } from "vitest";
import { jalaliOf, newBlock, parseCell } from "../data/spaces";
import { tokenize } from "../spaces/syntax";
import { blocksText, readBlocks, writeBlocks } from "../spaces/clipboard";
import { checkPassword, hashPassword, waitAfter } from "../security/password";

describe("code colours", () => {
  it("colours keywords, strings, numbers and comments like the phone", () => {
    const kinds = (code: string, lang = "") => tokenize(code, lang).filter((t) => t.kind).map((t) => [t.text, t.kind]);
    expect(kinds('fun main() { val x = 42; return "if" } // done', "Kotlin")).toEqual([
      ["fun", "keyword"], ["val", "keyword"], ["42", "number"], ["return", "keyword"], ['"if"', "string"], ["// done", "comment"],
    ]);
    expect(kinds("def f(): # note\n  return None", "Python")).toEqual([["def", "keyword"], ["# note", "comment"], ["return", "keyword"], ["None", "keyword"]]);
    // "#" is a colour in CSS, not a comment
    expect(kinds("a { color: #fff }", "CSS")).toEqual([["color", "keyword"]]);
    expect(tokenize("x", "").map((t) => t.text).join("")).toBe("x");
    const code = "const s = 'a' + 1 /* c */";
    expect(tokenize(code, "JavaScript").map((t) => t.text).join("")).toBe(code);
  });
});

describe("date blocks", () => {
  it("keep their own calendar, older ones follow Settings", () => {
    expect(jalaliOf({ dateSystem: "JALALI" })).toBe(true);
    expect(jalaliOf({ dateSystem: "GREGORIAN" })).toBe(false);
    expect(jalaliOf({})).toBe(false); // Settings default: Gregorian
    expect(newBlock("CALENDAR").dateSystem).toBe("GREGORIAN");
    expect(newBlock("TEXT").dateSystem).toBeUndefined();
  });
});

class FakeData {
  m = new Map<string, string>();
  setData(t: string, v: string) {
    this.m.set(t, v);
  }
  getData(t: string) {
    return this.m.get(t) ?? "";
  }
}
describe("copying blocks", () => {
  it("round-trips with new ids and every field kept", () => {
    const table = newBlock("TABLE", { tableData: [['{"text":"a"}', '{"text":"b"}'], ['{"text":"c"}', "d"]], somePhoneField: 7 });
    const card = newBlock("CARD", { content: "Card", children: [newBlock("TEXT", { content: "inside" })] });
    const d = new FakeData();
    writeBlocks(d as unknown as DataTransfer, [table, card]);
    expect(d.getData("text/plain")).toBe("a\tb\nc\td\nCard\ninside");
    const back = readBlocks(d as unknown as DataTransfer)!;
    expect(back).toHaveLength(2);
    expect(back[0].id).not.toBe(table.id);
    expect(back[0].somePhoneField).toBe(7);
    expect(parseCell(back[0].tableData[0][1]).text).toBe("b");
    expect(back[1].children[0].id).not.toBe(card.children[0].id);
    expect(back[1].children[0].content).toBe("inside");
    // The system clipboard dropped the custom type: the same text still brings the blocks back
    const plain = new FakeData();
    plain.setData("text/plain", d.getData("text/plain"));
    expect(readBlocks(plain as unknown as DataTransfer)).toHaveLength(2);
    plain.setData("text/plain", "something else");
    expect(readBlocks(plain as unknown as DataTransfer)).toBeNull();
    expect(blocksText([newBlock("BULLET", { content: "x" })])).toBe("- x");
  });
});

describe("password", () => {
  it("keeps only a salted hash and checks it", async () => {
    const h = await hashPassword("s3cret", 1000);
    expect(h).not.toContain("s3cret");
    expect(h).not.toBe(await hashPassword("s3cret", 1000));
    expect(await checkPassword("s3cret", h)).toBe(true);
    expect(await checkPassword("s3cret!", h)).toBe(false);
    expect(await checkPassword("x", "")).toBe(false);
  });
  it("waits longer after too many wrong tries", () => {
    expect([1, 4, 5, 6, 7, 10, 30].map(waitAfter)).toEqual([0, 0, 30, 60, 120, 960, 960]);
  });
});
