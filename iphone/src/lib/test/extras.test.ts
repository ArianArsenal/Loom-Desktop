import { describe, expect, it } from "vitest";
import { evaluate } from "../spaces/dataBlocks";

describe("formula functions", () => {
  it("works out functions, tests, text and dates", () => {
    expect(evaluate("round({a} / 3, 2)", { a: "10" })).toBe(3.33);
    expect(evaluate("max(1, {a}, 3) + min(4; 5)", { a: "7" })).toBe(11);
    expect(evaluate("sum(1,2,3) / avg(2, 4)", {})).toBe(2);
    expect(evaluate("if({Score} >= 50, 1, 0)", { Score: "62" })).toBe(1);
    expect(evaluate("if({Score} >= 50, 1, 0)", { Score: "12" })).toBe(0);
    expect(evaluate("len({Name})", { Name: "Loom" })).toBe(4);
    expect(evaluate("days({From}, {To})", { From: "2027-01-01", To: "2027-03-01" })).toBe(59);
    expect(evaluate("{a} * 1,5", { a: "2" })).toBe(3);
    expect(evaluate("nope(1)", {})).toBeNull();
    expect(evaluate("days({From}, {To})", { From: "soon", To: "2027-03-01" })).toBeNull();
  });
});
