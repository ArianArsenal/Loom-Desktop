import { describe, expect, it } from "vitest";
import { newBlock } from "../data/spaces";
import { calculate, chartText, dayLabels, evaluate, fmt, formulaValue, getSchema, kanbanColumns, lanes, moveCard, newProperty, parseChart, parts, rowOrder, timeLeft, timelineSettings, type Schema } from "../spaces/dataBlocks";

describe("chart", () => {
  it("reads Label: value lines like the phone", () => {
    expect(parseChart("Mon: 3\nTue, 4.5\nnot a point\nWed: ۷\nA:b: 2")).toEqual([["Mon", 3], ["Tue", 4.5], ["Wed", 7], ["A:b", 2]]);
    expect(chartText([["Mon", 3], ["Tue", 2.5]])).toBe("Mon: 3\nTue: 2.5");
    expect(fmt(1.23456)).toBe("1.23");
  });
});

describe("database", () => {
  const schema = (over: Partial<Schema>): Schema => ({ properties: [newProperty("Name"), newProperty("Price", "NUMBER"), newProperty("Qty", "NUMBER"), newProperty("Due", "DATE")], calculations: {}, sortColumn: -1, sortDesc: false, filterColumn: -1, filterText: "", ...over });
  const rows = [["Pen", "2", "10", "Mar 4, 2026"], ["Book", "", "1", ""], ["Ink", "15", "2", "Jan 1, 2026"]];
  it("sorts numbers and dates, empty cells last either way", () => {
    expect(rowOrder(schema({ sortColumn: 1 }), rows)).toEqual([0, 2, 1]);
    expect(rowOrder(schema({ sortColumn: 1, sortDesc: true }), rows)).toEqual([2, 0, 1]);
    expect(rowOrder(schema({ sortColumn: 3 }), rows)).toEqual([2, 0, 1]);
  });
  it("filters by a column's text", () => {
    expect(rowOrder(schema({ filterColumn: 0, filterText: "in" }), rows)).toEqual([2]);
  });
  it("evaluates formulas like the phone", () => {
    expect(evaluate("{Price} * {Qty}", { Price: "2", Qty: "10" })).toBe(20);
    expect(evaluate("({a} / {b}) × 100", { a: "1", b: "4" })).toBe(25);
    expect(evaluate("{a} + 1", { a: "" })).toBe(1);
    expect(evaluate("{missing}", { a: "1" })).toBeNull();
    expect(evaluate("1 / 0", {})).toBeNull();
    expect(evaluate("2 +", {})).toBeNull();
    expect(evaluate("−3 + 1,5", {})).toBe(-1.5);
    const p = newProperty("Total", "FORMULA");
    expect(formulaValue(p, ["x", "2", "3"], ["Name", "Price", "Qty"])).toBe(5); // old columns: the row's sum
    p.options.__formula = "{price}*{QTY}";
    expect(formulaValue(p, ["x", "2", "3"], ["Name", "Price", "Qty"])).toBe(6);
    expect(calculate("AVG", [1, 2, 6])).toBe(3);
  });
  it("reads thousands separators and lets formulas use other formulas", () => {
    expect(evaluate("{Price} * {Qty}", { Price: "1,000", Qty: "2" })).toBe(2000);
    expect(evaluate("{Price}", { Price: "1,234.50" })).toBe(1234.5);
    const props = [newProperty("Price", "NUMBER"), newProperty("Qty", "NUMBER"), newProperty("Total", "FORMULA"), newProperty("Tax", "FORMULA")];
    props[2].options.__formula = "{Price} * {Qty}";
    props[3].options.__formula = "{Total} * 0.1";
    const names = props.map((p) => p.name);
    expect(formulaValue(props[3], ["1,000", "3", "", ""], names, props)).toBeCloseTo(300);
    // A loop is an Error, not a hang
    props[2].options.__formula = "{Tax} + 1";
    expect(formulaValue(props[3], ["1", "1", "", ""], names, props)).toBeNull();
  });
  it("defaults like the phone and keeps unknown fields", () => {
    expect(getSchema(newBlock("DATABASE")).properties.map((p) => p.type)).toEqual(["TEXT", "MULTI_SELECT"]);
    const b = { ...newBlock("DATABASE"), secondaryContent: JSON.stringify({ properties: [{ id: "a", name: "N", type: "TEXT", options: {} }], calculations: { "0": "SUM" }, extra: 1 }) };
    const s = getSchema(b) as Schema & { extra?: number };
    expect(s.calculations["0"]).toBe("SUM");
    expect(s.extra).toBe(1);
  });
});

describe("kanban", () => {
  it("starts with three columns and moves cards", () => {
    const cols = kanbanColumns(newBlock("KANBAN"));
    expect(cols.map((c) => c.title)).toEqual(["To Do", "In Progress", "Done"]);
    cols[0].cards = [{ id: "a", text: "A", description: "", priority: 1, subtasks: [], tags: [] }, { id: "b", text: "B", description: "", priority: 1, subtasks: [], tags: [] }];
    const moved = moveCard(cols, "a", cols[2].id);
    expect(moved[0].cards.map((c) => c.id)).toEqual(["b"]);
    expect(moved[2].cards.map((c) => c.id)).toEqual(["a"]);
    expect(moveCard(cols, "b", cols[0].id, 0)[0].cards.map((c) => c.id)).toEqual(["b", "a"]);
  });
});

describe("timeline", () => {
  it("labels days and puts overlapping events side by side", () => {
    expect(dayLabels(timelineSettings(newBlock("TIMELINE")))).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    const l = lanes({ a: { dayIndex: 0, startTimeMin: 60, durationMin: 60, colorHex: "" }, b: { dayIndex: 0, startTimeMin: 90, durationMin: 30, colorHex: "" }, c: { dayIndex: 0, startTimeMin: 120, durationMin: 30, colorHex: "" }, d: { dayIndex: 1, startTimeMin: 0, durationMin: 30, colorHex: "" } });
    expect(l).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
  });
});

describe("timer and countdown", () => {
  it("counts down from endsAt, pauses on remainingSec", () => {
    const base = { workMin: 25, breakMin: 5, mode: "WORK" as const, endsAt: 0, remainingSec: -1 };
    expect(timeLeft(base, 0)).toBe(1500);
    expect(timeLeft({ ...base, endsAt: 10_000 }, 0)).toBe(10);
    expect(timeLeft({ ...base, endsAt: 10_000 }, 20_000)).toBe(0);
    expect(timeLeft({ ...base, remainingSec: 61 }, 0)).toBe(61);
    expect(timeLeft({ ...base, mode: "BREAK" }, 0)).toBe(300);
    expect(parts(90061_000)).toEqual([1, 1, 1, 1]);
  });
});
