// Health, step 3: Trends & Streaks, Measurements and Fasting.
import { $, $$, browser, call, card, dayOffset, expect, fixture, go, healthFixture, loadFixture, resize, rows, snackbarText, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const topDialog = async () => (await $$("dialog[open]")).at(-1)!;
const pref = async (key: string, store = "prefs") => (await call<any[]>("prefs_all", { store })).find((p) => p.key === key)?.value;
/** Sets an <input> the way typing would (also for datetime-local). */
const setInput = async (el: any, value: string) =>
  browser.execute(
    (e: HTMLInputElement, v: string) => {
      e.value = v;
      e.dispatchEvent(new Event("input", { bubbles: true }));
    },
    await el,
    value,
  );

describe("Health step 3", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
    const f = fixture();
    const day = (n: number, p: Record<string, any>) => ({ ...f.dailyRecords[0], dateId: dayOffset(n), consumedFoodsJson: "[]", waterLogsJson: "[]", calories: 0, protein: 0, carbs: 0, fats: 0, waterIntakeMl: 0, ...p });
    await loadFixture({
      ...healthFixture(),
      dailyRecords: [
        day(-3, { weightLogKg: 65.5, sleepHours: 7 }),
        day(-2, { weightLogKg: 65.8, measurementsJson: '{"Waist":82,"Chest":96}' }),
        day(-1, { weightLogKg: 66.1, sleepHours: 8 }),
        { ...f.dailyRecords[0], weightLogKg: 66.4 },
      ],
      diaryNotes: [
        { id: 1, title: "", content: "", timestamp: Date.now(), tag: "Personal", imagesJson: "[]", blocksJson: "[]", isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: dayOffset(-1), mood: 4, feelingsJson: "[]" },
      ],
    });
    await go("/health");
  });
  afterEach(closeDialogs);

  describe("Trends & Streaks", () => {
    const c = () => card("Trends & Streaks");
    it("shows the streaks and the week's workout days", async () => {
      await expect(c()).toHaveText(expect.stringContaining("Journal"));
      expect(await c().$('div[aria-label^="Journal streak"]').getAttribute("aria-label")).toBe("Journal streak 1 days, best 1");
      await expect(c()).toHaveText(expect.stringContaining("workout days in the last 7 days"));
    });
    it("charts weight with its change, and needs two days for a chart", async () => {
      const weight = c().$(`.//div[contains(@class,"trend")][.//b[normalize-space()="Weight"]]`);
      await expect(weight).toHaveText(expect.stringContaining("66.4 kg (+0.9)"));
      await expect(weight.$("svg polyline")).toBeExisting();
      const mood = c().$(`.//div[contains(@class,"trend")][.//b[normalize-space()="Mood"]]`);
      await expect(mood).toHaveText(expect.stringContaining("Log at least two days to see a chart."));
      const cal = c().$(`.//div[contains(@class,"trend")][.//b[normalize-space()="Calories"]]`);
      await expect(cal).toHaveText(expect.stringContaining("target 3,122"));
    });
    it("switches the period and remembers it", async () => {
      await btn(c(), "7 days").click();
      await browser.waitUntil(async () => (await pref("trend_days", "laptop")) === "7");
      const n = await browser.execute(() => {
        const sec = [...document.querySelectorAll("section.card")].find((s) => s.querySelector("h2")?.textContent === "Trends & Streaks")!;
        return sec.querySelectorAll(".trend")[0].querySelectorAll("circle").length;
      });
      expect(n).toBe(4); // four weigh-ins in the last 7 days
      await btn(c(), "30 days").click();
    });
  });

  describe("Measurements", () => {
    const c = () => card("Measurements");
    it("shows the latest values", async () => {
      await expect(c()).toHaveText(expect.stringContaining("82 cm"));
    });
    it("logs today's numbers, checks them, and shows the change", async () => {
      await btn(c(), "+ Log").click();
      const d = await topDialog();
      await expect(d.$("#m-Waist")).toHaveAttribute("placeholder", "Last: 82");
      await d.$("#m-Body-fat").setValue("85");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#m-Body-fat").setValue("14,5");
      await d.$("#m-Waist").setValue("80");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse((await rows("daily_records", { eq: { dateId: today() } }))[0].measurementsJson).Waist === 80);
      const waist = c().$('div[aria-label^="Waist"]');
      await expect(waist).toHaveAttribute("aria-label", expect.stringContaining("−2 cm since"));
      await expect(c()).toHaveText(expect.stringContaining("14.5 %"));
    });
    it("shows a field's history with a chart", async () => {
      await btn(c(), "History").click();
      const d = await topDialog();
      await expect(d.$("svg polyline")).toBeExisting();
      await expect(d.$$(".hist")).toBeElementsArrayOfSize(2);
      await btn(d, "Chest").click();
      await expect(d.$$(".hist")).toBeElementsArrayOfSize(1);
    });
  });

  describe("Fasting", () => {
    const c = () => card("Fasting");
    it("starts a fast and counts up", async () => {
      await expect(c().$(".ring")).toHaveAttribute("aria-label", "Not fasting");
      await btn(c(), "Start").click();
      await browser.waitUntil(async () => (await pref("is_fasting")) === "true");
      await expect(c()).toHaveText(expect.stringMatching(/15 h 59 m left|16 h 00 m left/));
    });
    it("changes the start time and goal, and refuses bad ones", async () => {
      await btn(c(), "Change").click();
      const d = await topDialog();
      const future = new Date(Date.now() + 3_600_000);
      const pad = (n: number) => String(n).padStart(2, "0");
      const local = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`;
      await setInput(d.$('input[aria-label="Start time"]'), local(future));
      await expect(btn(d, "Save")).toBeDisabled();
      await setInput(d.$('input[aria-label="Start time"]'), local(new Date(Date.now() - 17 * 3_600_000)));
      await btn(d, "Save").click();
      await expect(c()).toHaveText(expect.stringContaining("Goal reached"));
      await btn(c(), "Custom").click();
      const g = await topDialog();
      await g.$("#f-hours").setValue("100");
      await expect(btn(g, "Save")).toBeDisabled();
      await g.$("#f-hours").setValue("20");
      await btn(g, "Save").click();
      await browser.waitUntil(async () => (await pref("fasting_goal_hours")) === "20");
      await expect(c()).toHaveText(expect.stringContaining("left"));
      await btn(c(), "16:8").click();
    });
    it("ends the fast into the history, with a streak, and removes one with Undo", async () => {
      await btn(c(), "End fast").click();
      await btn(await topDialog(), "End fast").click();
      await browser.waitUntil(async () => (await rows("fasting_sessions")).length === 1);
      await expect(c()).toHaveText(expect.stringContaining("Recent fasts"));
      await expect(c()).toHaveText(expect.stringContaining("🔥 1 day streak"));
      await expect(c().$(".ring")).toHaveAttribute("aria-label", "Not fasting");
      await c().$('button[aria-label="Remove this fast"]').click();
      await expect(snackbarText()).toHaveText("Removed fast");
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("fasting_sessions")).length === 1);
    });
    it("discarding a fast saves nothing", async () => {
      await btn(c(), "Start").click();
      await btn(c(), "End fast").click();
      await btn(await topDialog(), "Discard").click();
      await browser.waitUntil(async () => (await pref("is_fasting")) === "false");
      expect((await rows("fasting_sessions")).length).toBe(1);
    });
  });
});
