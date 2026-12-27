// Calendar: month and week grid, shading, the day card (editing past days), the overview and birthdays.
import { $, $$, browser, call, card, dayOffset, expect, fixture, go, healthFixture, loadFixture, reload, resize, rows, snackbarText, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => (await $$("dialog[open]")).at(-1)!;
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const dayCard = () => $('section[aria-label="Day details"]');
const grid = () => $("div.grid.days");
const dayBtn = (id: string) => grid().$(`button[data-day="${id}"]`);
const record = async (id: string) => (await rows("daily_records", { eq: { dateId: id } }))[0];
const pref = async (key: string, store = "prefs") => (await call<any[]>("prefs_all", { store })).find((p) => p.key === key)?.value;
const yesterday = () => dayOffset(-1);
const label = (id: string) => {
  const [y, m, d] = id.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
};
/** Opens a day: via the grid when it's in the shown month, else via the URL. */
async function openDay(id: string) {
  if (await dayBtn(id).isExisting()) await dayBtn(id).click();
  else await go(`/calendar?date=${id}`);
  await expect(dayCard().$("h2")).toHaveText(label(id));
}

describe("Calendar", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 860);
    const f = fixture();
    const h = healthFixture();
    await loadFixture({
      ...h,
      preferences: [...h.preferences, { key: "default_container_id", type: "string", value: "" }],
      dailyRecords: [...f.dailyRecords, { ...f.dailyRecords[0], dateId: dayOffset(-3), consumedFoodsJson: "[]", waterLogsJson: "[]", calories: 0, protein: 0, carbs: 0, fats: 0, waterIntakeMl: 0, sleepHours: 7 }],
    });
    await go("/calendar");
  });
  afterEach(closeDialogs);

  describe("Grid", () => {
    it("opens on today with its day card and the week starting on Saturday", async () => {
      await expect(dayBtn(today())).toHaveAttribute("aria-pressed", "true");
      await expect(dayCard().$("h2")).toHaveText(label(today()));
      const first = await $$("div.grid.head span")[0].getText();
      expect(first).toBe(new Date(2024, 0, 13).toLocaleDateString(undefined, { weekday: "short" }));
    });
    it("shades days by how much was logged", async () => {
      await expect(dayBtn(today())).toHaveAttribute("aria-label", expect.stringContaining("has logs"));
      // A record with only sleep counts nothing; an untouched day neither
      const quiet = dayOffset(-3).slice(0, 7) === today().slice(0, 7) ? dayOffset(-3) : null;
      if (quiet) await expect(dayBtn(quiet)).not.toHaveAttribute("aria-label", expect.stringContaining("has logs"));
    });
    it("pages months and comes back", async () => {
      const title = await $("main h1").getText();
      await $('button[aria-label="Next month"]').click();
      await expect($("main h1")).not.toHaveText(title);
      await $('button[aria-label="Previous month"]').click();
      await expect($("main h1")).toHaveText(title);
    });
    it("switches to the week view, pages it, and remembers it", async () => {
      await $('button[aria-label="Show week"]').click();
      await expect(grid().$$("button.day")).toBeElementsArrayOfSize(7);
      await $('button[aria-label="Next week"]').click();
      await expect(dayCard().$("h2")).toHaveText(label(dayOffset(7)));
      await browser.waitUntil(async () => (await pref("calendar_week_view", "laptop")) === "true");
      await reload();
      await go("/calendar");
      await expect(grid().$$("button.day")).toBeElementsArrayOfSize(7);
      await $('button[aria-label="Show month"]').click();
      await dayBtn(today()).click();
    });
    it("shows the month overview and upcoming birthdays under the grid", async () => {
      const o = $('div[aria-label="Month overview"]');
      await expect(o).toHaveText(expect.stringContaining("7.0h")); // only the 3-days-ago sleep this month
      // The only calories are today's, and an unfinished day isn't averaged
      await expect(o).toHaveText(expect.stringContaining("—"));
      await expect($('div[aria-label="Upcoming birthdays"]')).toHaveText(expect.stringContaining("Add birthdays to see them here"));
    });
    it("fills the window: the calendar is wider and both cards are the same height", async () => {
      const [cal, day] = await browser.execute(() =>
        ['section[aria-label="Calendar"]', 'section[aria-label="Day details"]'].map((s) => {
          const r = document.querySelector(s)!.getBoundingClientRect();
          return { w: r.width, h: r.height, bottom: r.bottom };
        }),
      );
      expect(cal.w).toBeGreaterThan(day.w * 1.5);
      expect(Math.abs(cal.h - day.h)).toBeLessThan(2);
      expect(cal.bottom).toBeGreaterThan((await browser.execute(() => innerHeight)) - 40);
    });
    it("closing the day gives the calendar the whole width", async () => {
      const before = (await $('section[aria-label="Calendar"]').getSize()).width;
      await $('button[aria-label="Close day"]').click();
      await expect(dayCard()).not.toBeExisting();
      await browser.waitUntil(async () => (await $('section[aria-label="Calendar"]').getSize()).width > before + 200);
      await dayBtn(today()).click();
      await expect(dayCard()).toBeExisting();
    });
  });

  describe("Day card", () => {
    it("shows today's meals, water, supplements and tasks", async () => {
      const c = dayCard();
      await expect(c).toHaveText(expect.stringContaining("Oats"));
      await expect(c).toHaveText(expect.stringContaining("0.50 L"));
      await expect(c).toHaveText(expect.stringContaining("Vitamin D3 · 2000 IU"));
      await expect(c).toHaveText(expect.stringContaining("Due today task"));
      await expect(c).toHaveText(expect.stringContaining("P: 50g C: 100g F: 20g"));
    });
    it("adds and removes water on a past day", async () => {
      await openDay(yesterday());
      await dayCard().$('button[aria-label^="Add "]').click();
      await browser.waitUntil(async () => (await record(yesterday()))?.waterIntakeMl === 250);
      await expect(dayCard()).toHaveText(expect.stringContaining("0.25 L"));
      const log = JSON.parse((await record(yesterday())).waterLogsJson)[0];
      expect(new Date(log.timestamp).toDateString()).toBe(new Date(Date.now() - 86_400_000).toDateString());
      await dayCard().$('button[aria-label="Remove last drink"]').click();
      await browser.waitUntil(async () => (await record(yesterday())).waterIntakeMl === 0);
    });
    it("logs a meal on a past day, shows details and removes it with Undo", async () => {
      await btn(dayCard(), "+ Add Food").click();
      const d = await topDialog();
      await d.$$(".result .pick")[0].click();
      await btn(d, "Log Food").click();
      await browser.waitUntil(async () => (await record(yesterday()))?.calories === 300);
      await expect(dayCard()).toHaveText(expect.stringContaining("Test Shake"));
      await dayCard().$(`.//button[contains(@class,"entry")][.//span[normalize-space()="Test Shake"]]`).click();
      const m = await topDialog();
      await expect(m).toHaveText(expect.stringContaining("30g"));
      await btn(m, "Remove").click();
      await browser.waitUntil(async () => (await record(yesterday())).calories === 0);
      await expect(snackbarText()).toHaveText("Removed Test Shake");
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await record(yesterday())).calories === 300);
    });
    it("edits a day's totals with an Adjustment entry", async () => {
      await dayCard().$('button[aria-label="Edit macros"]').click();
      const d = await topDialog();
      await d.$("#mac-calories").setValue("x");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#mac-calories").setValue("1000");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await record(yesterday())).calories === 1000);
      const meals = JSON.parse((await record(yesterday())).consumedFoodsJson);
      expect(meals.find((l: any) => l.id === "adjustment").calories).toBe(700);
      await expect(dayCard()).toHaveText(expect.stringContaining("Adjustment"));
    });
    it("ticks a supplement on that day", async () => {
      await dayCard().$(`.//button[@role="checkbox"][contains(., "Vitamin D3")]`).click();
      await browser.waitUntil(async () => JSON.parse((await record(yesterday())).completedSupplementsJson).includes("sup1"));
      await expect(dayCard().$(`.//button[@role="checkbox"][contains(., "Vitamin D3")]`)).toHaveAttribute("aria-checked", "true");
    });
    it("logs a skincare routine, ticks steps and removes it from the day", async () => {
      await expect(dayCard()).toHaveText(expect.stringContaining("No routines logged."));
      await dayCard().$('button[aria-label="Manage skincare"]').click();
      await btn($("div[role=menu]"), "Log Morning").click();
      await browser.waitUntil(async () => JSON.parse((await record(yesterday())).completedSkincareRoutinesJson).includes("Morning"));
      const step = dayCard().$(`.//button[@role="checkbox"][contains(., "Sunscreen")]`);
      await expect(step).toHaveAttribute("aria-checked", "true");
      await step.click();
      await expect(step).toHaveAttribute("aria-checked", "false");
      await dayCard().$('button[aria-label="Options for Morning"]').click();
      await btn($("div[role=menu]"), "Remove from this day").click();
      await btn(await topDialog(), "Remove").click();
      await expect(dayCard()).toHaveText(expect.stringContaining("No routines logged."));
    });
    it("logs, changes and deletes sleep with Undo", async () => {
      await btn(dayCard(), "🌙 Log Sleep...").click();
      const d = await topDialog();
      await d.$('button[aria-label="Rate 5"]').click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await record(yesterday())).sleepRating === 5);
      expect((await record(yesterday())).sleepHours).toBe(7.5);
      await expect(dayCard()).toHaveText(expect.stringContaining("Sleep · 7.5h"));
      await dayCard().$(`.//button[contains(., "Sleep · 7.5h")]`).click();
      await btn(await topDialog(), "Delete").click();
      await expect(snackbarText()).toHaveText("Sleep removed");
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await record(yesterday())).sleepHours === 7.5);
    });
    it("logs a past weight without touching the profile", async () => {
      const before = await pref("bio_weight");
      await btn(dayCard(), "⚖️ Log Weight...").click();
      const d = await topDialog();
      await d.$('input[aria-label="Weight in kg"]').setValue("300");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$('input[aria-label="Weight in kg"]').setValue("64,2");
      await btn(d, "+.1").click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await record(yesterday())).weightLogKg === 64.3);
      expect(await pref("bio_weight")).toBe(before);
      await expect(dayCard()).toHaveText(expect.stringContaining("Weight · 64.3 kg"));
    });
    it("logs measurements for that day", async () => {
      await btn(dayCard(), "📏 Log Measurements...").click();
      const d = await topDialog();
      await d.$("#m-Waist").setValue("80");
      await btn(d, "Save").click();
      await expect(dayCard()).toHaveText(expect.stringContaining("Measurements · Waist 80 cm"));
      expect(JSON.parse((await record(yesterday())).measurementsJson)).toEqual({ Waist: 80 });
    });
    it("logs an exercise done on that day, ticks it off and deletes it with Undo", async () => {
      await btn(dayCard(), "+ Log Exercise").click();
      const d = await topDialog();
      await d.$("#ex-name").click();
      await d.$("#ex-name").setValue("Squat");
      await d.$(`.//div[contains(@class,"suggestions")]//button[@role="option" and normalize-space()="Squat"]`).click();
      await btn(d, "Log").click();
      const row = dayCard().$(`.//button[@role="checkbox"][contains(., "Squat")]`);
      // Logged for an earlier day: already done
      await expect(row).toHaveAttribute("aria-checked", "true");
      await row.click();
      await expect(row).toHaveAttribute("aria-checked", "false");
      await dayCard().$('button[aria-label="Delete Squat"]').click();
      await expect(dayCard()).toHaveText(expect.stringContaining("Rest day."));
      await $("div.snack button").click();
      await expect(row).toBeExisting();
    });
    it("opens the journal for that day", async () => {
      await btn(dayCard(), "📔 Write about this day...").click();
      await browser.waitUntil(async () => (await browser.execute(() => location.pathname + location.search)) === `/diary?date=${yesterday()}`);
      await go("/calendar");
    });
  });

  describe("Birthdays", () => {
    const panel = () => $('dialog[aria-label="Birthdays"]');
    it("adds a birthday, checks the date, and shows it everywhere", async () => {
      await $('button[aria-label="Birthdays"]').click();
      await expect(panel()).toHaveText(expect.stringContaining("Add the birthdays you want to remember."));
      await btn(panel(), "+ Add").click();
      const d = await topDialog();
      await d.$("#b-name").setValue("Sara");
      const [y, m, day] = today().split("-").map(Number);
      await d.$("#b-month").selectByAttribute("value", "2");
      await d.$("#b-day").setValue("30");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#b-month").selectByAttribute("value", String(m));
      await d.$("#b-day").setValue(String(day));
      await d.$("#b-year").setValue("1800");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#b-year").setValue(String(y - 27));
      await btn(d, "Save").click();
      await expect(panel()).toHaveText(expect.stringContaining("turns 27"));
      await expect(panel()).toHaveText(expect.stringContaining("Today"));
      await panel().$('button[aria-label="Close"]').click();
      await expect($('button[aria-label="Birthdays, one is today"]')).toBeExisting();
      await dayBtn(today()).click();
      await expect(dayCard()).toHaveText(expect.stringContaining("🎂 Sara turns 27"));
      await expect(dayBtn(today())).toHaveAttribute("aria-label", expect.stringContaining("birthday: Sara"));
      await go("/");
      await expect(card("Today")).toHaveText(expect.stringContaining("🎂 Sara turns 27"));
      await go("/calendar");
    });
    it("adds a Jalali birthday and deletes one with Undo", async () => {
      await $('button[aria-label="Birthdays, one is today"]').click();
      await btn(panel(), "+ Add").click();
      const d = await topDialog();
      await d.$("#b-name").setValue("Ali");
      await btn(d, "Jalali (شمسی)").click();
      await d.$("#b-month").selectByAttribute("value", "1");
      await d.$("#b-day").setValue("1");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await rows("birthdays")).length === 2);
      expect((await rows("birthdays")).find((b) => b.name === "Ali").calendar).toBe("Jalali");
      await panel().$('button[aria-label="Delete Ali"]').click();
      await expect(snackbarText()).toHaveText("Ali removed");
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("birthdays")).length === 2);
      // Right-click a birthday (inside this window): Edit / Delete
      await panel().$(`.//div[contains(@class,"person")][.//*[normalize-space()="Ali"]]`).click({ button: "right" });
      const m = $('div[role="menu"][aria-label="Ali options"]');
      await expect(m).toBeDisplayed();
      await btn(m, "Edit").click();
      const e = await topDialog();
      await expect(e.$("#b-name")).toHaveValue("Ali");
      await btn(e, "Cancel").click();
      await panel().$('button[aria-label="Close"]').click();
    });
  });

  describe("From Home", () => {
    it("the week strip opens that day in Calendar", async () => {
      await go("/");
      const link = $("ol.week li:not(.today) a");
      const id = (await link.getAttribute("href")).split("=")[1];
      await link.click();
      await expect(dayCard().$("h2")).toHaveText(label(id));
      await expect(dayBtn(id)).toHaveAttribute("aria-pressed", "true");
    });
  });
});
