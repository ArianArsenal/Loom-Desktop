// Ported from the Android app's AchievementsTest, ExerciseStatsTest and the target formula.
import { describe, expect, it } from "vitest";
import {
  amount, applySets, computeAchievements, defaultCategory, forExercise, plan, setSummary, setsOf, statsFrom, whole,
  type Exercise, type SetLog,
} from "../data/workouts";
import { calcTargets } from "../data/body";

const base = (p: Partial<Exercise>): Exercise => ({
  id: 0, dateId: "", exerciseName: "Bench Press", sets: 0, reps: 0, weight: 0, weightListJson: "[]", isTimeBased: false,
  durationInSeconds: 0, isCompleted: false, setLogJson: "[]", ...p,
});
const set = (p: Partial<SetLog>): SetLog => ({ reps: 0, weight: 0, seconds: 0, done: false, ...p });
const lift = (date: string, weight: number, reps: number, done = true, name = "Bench Press") =>
  applySets(base({ dateId: date, exerciseName: name }), Array.from({ length: 3 }, () => set({ reps, weight, done })));
const timed = (date: string, seconds: number) =>
  applySets(base({ dateId: date, exerciseName: "Plank", isTimeBased: true }), [set({ seconds, done: true })]);

describe("Workout sets", () => {
  it("expands old rows and keeps summary columns in step", () => {
    const old = base({ sets: 3, reps: 8, weight: 60, weightListJson: "[50,55,60]", isCompleted: true });
    expect(setsOf(old).map((s) => s.weight)).toEqual([50, 55, 60]);
    expect(setsOf(old).every((s) => s.done)).toBe(true);
    const e = applySets(base({}), [set({ reps: 8, weight: 60, done: true }), set({ reps: 6, weight: 70 })]);
    expect(e).toMatchObject({ sets: 2, reps: 8, weight: 0, weightListJson: "[60,70]", isCompleted: false });
    expect(applySets(base({}), [set({ reps: 5, weight: 80, done: true })])).toMatchObject({ weight: 80, weightListJson: "[]", isCompleted: true });
  });
  it("plans and summarises", () => {
    expect(plan(3, 10, 20, [], false, 0).map((s) => s.weight)).toEqual([20, 20, 20]);
    expect(plan(200, 10, 0, [], false, 0).length).toBe(50);
    expect(setSummary(plan(3, 10, 20, [], false, 0), false)).toBe("10 reps @ 20 kg");
    expect(setSummary(plan(2, 10, 0, [10, 12.5], false, 0), false)).toBe("10 reps @ 10, 12.5 kg");
    expect(setSummary(plan(2, 0, 0, [], true, 60), true)).toBe("60s");
  });
  it("reads numbers like the phone", () => {
    expect(amount("12,5")).toBe(12.5);
    expect(amount("")).toBe(0);
    expect(amount("-1")).toBeNull();
    expect(amount("۱۲")).toBe(12);
    expect(whole("3")).toBe(3);
    expect(whole("0")).toBeNull();
    expect(whole("2.5")).toBeNull();
  });
});

describe("Exercise stats", () => {
  it("only counts finished sets", () => {
    const s = statsFrom([lift("2026-11-08", 100, 5, false), lift("2026-11-01", 60, 5)]);
    expect(s.prWeight).toBe(60);
    expect(s.last?.dateId).toBe("2026-11-01");
    expect(s.prVolume).toBe(900);
  });
});

describe("Achievements", () => {
  it("medal climbs with progress over the first session", () => {
    const first = [lift("2026-11-01", 60, 5)];
    expect(forExercise("Bench Press", "Chest", first)!.tier).toBe(0);
    const gold = forExercise("Bench Press", "Chest", [...first, lift("2026-11-20", 75, 5)])!;
    expect(gold.tier).toBe(2);
    expect(gold.next).toBe(3);
    expect(gold.bestLabel).toBe("75 kg × 5");
    expect(gold.prs.length).toBe(1);
    expect(gold.prs[0].records.some((r) => r.startsWith("Heaviest weight"))).toBe(true);
  });
  it("unfinished sets don't count", () => {
    const a = forExercise("Bench Press", "Chest", [lift("2026-11-01", 60, 5), lift("2026-11-20", 100, 5, false)])!;
    expect(a.tier).toBe(0);
    expect(a.prs).toEqual([]);
    expect(forExercise("Bench Press", "Chest", [lift("2026-11-01", 60, 5, false)])).toBeNull();
  });
  it("more reps at the same weight is a 1RM PR", () => {
    const a = forExercise("Bench Press", "Chest", [lift("2026-11-01", 80, 2), lift("2026-11-08", 80, 8)])!;
    expect(a.prs[0].records.some((r) => r.startsWith("Best estimated 1RM"))).toBe(true);
    expect(a.prs[0].records.some((r) => r.startsWith("Heaviest weight"))).toBe(false);
  });
  it("bodyweight and timed exercises use reps and seconds", () => {
    const p = forExercise("Push-ups", "Chest", [lift("2026-11-01", 0, 20, true, "Push-ups"), lift("2026-11-08", 0, 40, true, "Push-ups")])!;
    expect(p.kind).toBe("reps");
    expect(p.tier).toBe(4);
    expect(p.prs[0].records).toEqual(["Most reps 40"]);
    const plank = forExercise("Plank", "Core", [timed("2026-11-01", 60), timed("2026-11-08", 70)])!;
    expect(plank.kind).toBe("seconds");
    expect(plank.tier).toBe(1);
  });
  it("reset date and milestones", () => {
    const all = [lift("2026-11-01", 60, 5), lift("2026-11-02", 66, 5), lift("2026-12-04", 70, 5)];
    const templates = [{ id: 1, name: "Bench Press", category: "Chest" }];
    const s = computeAchievements(all, templates, "", "2026-12-04");
    expect(s.exercises[0].category).toBe("Chest");
    expect(s.exercises.reduce((a, x) => a + x.prs.length, 0)).toBe(2);
    expect(s.prsThisMonth).toBe(1);
    expect(s.milestones.find((m) => m.id === "first")!.current).toBeGreaterThanOrEqual(1);
    expect(s.milestones.find((m) => m.id === "streak7")!.current).toBe(2);
    const reset = computeAchievements(all, templates, "2026-12-04", "2026-12-04");
    expect(reset.exercises[0].tier).toBe(0);
    expect(reset.exercises[0].prs.length).toBe(0);
  });
  it("knows the built-in body parts", () => {
    expect(defaultCategory("romanian deadlift")).toBe("Legs");
    expect(defaultCategory("Neck Curl")).toBe("Other");
  });
});

describe("Body & Goals targets", () => {
  it("matches the phone (the user's own numbers)", () => {
    expect(calcTargets({ weight: 66, height: 173, age: 22, gender: "Male", activity: "Active", goal: "Build Muscle", bodyFat: 0, diet: "Balanced" }))
      .toEqual({ calories: 3122, protein: 145, carbs: 518, fats: 52 });
  });
  it("uses Katch-McArdle with body fat, and other diets", () => {
    const t = calcTargets({ weight: 80, height: 180, age: 30, gender: "Male", activity: "Moderate", goal: "Lose Weight", bodyFat: 20, diet: "High Protein" });
    // BMR 370 + 21.6 × 64 = 1752.4; × 1.55 = 2716.2; −500 → 2216
    expect(t.calories).toBe(2216);
    expect(t.protein).toBe(208);
    expect(t.fats).toBe(64);
    const keto = calcTargets({ weight: 60, height: 165, age: 25, gender: "Female", activity: "Sedentary", goal: "Maintain", bodyFat: 0, diet: "Keto" });
    expect(keto.carbs).toBe(Math.trunc((keto.calories * 0.05) / 4));
  });
});
