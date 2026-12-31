import { describe, expect, it } from "vitest";
import { newTask, nextWithRule, nthWeekday } from "../data/tasks";

describe("extra repeat rules", () => {
  it("finds the nth weekday of a month", () => {
    expect(nthWeekday(2027, 0, 2, 1)).toBe("2027-01-11"); // 2nd Monday of January 2027
    expect(nthWeekday(2027, 0, 5, 5)).toBe("2027-01-29"); // last Friday
    expect(nthWeekday(2027, 1, 1, 7)).toBe("2027-02-07"); // 1st Sunday of February
  });
  it("applies the rules", () => {
    const t = newTask({ id: 1, targetDate: "2027-01-11", isRecurring: true, recurringInterval: "1 MONTHS" });
    expect(nextWithRule(t, { nth: [2, 1] }, "2027-01-11")).toBe("2027-02-08");
    expect(nextWithRule({ ...t, recurringInterval: "3 DAYS" }, { after: true }, "2027-01-20")).toBe("2027-01-23");
    expect(nextWithRule(t, { until: "2027-01-31" }, "2027-01-11")).toBeNull();
    expect(nextWithRule(t, null, "2027-01-11")).toBe("2027-02-11");
  });
});
