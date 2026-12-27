import { describe, expect, it } from "vitest";
import { amount, number, whole } from "../numbers";

describe("typed numbers", () => {
  it("reads every way people type numbers", () => {
    expect(number("1,000")).toBe(1000);
    expect(number("12,500,000")).toBe(12500000);
    expect(number("1,234.50")).toBe(1234.5);
    expect(number("1.234,5")).toBe(1234.5);
    expect(number("1,5")).toBe(1.5);
    expect(number("0,25")).toBe(0.25);
    expect(number("۲۲")).toBe(22);
    expect(number("۱٫۵")).toBe(1.5);
    expect(number("١٢٣")).toBe(123);
    expect(number(" 66.5 ")).toBe(66.5);
  });
  it("refuses what isn't a number", () => {
    for (const t of ["12abc", "2abc", "1.5.5", "", "abc", "1,2,3"]) expect(number(t)).toBeNull();
    expect(amount("")).toBe(0);
    expect(amount("-1")).toBeNull();
    expect(whole("۵")).toBe(5);
    expect(whole("2.5")).toBeNull();
  });
});
