// Ported from BirthdayMathTest, HabitMathTest (week counts) and MacroAdjustmentTest, plus the
// Calendar's month, activity and day-task rules.
import { describe, expect, it } from "vitest";
import { dateLabel, nextOccurrence, occurrencesBetween, sortedBirthdays, turns, upcoming, gregorianMonths, type Birthday } from "../data/birthdays";
import { activity, monthOffsetOf, overview, tasksOfDay, visibleMonth } from "../data/calendar";
import { withAdjustment, type ConsumedFoodLog } from "../data/food";
import { daysText, habitStats, moved, type Habit } from "../data/habits";
import { fromGregorian, toGregorian } from "../jalali";
import { emptyRecord } from "../data/records";
import { newTask } from "../data/tasks";

const today = "2026-12-04";
const b = (p: Partial<Birthday>): Birthday => ({ id: 0, name: "", calendar: "Gregorian", month: 1, day: 1, year: null, note: "", remindDaysBefore: 0, createdAt: 0, ...p });

describe("Birthdays", () => {
  it("today is 0 days and past birthdays wrap to next year", () => {
    expect(upcoming(b({ name: "A", month: 12, day: 4 }), today).daysLeft).toBe(0);
    const past = upcoming(b({ name: "B", month: 12, day: 3 }), today);
    expect(past.date).toBe("2027-12-03");
    expect(past.daysLeft).toBe(364);
  });
  it("a leap day falls on Feb 28 in other years", () => {
    const l = b({ month: 2, day: 29, year: 2000 });
    expect(nextOccurrence(l, today)).toBe("2027-02-28");
    expect(nextOccurrence(l, "2028-01-01")).toBe("2028-02-29");
    expect(turns(l, "2027-02-28")).toBe(27);
  });
  it("Jalali birthdays follow the Jalali calendar", () => {
    const j = b({ calendar: "Jalali", month: 9, day: 12, year: 1378 });
    const next = nextOccurrence(j, today);
    expect(next).toBe(toGregorian(1406, 9, 12));
    expect(turns(j, next)).toBe(28);
    expect(nextOccurrence(b({ calendar: "Jalali", month: 9, day: 13 }), today)).toBe(today);
  });
  it("Esfand 30 moves to the last day in short years", () => {
    const j = fromGregorian(nextOccurrence(b({ calendar: "Jalali", month: 12, day: 30 }), today));
    expect(j.month).toBe(12);
    expect(j.day).toBeGreaterThanOrEqual(29);
  });
  it("sorts by days left and finds a month's birthdays", () => {
    const list = [b({ name: "Far", month: 6, day: 1 }), b({ name: "Near", month: 12, day: 10 }), b({ name: "Now", month: 12, day: 4 })];
    expect(sortedBirthdays(list, today).map((u) => u.birthday.name)).toEqual(["Now", "Near", "Far"]);
    expect([...occurrencesBetween(list, "2026-12-01", "2026-12-31").keys()].sort()).toEqual(["2026-12-04", "2026-12-10"]);
    expect(turns(list[0], today)).toBeNull();
  });
  it("keeps a Jalali label in order inside English text", () => {
    const label = dateLabel(b({ calendar: "Jalali", month: 9, day: 12, year: 1378 }), true);
    expect(label.startsWith("⁧") && label.endsWith("⁩")).toBe(true);
    expect(dateLabel(b({ month: 3, day: 12, year: 1999 }), false).startsWith("12 ")).toBe(true);
  });
  it("shows every birthday in the calendar being shown", () => {
    // 15 Dey 1382 is 5 January 2004
    expect(dateLabel(b({ calendar: "Jalali", month: 10, day: 15, year: 1382 }), false)).toBe(`5 ${gregorianMonths[0]} 2004`);
    expect(dateLabel(b({ month: 1, day: 5, year: 2004 }), true)).toBe("\u2067۱۵ دی ۱۳۸۲\u2069");
    // Without a year: the day it falls on next
    expect(dateLabel(b({ calendar: "Jalali", month: 10, day: 15 }), false, "2026-12-30").startsWith("5 ")).toBe(true);
  });
});

describe("Calendar", () => {
  it("pages Gregorian and Jalali months", () => {
    expect(visibleMonth("2026-12-21", 0, false)).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(visibleMonth("2026-12-21", 2, false)).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    const azar = visibleMonth("2026-12-21", 0, true);
    expect(fromGregorian(azar.from)).toEqual({ year: 1405, month: 9, day: 1 });
    expect(fromGregorian(azar.to).month).toBe(9);
    expect(fromGregorian(visibleMonth("2026-12-21", 4, true).from)).toEqual({ year: 1406, month: 1, day: 1 });
    expect(monthOffsetOf("2026-12-21", "2027-03-05", false)).toBe(3);
    expect(monthOffsetOf("2026-12-21", toGregorian(1405, 7, 1), true)).toBe(-2);
  });
  it("counts each kind of log once per day for the shading", () => {
    const m = visibleMonth(today, 0, false);
    const recs = [{ ...emptyRecord("2026-12-02"), calories: 500, waterIntakeMl: 250, completedSupplementsJson: '["a"]' }];
    const tasks = [newTask({ id: 1, title: "x", targetDate: "2026-12-02" }), newTask({ id: 2, title: "y", targetDate: "2026-11-01" })];
    const lv = activity(m, recs, [], tasks, ["2026-12-02", "2026-12-02", "2026-12-09"]);
    expect(lv.get("2026-12-02")).toBe(5); // food, water, supplements, task, journal
    expect(lv.get("2026-12-09")).toBe(1);
    expect(lv.has("2026-11-01")).toBe(false);
  });
  it("gives the month overview", () => {
    const m = visibleMonth(today, 0, false);
    const recs = [{ ...emptyRecord("2026-12-01"), sleepHours: 7, calories: 2000 }, { ...emptyRecord("2026-12-02"), sleepHours: 8 }];
    const tasks = [newTask({ id: 1, title: "a", targetDate: "2026-12-03", isCompleted: true }), newTask({ id: 2, title: "b", targetDate: "2026-12-05" })];
    expect(overview(m, recs, [], tasks)).toEqual({ averageSleep: 7.5, workoutDays: 0, averageCalories: 2000, tasksCompleted: 1, totalTasks: 2 });
  });
  it("lists a day's tasks: due that day or finished that day, open first", () => {
    const finished = new Date(2026, 11, 4, 15).getTime();
    const tasks = [
      newTask({ id: 1, title: "done today", targetDate: "2026-11-20", isCompleted: true, completionDateMillis: finished }),
      newTask({ id: 2, title: "due today", targetDate: today, priority: 2 }),
      newTask({ id: 3, title: "urgent", targetDate: today, priority: 5 }),
      newTask({ id: 4, title: "other day", targetDate: "2026-12-05" }),
    ];
    expect(tasksOfDay(tasks, today).map((t) => t.title)).toEqual(["urgent", "due today", "done today"]);
  });
});

describe("Macro adjustment", () => {
  const meal = (id: string, calories: number, protein = 0): ConsumedFoodLog => ({ id, foodName: id, emoji: "", servings: 1, servingUnit: "", calories, protein, carbs: 0, fats: 0, timestamp: 1 });
  const T = (calories: number, protein = 0) => ({ calories, protein, carbs: 0, fats: 0 });
  it("turns the difference into one entry", () => {
    const r = withAdjustment([meal("a", 500, 30)], T(800, 40), 5);
    expect(r.length).toBe(2);
    expect(r[1]).toMatchObject({ id: "adjustment", calories: 300, protein: 10 });
  });
  it("a lower total gives a negative entry, and editing replaces it", () => {
    const first = withAdjustment([meal("a", 500)], T(400), 5);
    expect(first[1].calories).toBe(-100);
    const second = withAdjustment(first, T(650), 9);
    expect(second.filter((l) => l.id === "adjustment")).toEqual([expect.objectContaining({ calories: 150, timestamp: 5 })]);
  });
  it("no entry when the meals already match", () => {
    expect(withAdjustment(withAdjustment([meal("a", 500)], T(600), 5), T(500), 5).map((l) => l.id)).toEqual(["a"]);
  });
});

describe("Habits page", () => {
  const h = (p: Partial<Habit>): Habit => ({ id: 1, name: "Read", emoji: "📖", area: "Mind", timeOfDay: "Anytime", daysOfWeek: "", orderIndex: 0, archived: false, createdAt: new Date(2026, 10, 1).getTime(), ...p });
  it("counts this week from the chosen first day", () => {
    const s = habitStats(h({}), new Set(["2026-11-30", "2026-12-01"]), "2026-12-03", 1); // week starts Monday 30 Nov
    expect([s.doneThisWeek, s.scheduledThisWeek, s.history.length]).toEqual([2, 4, 84]);
    expect(s.history.at(-1)).toBe(false); // today not ticked yet
  });
  it("describes days and moves habits", () => {
    expect(daysText(h({ daysOfWeek: "MON,WED" }))).toBe("Mon Wed");
    expect(daysText(h({}))).toBe("Every day");
    const list = [h({ id: 1, orderIndex: 0 }), h({ id: 2, orderIndex: 1 }), h({ id: 3, orderIndex: 2, archived: true })];
    expect(moved(list, 2, -1)!.map((x) => [x.id, x.orderIndex])).toEqual([[2, 0], [1, 1]]);
    expect(moved(list, 1, -1)).toBeNull();
  });
});
