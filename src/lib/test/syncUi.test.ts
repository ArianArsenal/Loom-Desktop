import { describe, expect, it } from "vitest";
import { listDiff } from "../sync/sync.svelte";

describe("sync conflict lists", () => {
  it("marks a ticked subtask and an item only on one side", () => {
    const phone = JSON.stringify([{ id: "a", title: "Proposal", isCompleted: true }, { id: "b", title: "Project" }]);
    const laptop = JSON.stringify([{ id: "a", title: "Proposal", isCompleted: true }, { id: "b", title: "Project", isCompleted: true }, { id: "c", title: "Thesis", isCompleted: false }]);
    const d = listDiff(phone, laptop)!;
    expect(d.phone).toEqual([{ text: "Proposal ✓", mark: "" }, { text: "Project ☐", mark: "changed" }]);
    expect(d.laptop.map((p) => [p.text, p.mark, p.detail])).toEqual([["Proposal ✓", "", undefined], ["Project ✓", "changed", undefined], ["Thesis ☐", "only", undefined]]);
  });
  it("shows exercises as sets × reps and ignores defaults one app leaves out", () => {
    const d = listDiff(
      [{ name: "Push-ups", sets: 2, reps: 50, weight: 0.0 }, { name: "Jaw Exercise", sets: 0, reps: 100, isTimeBased: true, durationInSeconds: 60 }],
      [{ name: "Push-ups", sets: 2, reps: 50, weight: 0, isTimeBased: false, weightListJson: "[]" }],
    )!;
    expect(d.phone).toEqual([{ text: "Push-ups 2×50", mark: "" }, { text: "Jaw Exercise 1× 60 s", mark: "only" }]);
    expect(d.laptop).toEqual([{ text: "Push-ups 2×50", mark: "" }]);
  });
  it("matches items by name when each device made its own ids, and says what differs", () => {
    const d = listDiff(
      [{ id: "p1", name: "Zinc", dosage: "15 mg", isActive: true }, { id: "p2", name: "Cleanser", brand: "" }],
      [{ id: "l1", name: "Zinc", dosage: "15 mg", isActive: false }, { id: "l2", name: "Cleanser", brand: "Neutrogena" }],
    )!;
    expect(d.phone).toEqual([
      { text: "Zinc", mark: "changed", detail: "Is active: Yes" },
      { text: "Cleanser", mark: "changed", detail: "Brand: (empty)" },
    ]);
    expect(d.laptop[1]).toEqual({ text: "Cleanser", mark: "changed", detail: "Brand: Neutrogena" });
    // Only the ids differ: the same
    expect(listDiff([{ id: "a", name: "Zinc" }], [{ id: "b", name: "Zinc" }])!.phone[0].mark).toBe("");
  });
  it("is not a list: null", () => {
    expect(listDiff("Uni", "University")).toBeNull();
  });
});
