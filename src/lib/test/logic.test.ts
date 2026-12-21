// Ported from the Android app's unit tests (JalaliTest, RecurrenceTest, StreakCalculatorTest, HabitMathTest)
import { describe, expect, it } from "vitest";
import { fromGregorian, monthLength, toGregorian } from "../jalali";
import { nextRecurrence } from "../data/tasks";
import { computeStreak, habitStreak, isScheduledOn, type Habit } from "../data/habits";
import { addDays } from "../dates.svelte";
import { supplementScheduled, productNames, routineSlot, type SupplementItem } from "../data/routines";

describe("Jalali", () => {
  it("converts both ways", () => {
    expect(toGregorian(1400, 1, 1)).toBe("2021-03-21");
    expect(toGregorian(1402, 1, 1)).toBe("2023-03-21");
    expect(toGregorian(1403, 1, 1)).toBe("2024-03-20");
    expect(fromGregorian("2024-03-20")).toEqual({ year: 1403, month: 1, day: 1 });
    expect(fromGregorian("2024-03-19")).toEqual({ year: 1402, month: 12, day: 29 });
    expect(fromGregorian("2025-11-22")).toEqual({ year: 1404, month: 9, day: 1 });
  });
  it("round-trips every day of two years", () => {
    for (let d = "2024-01-01"; d < "2026-01-01"; d = addDays(d, 1)) {
      const j = fromGregorian(d);
      expect(toGregorian(j.year, j.month, j.day)).toBe(d);
    }
  });
  it("knows month lengths", () => {
    expect(monthLength(1403, 1)).toBe(31);
    expect(monthLength(1403, 7)).toBe(30);
    expect(monthLength(1403, 12)).toBe(30); // leap year
    expect(monthLength(1402, 12)).toBe(29);
  });
});

describe("Recurrence", () => {
  const wed = "2026-12-02";
  it("adds days, weeks and months", () => {
    expect(nextRecurrence(wed, "3 DAYS")).toBe("2026-12-05");
    expect(nextRecurrence(wed, "1 DAILY")).toBe("2026-12-03");
    expect(nextRecurrence(wed, "2 WEEKS")).toBe("2026-12-16");
    expect(nextRecurrence(wed, "1 MONTHS")).toBe("2027-01-02");
    expect(nextRecurrence("2026-01-31", "1 MONTHS")).toBe("2026-02-28");
  });
  it("follows chosen weekdays", () => {
    expect(nextRecurrence(wed, "1 WEEKS 1,3,5")).toBe("2026-12-04");
    expect(nextRecurrence("2026-12-04", "1 WEEKS 1,3,5")).toBe("2026-12-07");
    expect(nextRecurrence(wed, "2 WEEKS 1")).toBe("2026-12-14");
  });
});

describe("Streaks", () => {
  // Days ending today; true done, false missed, null not applicable
  function streakOf(...days: (boolean | null)[]) {
    const today = "2026-12-21";
    const from = addDays(today, -(days.length - 1));
    const s = computeStreak((d) => days[Math.round((Date.parse(d) - Date.parse(from)) / 86_400_000)], from, today);
    return [s.current, s.best];
  }
  it("counts runs and skips not-applicable days", () => {
    expect(streakOf(true, true, true)).toEqual([3, 3]);
    expect(streakOf(true, false, true, true)).toEqual([2, 2]);
    expect(streakOf(true, null, true)).toEqual([2, 2]);
    expect(streakOf(true, true, true, false, true)).toEqual([1, 3]);
  });
  it("doesn't break the streak for today not done yet", () => {
    expect(streakOf(true, true, false)).toEqual([2, 2]);
  });
});

describe("Habits", () => {
  const habit = (p: Partial<Habit> = {}): Habit => ({
    id: 1, name: "Gym", emoji: "🏋️", area: "Body", timeOfDay: "Afternoon", daysOfWeek: "", orderIndex: 0,
    archived: false, createdAt: new Date(2026, 11, 1, 12).getTime(), ...p,
  });
  it("schedules by weekday", () => {
    const h = habit({ daysOfWeek: "SAT,MON,WED,THU" });
    expect(isScheduledOn(h, "2026-12-21")).toBe(true); // Monday
    expect(isScheduledOn(h, "2026-12-22")).toBe(false); // Tuesday
    expect(isScheduledOn(habit(), "2026-12-22")).toBe(true);
  });
  it("skips unscheduled days in the streak", () => {
    const h = habit({ daysOfWeek: "MON,WED" });
    const checks = new Set(["2026-12-14", "2026-12-16", "2026-12-21"]);
    expect(habitStreak(h, checks, "2026-12-21").current).toBe(3);
  });
});

describe("Supplements and skincare", () => {
  const s = (p: Partial<SupplementItem>): SupplementItem => ({
    id: "1", name: "Zinc", dosage: "", category: "", timeOfUse: "Evening", recurrenceType: "DAILY", recurrenceValue: "",
    instruction: "None", isActive: true, ...p,
  });
  it("follows the schedule", () => {
    expect(supplementScheduled(s({ isActive: false }), "2026-12-21")).toBe(false);
    expect(supplementScheduled(s({ recurrenceType: "SPECIFIC_DAYS", recurrenceValue: "MON,FRI" }), "2026-12-21")).toBe(true);
    expect(supplementScheduled(s({ recurrenceType: "INTERVAL", recurrenceValue: "2@2026-12-19" }), "2026-12-21")).toBe(true);
    expect(supplementScheduled(s({ recurrenceType: "INTERVAL", recurrenceValue: "2@2026-12-19" }), "2026-12-22")).toBe(false);
  });
  it("reads routines old and new", () => {
    expect(productNames('[{"id":1,"name":"Cleanser"}]')).toEqual(["Cleanser"]);
    expect(productNames('["Cleanser","Toner"]')).toEqual(["Cleanser", "Toner"]);
    expect(routineSlot("Morning")).toBe("Morning");
    expect(routineSlot("PM routine")).toBe("Evening");
    expect(routineSlot("Weekly mask")).toBe("Anytime");
  });
});

describe("Linked habits", async () => {
  const { linkMet } = await import("../data/links");
  const rec = (p: Record<string, any> = {}) => ({
    waterIntakeMl: 0, completedSkincareStepsJson: "[]", completedSkincareRoutinesJson: "[]", completedSupplementsJson: "[]", ...p,
  });
  const routine = (name: string, products: string[]) => ({
    id: 1, name, isPinnedToHome: true, productsJson: JSON.stringify(products.map((n, i) => ({ id: i, name: n }))),
  });
  const supp = (id: string, p: Record<string, any> = {}) => ({
    id, name: id, dosage: "", category: "", timeOfUse: "Morning", recurrenceType: "DAILY", recurrenceValue: "", instruction: "", isActive: true, ...p,
  });
  const ctx = (p: Record<string, any> = {}) => ({ waterGoal: 3000, routines: [] as any[], supplements: [] as any[], dateId: "2026-12-21", ...p });

  it("water: reached at the goal", () => {
    expect(linkMet("water", rec({ waterIntakeMl: 2999 }), ctx())).toBe(false);
    expect(linkMet("water", rec({ waterIntakeMl: 3000 }), ctx())).toBe(true);
  });
  it("skincare: every pinned routine fully done; nothing to judge without routines", () => {
    const routines = [routine("Morning", ["Cleanser", "Sunscreen"]), { ...routine("Night", []), id: 2 }];
    const allSteps = JSON.stringify(["Morning_Cleanser", "Morning_Sunscreen"]);
    expect(linkMet("skincare", rec({ completedSkincareStepsJson: allSteps }), ctx({ routines }))).toBe(false); // Night not done
    expect(linkMet("skincare", rec({ completedSkincareStepsJson: allSteps, completedSkincareRoutinesJson: '["Night"]' }), ctx({ routines }))).toBe(true);
    expect(linkMet("skincare", rec({ completedSkincareStepsJson: '["Morning_Cleanser"]', completedSkincareRoutinesJson: '["Morning","Night"]' }), ctx({ routines }))).toBe(false);
    expect(linkMet("skincare", rec(), ctx())).toBeNull();
  });
  it("supplements: all of today's taken; days with none scheduled aren't judged", () => {
    const supplements = [supp("a"), supp("b"), supp("c", { isActive: false }), supp("d", { recurrenceType: "SPECIFIC_DAYS", recurrenceValue: "TUE" })];
    expect(linkMet("supplements", rec({ completedSupplementsJson: '["a"]' }), ctx({ supplements }))).toBe(false);
    expect(linkMet("supplements", rec({ completedSupplementsJson: '["a","b"]' }), ctx({ supplements }))).toBe(true); // Monday: d not due
    expect(linkMet("supplements", rec(), ctx({ supplements: [supp("x", { isActive: false })] }))).toBeNull();
  });
});
