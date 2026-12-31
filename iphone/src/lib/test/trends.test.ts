// Ported from HealthMathTest (fasting streak, measurements, intervals) plus the trend series and streaks.
import { describe, expect, it } from "vitest";
import { fastingStreak, latestMeasurements, series, streaks, type FastingSession } from "../data/trends";
import { supplementScheduled } from "../data/routines";
import { applySets, type Exercise } from "../data/workouts";
import { emptyRecord } from "../data/records";

const fast = (day: number, hours: number, goal: number): FastingSession => {
  const end = new Date(2026, 11, day, 12).getTime();
  return { id: day, startMillis: end - hours * 3_600_000, endMillis: end, goalHours: goal };
};

describe("Health math", () => {
  it("fasting streak counts days that reached the goal", () => {
    const s = fastingStreak([fast(1, 16, 16), fast(2, 17, 16), fast(3, 10, 16), fast(4, 16, 16), fast(5, 18, 16)], "2026-12-05");
    expect(s).toEqual({ current: 2, best: 2 }); // the 3rd missed its goal
  });
  it("measurements show the latest value and change, in field order", () => {
    const latest = latestMeasurements([["2026-12-01", { Waist: 82.5 }], ["2026-11-01", { Waist: 84, Chest: 100 }]]);
    expect(latest.map((m) => m.field)).toEqual(["Waist", "Chest"]);
    expect(latest[0]).toMatchObject({ value: 82.5, change: -1.5, previousDate: "2026-11-01" });
    expect(latest[1].change).toBeNull();
  });
  it("intervals count from their start date", () => {
    const s = { id: "x", name: "", dosage: "", category: "", timeOfUse: "", recurrenceType: "INTERVAL", recurrenceValue: "3@2026-12-04", instruction: "", isActive: true };
    expect(["2026-12-04", "2026-12-05", "2026-12-07", "2026-12-01"].map((d) => supplementScheduled(s, d))).toEqual([true, false, true, false]);
  });
});

describe("Trends", () => {
  it("makes one point per day with gaps as null", () => {
    const recs = [{ ...emptyRecord("2026-12-19"), weightLogKg: 66 }, { ...emptyRecord("2026-12-21"), weightLogKg: 66.4 }];
    const s = series(recs, 7, "2026-12-21", (r) => (r.weightLogKg > 0 ? r.weightLogKg : null));
    expect(s.points.length).toBe(7);
    expect(s.points.map((p) => p.value)).toEqual([null, null, null, null, 66, null, 66.4]);
  });
  it("computes the phone's streaks", () => {
    const ex = (d: string): Exercise =>
      applySets({ id: 0, dateId: d, exerciseName: "Squat", sets: 0, reps: 0, weight: 0, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0, isCompleted: false, setLogJson: "[]" }, [{ reps: 5, weight: 60, seconds: 0, done: true }]);
    const recs = [
      { ...emptyRecord("2026-12-19"), waterIntakeMl: 3000, waterGoalMl: 2500, completedSkincareRoutinesJson: '["Old"]' },
      { ...emptyRecord("2026-12-20"), waterIntakeMl: 2600, completedSkincareRoutinesJson: '["Night"]' },
      { ...emptyRecord("2026-12-21"), waterIntakeMl: 100 },
    ];
    const s = streaks(recs, [ex("2026-12-20"), ex("2026-12-21")], 2600, [], [{ id: 1, name: "Night", productsJson: "[]", isPinnedToHome: true }], "2026-12-21");
    expect(s.workout).toEqual({ current: 2, best: 2 });
    // The 19th is judged against its own 2500 goal; today isn't over yet
    expect(s.water.current).toBe(2);
    expect(s.skincare.current).toBe(2);
    expect(s.supplements).toEqual({ current: 0, best: 0 });
    expect(s.workoutsLast7Days).toBe(2);
  });
});
