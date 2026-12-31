// Diary logic: preview, search (Persian letters, private entries), the day's facts, content check.
import { describe, expect, it } from "vitest";
import { daySummary, entryPreview, filterEntries, hasContent, isSealed, newEntry, normalize, sortEntries, summaryParts, type DiaryNote } from "../data/journal";
import { emptyRecord } from "../data/records";
import type { Habit } from "../data/habits";

const entry = (p: Partial<DiaryNote>): DiaryNote => ({ ...newEntry("2026-12-21"), id: 1, ...p });
const blocks = (...b: object[]) => JSON.stringify(b);

describe("Journal", () => {
  it("previews text and checklist blocks, or old plain content", () => {
    const n = entry({ blocksJson: blocks({ id: "a", type: "text", content: "​Hello" }, { id: "b", type: "check", content: "Gym", isChecked: true }, { id: "c", type: "image", content: "x" }) });
    expect(entryPreview(n)).toBe("Hello\n[x] Gym");
    expect(entryPreview(entry({ blocksJson: "[]", content: "Old note" }))).toBe("Old note");
    expect(isSealed(entry({ blocksJson: "enc1:abc" }))).toBe(true);
    expect(entryPreview(entry({ blocksJson: "enc1:abc" }))).toContain("can't be opened");
  });
  it("searches titles, text and tags, matching Arabic and Persian letters, never private text", () => {
    const notes = [
      entry({ id: 1, title: "کتاب", tag: "Personal" }),
      entry({ id: 2, blocksJson: blocks({ id: "a", type: "text", content: "secret plan" }), isPrivate: true, tag: "Code" }),
      entry({ id: 3, blocksJson: blocks({ id: "a", type: "text", content: "Gym day" }), tag: "Gym" }),
    ];
    expect(filterEntries(notes, "كتاب", null).map((n) => n.id)).toEqual([1]);
    expect(filterEntries(notes, "secret", null)).toEqual([]);
    expect(filterEntries(notes, "code", null).map((n) => n.id)).toEqual([2]);
    expect(filterEntries(notes, "", "Gym").map((n) => n.id)).toEqual([3]);
    expect(normalize("يك")).toBe("یک");
  });
  it("only saves entries with something in them", () => {
    expect(hasContent(newEntry("2026-12-21"))).toBe(false);
    expect(hasContent({ ...newEntry("2026-12-21"), blocksJson: blocks({ id: "a", type: "text", content: "​  " }) })).toBe(false);
    expect(hasContent({ ...newEntry("2026-12-21"), mood: 3 })).toBe(true);
    expect(hasContent({ ...newEntry("2026-12-21"), blocksJson: blocks({ id: "a", type: "image", content: "x" }) })).toBe(true);
  });
  it("sums up the day", () => {
    const habit = (id: number, days = ""): Habit => ({ id, name: "", emoji: "", area: "", timeOfDay: "Anytime", daysOfWeek: days, orderIndex: 0, archived: false, createdAt: 0 });
    const s = daySummary("2026-12-21", { ...emptyRecord("2026-12-21"), sleepHours: 7.5, calories: 2400, waterIntakeMl: 3000 }, [], [habit(1), habit(2), habit(3, "SUN")], [{ habitId: 1, dateId: "2026-12-21" }]);
    expect(summaryParts(s).map((p) => p.text)).toEqual(["7.5 h", "2400 kcal", "3.0 L", "1/2 habits"]);
    expect(summaryParts(s).map((p) => p.icon)).toEqual(["sleep", "silverware-fork-knife", "water", "check-circle-outline"]);
  });
  it("lists newest days first", () => {
    expect(sortEntries([entry({ id: 1, dateId: "2026-12-01" }), entry({ id: 2, dateId: "2026-12-20" })]).map((n) => n.id)).toEqual([2, 1]);
  });
});
