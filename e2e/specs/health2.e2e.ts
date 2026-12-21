// Health, step 2: Nutrition, Supplements, Skincare editor, Hydration and Sleep.
import { $, $$, browser, call, card, dayOffset, dialog, expect, fixture, go, healthFixture, loadFixture, resize, rows, snackbarText, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const topDialog = async () => (await $$("dialog[open]")).at(-1)!;
const record = async (d = today()) => (await rows("daily_records", { eq: { dateId: d } }))[0];
const pref = async (key: string) => (await call<any[]>("prefs_all", { store: "prefs" })).find((p) => p.key === key)?.value;
const menuItem = (text: string) => $(`.//div[@role="menu"]//button[normalize-space()="${text}"]`);

describe("Health step 2", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
    const f = fixture();
    const yesterday = {
      ...f.dailyRecords[0], dateId: dayOffset(-1), sleepHours: 6.5, sleepRating: 2,
      consumedFoodsJson: JSON.stringify([{ id: "y1", foodName: "Rice", emoji: "🍛", servings: 1, servingUnit: "1 cup", calories: 200, protein: 4, carbs: 45, fats: 1, timestamp: Date.now() - 86_400_000 }]),
    };
    await loadFixture({ ...healthFixture(), dailyRecords: [...f.dailyRecords, yesterday] });
    await go("/health");
  });
  afterEach(closeDialogs);

  describe("Nutrition", () => {
    const c = () => card("Nutrition");
    it("shows the ring, macros and calories left", async () => {
      await expect(c().$("svg[role=img]")).toHaveAttribute("aria-label", "900 kcal eaten today");
      await expect(c()).toHaveText(expect.stringContaining("50 / 145 g"));
      await expect(c()).toHaveText(expect.stringContaining("2,222 left"));
      await expect(c().$$("button.meal")).toBeElementsArrayOfSize(2);
    });
    it("changes servings, deletes and undoes", async () => {
      await c().$(`.//button[contains(@class,"meal")][.//b[normalize-space()="Oats"]]`).click();
      const d = await topDialog();
      await d.$("#h-serv").setValue("0");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#h-serv").setValue("2");
      await expect(d).toHaveText(expect.stringContaining("800 kcal"));
      await btn(d, "Save").click();
      await expect(c().$("svg[role=img]")).toHaveAttribute("aria-label", "1300 kcal eaten today");
      await c().$(`.//button[contains(@class,"meal")][.//b[normalize-space()="Oats"]]`).click();
      await btn(await topDialog(), "Delete").click();
      await expect(snackbarText()).toHaveText("Removed Oats");
      await $("div.snack button").click();
      await expect(c().$(`.//button[contains(@class,"meal")][.//b[normalize-space()="Oats"]]`)).toBeExisting();
    });
    it("copies yesterday's meals", async () => {
      await c().$('button[aria-label="Meal shortcuts"]').click();
      await menuItem("Copy yesterday's meals").click();
      await expect(snackbarText()).toHaveText("Copied 1 meal");
      await expect(c().$(`.//button[contains(@class,"meal")][.//b[normalize-space()="Rice"]]`)).toBeExisting();
    });
    it("saves, logs and deletes a meal template", async () => {
      await c().$('button[aria-label="Meal shortcuts"]').click();
      await menuItem("Meal templates").click();
      const d = await topDialog();
      await d.$('input[aria-label="Template name"]').setValue("Usual day");
      await btn(d, "Save").click();
      await expect(d).toHaveText(expect.stringContaining("Usual day"));
      expect(JSON.parse(await pref("meal_templates"))[0].logs.length).toBe(3);
      const before = (await record()).calories;
      await btn(d, "Log").click();
      await browser.waitUntil(async () => (await record()).calories === before * 2);
      await c().$('button[aria-label="Meal shortcuts"]').click();
      await menuItem("Meal templates").click();
      await (await topDialog()).$('button[aria-label="Delete Usual day"]').click();
      await btn(await topDialog(), "Delete").click();
      await browser.waitUntil(async () => JSON.parse(await pref("meal_templates")).length === 0);
    });
    it("logs through the shared Log Meal dialog", async () => {
      await btn(c(), "+ Log Meal").click();
      const d = await topDialog();
      await btn(d, "Manual").click();
      await d.$('input[placeholder="Calories"]').setValue("100");
      await btn(d, "Add Macros").click();
      await expect(c().$(`.//button[contains(@class,"meal")][.//b[normalize-space()="Manual Entry"]]`)).toBeExisting();
    });
  });

  describe("Supplements", () => {
    const c = () => card("Supplements");
    const item = (name: string) => c().$(`.//div[contains(@class,"item")][.//span[contains(@class,"name") and normalize-space()="${name}"]]`);
    it("lists only today's active ones and ticks them", async () => {
      await expect(item("Vitamin D3")).toBeExisting();
      await expect(item("Zinc")).not.toBeExisting();
      await expect(item("Paused")).not.toBeExisting();
      await item("Vitamin D3").$("button.tick").click();
      await expect(c()).toHaveText(expect.stringContaining("1 of 1 taken"));
      expect(JSON.parse((await record()).completedSupplementsJson)).toContain("sup1");
    });
    it("adds one with a suggestion, every 3 days, and checks the form", async () => {
      await btn(c(), "+ Add").click();
      const d = await topDialog();
      await d.$('input[aria-label="Name"]').setValue("Creat");
      await btn(d, "Creatine · 5g").click();
      await expect(d.$('input[aria-label="Dose"]')).toHaveValue("5g");
      await btn(d, "Some days").click();
      await expect(d.$(".error-text")).toHaveText("Pick at least one day");
      await expect(btn(d, "Save")).toBeDisabled();
      await btn(d, "Every n days").click();
      await d.$("#s-every").setValue("1");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#s-every").setValue("3");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse(await pref("supplements_roster")).some((s: any) => s.name === "Creatine"));
      const s = JSON.parse(await pref("supplements_roster")).find((x: any) => x.name === "Creatine");
      expect(s).toMatchObject({ recurrenceType: "INTERVAL", recurrenceValue: `3@${today()}`, isActive: true, timeOfUse: "Anytime" });
      await expect(item("Creatine")).toBeExisting();
    });
    it("edits, pauses and deletes with Undo", async () => {
      await item("Creatine").$('button[aria-label="Options for Creatine"]').click();
      await menuItem("Edit").click();
      const d = await topDialog();
      await d.$('input[aria-label="Dose"]').setValue("3g");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse(await pref("supplements_roster")).find((x: any) => x.name === "Creatine").dosage === "3g");
      await item("Creatine").$('button[aria-label="Options for Creatine"]').click();
      await menuItem("Pause (keep in stack)").click();
      await expect(item("Creatine")).not.toBeExisting();
      // Back on from My stack
      await c().$('button[aria-label="Supplement options"]').click();
      await menuItem("My stack").click();
      await (await topDialog()).$('input[aria-label="Creatine on"]').click();
      await closeDialogs();
      await expect(item("Creatine")).toBeExisting();
      await item("Creatine").$('button[aria-label="Options for Creatine"]').click();
      await menuItem("Delete").click();
      await expect(snackbarText()).toHaveText("Removed Creatine");
      await $("div.snack button").click();
      await expect(item("Creatine")).toBeExisting();
    });
    it("categories: add, and deleting one moves items to Other", async () => {
      await c().$('button[aria-label="Supplement options"]').click();
      await menuItem("Categories").click();
      const d = await topDialog();
      await d.$('input[aria-label="New category"]').setValue("supplement");
      await expect(d.$(".error-text")).toHaveText("Already exists");
      await d.$('input[aria-label="New category"]').setValue("Vitamins");
      await btn(d, "Add").click();
      await browser.waitUntil(async () => JSON.parse(await pref("supplement_categories")).includes("Vitamins"));
      await d.$('button[aria-label="Delete Supplement"]').click();
      await btn(await topDialog(), "Delete").click();
      await browser.waitUntil(async () => JSON.parse(await pref("supplements_roster")).every((s: any) => s.category !== "Supplement"));
      expect(JSON.parse(await pref("supplement_categories"))).toContain("Other");
    });
  });

  describe("Skincare", () => {
    const c = () => card("Skincare");
    it("ticks a routine and a step", async () => {
      await c().$('input[aria-label="Morning done"]').click();
      await expect(c()).toHaveText(expect.stringContaining("3 of 3 steps"));
      await c().$(`.//label[contains(@class,"step")][.//span[normalize-space()="Retinol"]]//input`).click();
      await expect(c()).toHaveText(expect.stringContaining("1 of 2 steps"));
    });
    it("creates a routine from the library and new products, ordered", async () => {
      await btn(c(), "+ Routine").click();
      const d = await topDialog();
      await d.$('input[aria-label="Routine name"]').setValue("morning");
      await expect(d.$(".error-text")).toHaveText("You already have a routine with this name");
      await d.$('input[aria-label="Routine name"]').setValue("Weekly mask");
      await d.$('input[aria-label="Add a product"]').setValue("Clay Mask");
      await browser.keys("Enter");
      await d.$('input[aria-label="Add a product"]').setValue("Toner");
      await browser.keys("Enter");
      await d.$('button[aria-label="Move Toner up"]').click();
      await d.$(`.//label[contains(@class,"switch-row")]//input`).click(); // not on Home
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await rows("skincare_routines")).some((r: any) => r.name === "Weekly mask"));
      const r = (await rows("skincare_routines")).find((x: any) => x.name === "Weekly mask");
      expect(JSON.parse(r.productsJson).map((p: any) => p.name)).toEqual(["Toner", "Clay Mask"]);
      expect(r.isPinnedToHome).toBe(false);
      expect((await rows("skincare_products")).some((p: any) => p.name === "Clay Mask")).toBe(true);
      // Not pinned: logged from "Log another routine"
      await btn(c(), "Log another routine").click();
      await menuItem("Weekly mask").click();
      await expect(c()).toHaveText(expect.stringContaining("Weekly mask"));
    });
    it("renaming a product carries today's tick and past days along", async () => {
      // Night has Retinol ticked today; give yesterday a tick too
      const y = await record(dayOffset(-1));
      await call("db_upsert", { table: "daily_records", row: { ...y, completedSkincareStepsJson: '["Night_Retinol"]', completedSkincareRoutinesJson: '["Night"]' } });
      await c().$('button[aria-label="Options for Night"]').click();
      await menuItem("Edit routine").click();
      const d = await topDialog();
      await d.$(`.//button[contains(@class,"entry")][.//b[normalize-space()="Retinol"]]`).click();
      const p = await topDialog();
      await p.$('input[aria-label="Product name"]').setValue("Retinol 0.3%");
      await p.$('textarea[aria-label="Notes"]').setValue("Pea-sized amount");
      await btn(p, "Save").click();
      await d.$('input[aria-label="Routine name"]').setValue("Night routine");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse((await record()).completedSkincareStepsJson).includes("Night routine_Retinol 0.3%"));
      expect(JSON.parse((await record(dayOffset(-1))).completedSkincareStepsJson)).toEqual(["Night routine_Retinol 0.3%"]);
      expect((await rows("skincare_products")).find((x: any) => x.name === "Retinol 0.3%")?.details).toBe("Pea-sized amount");
    });
    it("deletes a routine with Undo", async () => {
      await c().$('button[aria-label="Options for Weekly mask"]').click();
      await menuItem("Delete routine").click();
      await btn(await topDialog(), "Delete").click();
      await expect(snackbarText()).toHaveText("Deleted Weekly mask");
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("skincare_routines")).some((r: any) => r.name === "Weekly mask"));
    });
  });

  describe("Hydration", () => {
    const c = () => card("Hydration");
    it("logs the chosen container and removes a log with Undo", async () => {
      const before = (await record()).waterIntakeMl;
      await c().$(`.//button[@role="radio"][.//span[normalize-space()="Shaker"]]`).click();
      await expect(btn(c(), "Log 600ml")).toBeExisting();
      await btn(c(), "Log 600ml").click();
      await browser.waitUntil(async () => (await record()).waterIntakeMl === before + 600);
      expect(await pref("default_container_id")).toBe("2");
      await c().$('button[aria-label^="Remove Shaker"]').click();
      await browser.waitUntil(async () => (await record()).waterIntakeMl === before);
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await record()).waterIntakeMl === before + 600);
    });
    it("sets the goal by hand or from weight", async () => {
      await c().$('button[aria-label="Edit daily goal"]').click();
      const d = await topDialog();
      if (await d.$(".switch-row input").isSelected()) await d.$(".switch-row input").click();
      await d.$("#w-goal").setValue("300");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#w-goal").setValue("2500");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await pref("water_daily_goal")) === "2500");
      await expect(c()).toHaveText(expect.stringContaining("Goal: 2500 ml"));
      // Past days keep the goal they had (stamped)
      expect((await record(dayOffset(-1))).waterGoalMl).toBe(1000);
      await c().$('button[aria-label="Edit daily goal"]').click();
      await (await topDialog()).$(".switch-row input").click();
      await btn(await topDialog(), "Save").click();
      await browser.waitUntil(async () => (await pref("water_daily_goal")) === "2300"); // 66 kg × 35 ml
    });
    it("adds a container that counts as less water", async () => {
      await btn(c(), "Edit Setup").click();
      const d = await topDialog();
      await btn(d, "+ Add container").click();
      const e = await topDialog();
      await e.$('input[aria-label="Name"]').setValue("Coffee");
      await e.$('button[aria-label="Coffee"]').click();
      await e.$("#c-vol").setValue("200");
      await e.$("#c-fac").setValue("3");
      await expect(btn(e, "Done")).toBeDisabled();
      await e.$("#c-fac").setValue("0,8");
      await btn(e, "Done").click();
      await btn(d, "Save").click();
      await expect(c().$(`.//button[@role="radio"][.//span[normalize-space()="Coffee ×0.8"]]`)).toHaveText(expect.stringContaining("160ml"));
    });
  });

  describe("Sleep", () => {
    const c = () => card("Sleep");
    it("logs, edits and removes with Undo; shows the week's average", async () => {
      await expect(c()).toHaveText(expect.stringContaining("How did you sleep last night?"));
      await btn(c(), "+ Log").click();
      const d = await topDialog();
      await d.$(`.//button[@role="radio" and normalize-space()="8"]`).click();
      await d.$('button[aria-label="5 of 5, Great"]').click();
      await btn(d, "Save").click();
      await expect(c().$(".hours")).toHaveText("8 h");
      await expect(c()).toHaveText(expect.stringContaining("Great"));
      // Yesterday 6.5 + today 8 → 7.3
      await expect(c()).toHaveText(expect.stringContaining("7-day average 7.3 h (2 nights logged)"));
      await btn(c(), "Edit").click();
      await (await topDialog()).$(`.//button[@role="radio" and normalize-space()="7.5"]`).click();
      await btn(await topDialog(), "Save").click();
      await expect(c().$(".hours")).toHaveText("7.5 h");
      await c().$('button[aria-label="Remove sleep log"]').click();
      await expect(c()).toHaveText(expect.stringContaining("How did you sleep last night?"));
      await $("div.snack button").click();
      await expect(c().$(".hours")).toHaveText("7.5 h");
      expect((await record()).sleepRating).toBe(5);
    });
  });
});
