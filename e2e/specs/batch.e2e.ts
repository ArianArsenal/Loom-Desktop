// The 2026-12-30 batch: workout timer, notes and warm-ups; exact hand-typed targets; progress photos; your own
// birthday, the Calendar's quick Jalali switch and birthday dates in the shown calendar; several journal tags and
// private tags; deleting drag-picked blocks on a pinned card; gallery dates; dragging a space under another;
// the data folder in Settings; pop-ups in the theme's colours.
import fs from "node:fs";
import path from "node:path";
import { $, $$, browser, call, card, dataDir, dayOffset, expect, go, healthFixture, loadFixture, resize, rows, snackbarText, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => {
  await $("dialog[open]").waitForExist();
  return (await $$("dialog[open]")).at(-1)!;
};
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const prefJson = (key: string, fallback: unknown) => browser.execute((k, f) => (window as any).__loom.prefs.json(k, f), key, fallback);
const block = (type: string, p: Record<string, any> = {}) => ({
  id: crypto.randomUUID(), type, content: "", textFormats: [], secondaryContent: "", icon: "💡", url: "", isChecked: false, isExpanded: false,
  progress: 0, tableData: [], colWidths: [], rowHeights: [], calendarEvents: {}, kanbanColumns: [], sketchStrokes: [], children: [],
  galleryItems: [], pinnedTab: "", isLocked: false, ...p,
});
const space = (id: string, title: string, bs: any[]) => ({
  id, title, icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, blocks: bs,
});
const blocks = (id: string) => call<any[]>("space_blocks_get", { spaceId: id });
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const [ty, tm, td] = today().split("-").map(Number);

describe("Batch of 2026-12-30", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 860);
    const h = healthFixture();
    const plan = (n: number) => JSON.stringify(Array.from({ length: n }, () => ({ reps: 5, weight: 60, seconds: 0, done: false })));
    await loadFixture({
      ...h,
      exercises: [...h.exercises, { id: 50, dateId: today(), exerciseName: "Bench Press", sets: 3, reps: 5, weight: 60, weightListJson: "[]", isTimeBased: false, durationInSeconds: 0, isCompleted: false, setLogJson: plan(3) }],
      preferences: [...h.preferences, { key: "bio_calorie_cycling", type: "boolean", value: "true" }],
      birthdays: [
        { id: 1, name: "Sara", calendar: "Jalali", month: 10, day: 15, year: 1382, note: "", remindDaysBefore: 0, createdAt: 0 },
        { id: 2, name: "Ari (Me)", calendar: "Gregorian", month: tm, day: td, year: 2000, note: "", remindDaysBefore: 0, createdAt: 0 },
      ],
      noteTags: [{ name: "Personal", colorHex: "#4CAF50" }, { name: "Gym", colorHex: "#F44336" }, { name: "Secret", colorHex: "#9C27B0" }],
      diaryNotes: [{ id: 1, title: "Today", content: "", timestamp: Date.now(), tag: "Personal", imagesJson: "[]", blocksJson: JSON.stringify([{ id: "a", type: "text", content: "Hello" }]), isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: today(), mood: 0, feelingsJson: "[]" }],
      notionSpaces: [
        space("PC", "Pinned tools", [block("CARD", { id: "pc", content: "Pinned tools", pinnedTab: "Home", children: [block("TEXT", { id: "pa", content: "Alpha" }), block("TEXT", { id: "pb", content: "Beta" }), block("TEXT", { id: "pg", content: "Gamma" })] })]),
        space("GP", "Gallery page", [block("GALLERY", { id: "gal", content: "Trip", secondaryContent: JSON.stringify({ showDate: true }), galleryItems: [{ id: "g1", url: "#6B8E76", title: "", comment: "", timestamp: new Date(2026, 0, 10, 15, 30).getTime() }] })]),
        space("PP", "Parent page", [block("TEXT", { id: "pp1", content: "Parent text" })]),
        space("CC", "Child page", [block("TEXT", { id: "cc1", content: "Child text" })]),
      ],
    });
  });
  afterEach(closeDialogs);

  describe("Workouts", () => {
    const w = () => card("Workouts");
    const timeText = async () => (await w().$(".session .time").getText()).trim();
    it("times a workout: pause keeps the exact second, resume carries on, finish saves it", async () => {
      await go("/health");
      await btn(w().$(".session"), "Start").click();
      await browser.pause(1300);
      await btn(w().$(".session"), "Pause").click();
      const paused = await timeText();
      expect(paused).toMatch(/^0:0[1-2]$/);
      await browser.pause(1500);
      expect(await timeText()).toBe(paused);
      await btn(w().$(".session"), "Resume").click();
      await browser.waitUntil(async () => (await timeText()) !== paused, { timeout: 3000 });
      await btn(w().$(".session"), "Finish").click();
      await expect(snackbarText()).toHaveText(expect.stringContaining("Workout time saved"));
      await browser.waitUntil(async () => ((await prefJson("workout_seconds", {})) as any)[today()] >= 2);
      await expect(w().$(".session")).toHaveText(expect.stringContaining("Workout time today"));
    });
    it("clears a paused timer, with Undo", async () => {
      await btn(w().$(".session"), "Start again").click();
      await browser.pause(1100);
      await btn(w().$(".session"), "Pause").click();
      const paused = await timeText();
      await btn(w().$(".session"), "Clear").click();
      await expect(snackbarText()).toHaveText("Timer cleared");
      await expect(w().$(".session .time")).not.toBeExisting();
      await $("div.snack button").click();
      await expect(w().$(".session .time")).toHaveText(paused);
      await btn(w().$(".session"), "Clear").click();
    });
    it("keeps a note and warm-up sets (left out of records) from the exercise's menu", async () => {
      await w().$('button[aria-label="Options for Bench Press"]').click();
      await $(`.//div[contains(@class,"menu")]//button[contains(normalize-space(),"Note & warm-ups")]`).click();
      const d = await topDialog();
      await d.$("textarea").setValue("Seat on 4");
      await btn(d, "Set 1").click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse((await rows("exercises", { eq: { id: 50 } }))[0].setLogJson)[0].warm === true, { timeoutMsg: "warm-up not saved" });
      expect(JSON.parse((await rows("exercises", { eq: { id: 50 } }))[0].setLogJson)[1].warm).toBeUndefined();
      await expect(w()).toHaveText(expect.stringContaining("Seat on 4"));
      await w().$(`.//button[contains(@class,"body")][.//span[normalize-space()="Bench Press"]]`).click();
      await expect(w().$(".set.warm .label")).toHaveText("Warm-up");
    });
  });

  describe("Body & Goals", () => {
    it("uses hand-typed targets exactly, even with calorie cycling on", async () => {
      const c = card("Body & Goals");
      await expect(c.$('div[role="radiogroup"][aria-label="Day type"]')).toBeExisting();
      await btn(c, "Type my own targets").click();
      const d = await topDialog();
      await btn(d, "Set by hand").click();
      await d.$("#tg-calories").setValue("2000");
      await d.$("#tg-protein").setValue("180");
      await d.$("#tg-carbs").setValue("100");
      await d.$("#tg-fats").setValue("56");
      await btn(d, "Save").click();
      await expect(c.$(".badges")).toHaveText(expect.stringContaining("2000"));
      await expect(c.$(".badges")).toHaveText(expect.stringContaining("100g"));
      await expect(c.$('div[role="radiogroup"][aria-label="Day type"]')).not.toBeExisting();
    });
  });

  describe("Progress photos", () => {
    it("shows thumbnails, compares two days, removes one with Undo", async () => {
      const file = path.join(dataDir, "progress.png");
      fs.writeFileSync(file, Buffer.from(PNG, "base64"));
      const url = await call<string>("media_add", { path: file });
      await browser.execute((u, a, b) => (window as any).__loom.prefs.setJson("progress_photos", { [a]: u, [b]: u }), url, today(), dayOffset(-30));
      const m = card("Measurements");
      await expect(m.$$(".photos .thumb")).toBeElementsArrayOfSize(2);
      await btn(m.$(".photos"), "Compare").click();
      const d = await topDialog();
      await expect(d.$$(".pane")).toBeElementsArrayOfSize(2);
      await d.$$('button[aria-label^="Remove the photo of"]')[0].click();
      await expect(snackbarText()).toHaveText(expect.stringContaining("removed"));
      expect(Object.keys((await prefJson("progress_photos", {})) as any)).toHaveLength(1);
      await $("div.snack button").click();
      await browser.waitUntil(async () => Object.keys((await prefJson("progress_photos", {})) as any).length === 2);
    });
  });

  describe("Calendar and birthdays", () => {
    const peek = () => $("button.peek");
    it("shows your own birthday as a special day, on Home too", async () => {
      await go("/");
      await expect(card("Today")).toHaveText(expect.stringContaining("Happy birthday!"));
      await expect(card("Today")).toHaveText(expect.stringContaining(`You turn ${ty - 2000} today.`));
      await go("/calendar");
      await expect($(`button.day.mine[data-day="${today()}"]`)).toBeExisting();
      await expect($("p.my-day")).toHaveText(expect.stringContaining("Your birthday!"));
    });
    it("shows every birthday in the calendar being shown", async () => {
      await $('button[aria-label^="Birthdays"]').click();
      await expect($("body")).toHaveText(expect.stringContaining("2004"));
      const sara = $(`.//button[contains(@class,"entry")][.//b[normalize-space()="Sara"]]`);
      await expect(sara).toHaveText(expect.stringContaining("January 2004"));
      await expect($(`.//button[contains(@class,"entry")][.//b[normalize-space()="Ari (Me)"]]//span[contains(@class,"you")]`)).toBeExisting();
      await browser.keys("Escape");
    });
    it("the quick switch shows the other calendar until clicked back; Settings stays the same", async () => {
      await peek().click();
      await expect(peek()).toHaveAttribute("aria-pressed", "true");
      await expect($("section.month h1")).toHaveText(expect.stringMatching(/[آ-ی]/));
      await $('button[aria-label^="Birthdays"]').click();
      await expect($(`.//button[contains(@class,"entry")][.//b[normalize-space()="Sara"]]`)).toHaveText(expect.stringContaining("۱۵ دی ۱۳۸۲"));
      await browser.keys("Escape");
      // Other pages follow Settings; back on Calendar it's still switched
      await go("/settings");
      await expect($('input[aria-label="Jalali calendar"]')).not.toBeSelected();
      await go("/calendar");
      await expect(peek()).toHaveAttribute("aria-pressed", "true");
      await peek().click();
      await expect($("section.month h1")).not.toHaveText(expect.stringMatching(/[آ-ی]/));
      expect(await browser.execute(() => (window as any).__loom.prefs.str("calendar_system", "Gregorian"))).toBe("Gregorian");
    });
  });

  describe("Journal tags", () => {
    const editor = () => $('section[aria-label="Entry"]');
    const tagPick = () => editor().$('button[aria-label^="Tags: "]');
    const entry = async () => (await rows("diary_notes", { eq: { id: 1 } }))[0];
    before(async () => {
      await browser.execute(() => (window as any).__loomLock.setPassword("1234"));
      await go("/diary");
      await $(`section[aria-label="Entries"] button.entry`).click();
    });
    after(async () => {
      await browser.execute(() => (window as any).__loomLock.removePassword());
    });
    it("an entry can have several tags; the filter finds it by any of them", async () => {
      await tagPick().click();
      await $(`.//div[contains(@class,"menu")]//button[contains(normalize-space(),"Gym")]`).click();
      await expect(tagPick()).toHaveAttribute("aria-label", "Tags: Personal, Gym");
      await browser.keys("Escape");
      await browser.waitUntil(async () => ((await prefJson("journal_tags", {})) as any)["1"]?.[0] === "Gym", { timeoutMsg: "extra tag not saved" });
      expect((await entry()).tag).toBe("Personal");
      await expect($("section[aria-label='Entries'] .chip-tag")).toHaveText("Personal +1");
      await btn($("section[aria-label='Entries']"), "Gym").click();
      await expect($$("section[aria-label='Entries'] button.entry")).toBeElementsArrayOfSize(1);
      await btn($("section[aria-label='Entries']"), "Gym").click();
    });
    it("a private tag makes its entries private; changing it back needs the password", async () => {
      // Make "Secret" private (not private yet: no password asked)
      await btn($("section[aria-label='Entries']"), "Secret").click({ button: "right" });
      await btn($('div[role="menu"][aria-label="Tag Secret"]'), "Edit").click();
      let d = await topDialog();
      await d.$(".priv input").click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => ((await prefJson("private_tags", [])) as any).includes("Secret"));
      // Tagging the entry with it makes the entry private
      await tagPick().click();
      await $(`.//div[contains(@class,"menu")]//button[contains(normalize-space(),"Secret")]`).click();
      await browser.keys("Escape");
      await browser.waitUntil(async () => (await entry()).isPrivate === true, { timeoutMsg: "entry not private" });
      // Editing a private tag asks for the password every time
      await $("section[aria-label='Entries'] .tag-row").$(`.//button[contains(normalize-space(),"Secret")]`).click({ button: "right" });
      await btn($('div[role="menu"][aria-label="Tag Secret"]'), "Edit").click();
      d = await topDialog();
      await expect(d).toHaveText(expect.stringContaining("Enter your password to edit it"));
      await d.$('input[aria-label="Password"]').setValue("1234");
      await browser.keys("Enter");
      d = await topDialog();
      await d.$("#tag-name").waitForExist();
      await d.$(".priv input").click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await entry()).isPrivate === false, { timeoutMsg: "entry still private" });
      await expect(snackbarText()).toHaveText(expect.stringContaining("no longer private"));
    });
  });

  describe("Spaces", () => {
    it("deletes drag-picked blocks on a card pinned to Home", async () => {
      await go("/");
      const c = card("Pinned tools");
      const lineOf = (t: string) => c.$(`.//div[@data-block-text][normalize-space()="${t}"]`);
      await browser.action("pointer").move({ origin: await lineOf("Alpha") }).down().move({ duration: 200, origin: await lineOf("Beta") }).up().perform();
      await expect(c.$$(".row.picked")).toBeElementsArrayOfSize(2);
      await browser.keys("Delete");
      await browser.waitUntil(async () => (await blocks("PC"))[0].children.map((b: any) => b.content).join("|") === "Gamma", { timeoutMsg: "picked blocks not deleted" });
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await blocks("PC"))[0].children.length === 3);
    });
    it("changes a gallery photo's date by clicking it", async () => {
      await go("/spaces?id=GP");
      const badge = $('button.pick-date');
      await badge.click();
      const d = await topDialog();
      await d.$('button[aria-label="Next month"]').click();
      await d.$('button[data-day="2026-02-05"]').click();
      await btn(d, "Done").click();
      await browser.waitUntil(async () => {
        const t = new Date((await blocks("GP"))[0].galleryItems[0].timestamp);
        return t.getMonth() === 1 && t.getDate() === 5 && t.getHours() === 15 && t.getMinutes() === 30;
      }, { timeoutMsg: "date not changed (time of day kept)" });
    });
    it("drags a space onto another to put it under that one, with Undo", async () => {
      const item = (t: string) => $(`.//nav[@aria-label="Spaces"]//a[.//span[normalize-space()="${t}"]]`);
      await browser.action("pointer").move({ origin: await item("Child page") }).down().move({ duration: 300, origin: await item("Parent page") }).up().perform();
      await browser.waitUntil(async () => (await blocks("PP")).at(-1)?.type === "SPACE" && (await blocks("PP")).at(-1)?.url === "CC", { timeoutMsg: "no link at the end of the parent" });
      await expect(snackbarText()).toHaveText(expect.stringContaining("is now under"));
      // Pop-up messages are in the theme's colours (a raised card), not the reversed light one
      const [bg, raised] = await browser.execute(() => {
        const probe = document.createElement("div");
        probe.style.background = "var(--surface-container-highest)";
        document.body.append(probe);
        const want = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return [getComputedStyle(document.querySelector("div.snack")!).backgroundColor, want];
      });
      expect(bg).toBe(raised);
      await $("div.snack button").click();
      await browser.waitUntil(async () => !(await blocks("PP")).some((b: any) => b.type === "SPACE"), { timeoutMsg: "not undone" });
    });
  });

  describe("Settings", () => {
    it("shows the data folder with a way to open it", async () => {
      await go("/settings");
      await expect($("button.path.link")).toHaveText(expect.stringMatching(/loom/i));
      await expect(btn($("body"), "Open data folder")).toBeExisting();
    });
  });
});
