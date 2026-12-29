import { $, $$, browser, call, card, checkRow, go, columnLayout, expectColumnsFilled, dayOffset, dialog, expect, expectChecked, linkedFixture, loadFixture, reload, resize, rows, snackbarText, today } from "../helpers";

const record = async () => (await rows("daily_records", { eq: { dateId: today() } }))[0];
const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const setClock = (d: Date | null) => browser.execute((ms) => (window as any).__loom.clock.set(ms), d ? d.getTime() : null);
/** Sets an <input> value the way typing would (works for date inputs too). */
/** Picks a day in the date picker the given button opens (moving month by month to it) */
const pickDay = async (opener: any, id: string, jalali = false) => {
  await opener.click();
  await browser.waitUntil(async () => (await $$("dialog[open]").length) >= 2);
  const p = (await $$("dialog[open]")).at(-1)!;
  if (jalali) await p.$(".//button[@role='radio'][normalize-space()='Jalali']").click();
  for (let i = 0; i < 14 && !(await p.$(`button[data-day="${id}"]`).isExisting()); i++) await p.$('button[aria-label="Next month"]').click();
  await p.$(`button[data-day="${id}"]`).click();
  await p.$(".//button[normalize-space()='Done']").click();
};
const setInput = async (el: any, value: string) =>
  browser.execute(
    (e: HTMLInputElement, v: string) => {
      e.value = v;
      e.dispatchEvent(new Event("input", { bubbles: true }));
      e.dispatchEvent(new Event("change", { bubbles: true }));
    },
    await el,
    value,
  );

describe("Home", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
  });
  // A failed step can leave a dialog open; close it so the next test starts clean
  afterEach(async () => {
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
  });

  describe("header", () => {
    before(() => loadFixture());
    after(() => setClock(null));

    it("greets by the time of day with the name", async () => {
      const at = (h: number) => {
        const d = new Date();
        d.setHours(h, 30, 0, 0);
        return d;
      };
      for (const [h, word] of [[8, "Morning"], [14, "Afternoon"], [20, "Evening"], [2, "Night"]] as const) {
        await setClock(at(h));
        await expect($("main header h1")).toHaveText(`Good ${word}, Arian`);
      }
    });

    it("shows today's date and a week strip starting on Saturday", async () => {
      await setClock(null);
      const label = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
      await expect($("main header p")).toHaveText(label);
      const days = await $$("ol.week li a");
      expect(days.length).toBe(7);
      expect(await days[0].getAttribute("aria-label")).toContain("Saturday");
      expect(await $$("ol.week li.today").length).toBe(1);
    });

    it("rings count today's habits", async () => {
      const todayLi = await $("ol.week li.today a");
      // Read + Gym scheduled today, none done yet
      expect(await todayLi.getAttribute("aria-label")).toContain("0 of 2 habits");
      await checkRow(card("Habits"), "Gym").click();
      await expect($("ol.week li.today a")).toHaveAttribute("aria-label", expect.stringContaining("1 of 2 habits"));
    });

    it("shows the Persian date with the Jalali calendar", async () => {
      await call("pref_set", { store: "prefs", key: "calendar_system", kind: "string", value: "Jalali" });
      await reload();
      const text = await $("main header p").getText();
      expect(text).toMatch(/[۰-۹]/);
      expect(text).toMatch(/فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند/);
      await call("pref_set", { store: "prefs", key: "calendar_system", kind: "string", value: "Gregorian" });
      await reload();
    });
  });

  describe("Today", () => {
    before(() => loadFixture());

    it("lists everything due today in the right parts of the day", async () => {
      const c = card("Today");
      await expect(c.$("header span")).toHaveText("0 of 8 done");
      for (const t of ["Vitamin D3", "Morning", "Night", "Gym", "Read 20 min", "Overdue report", "Due today task", "Weekly review"]) {
        await expect(checkRow(c, t)).toBeExisting();
      }
      for (const t of ["Zinc", "Paused", "Not today habit", "Archived habit", "Someday idea"]) {
        await expect(checkRow(c, t)).not.toBeExisting();
      }
      await expect(checkRow(c, "Overdue report").$(".sub")).toHaveText(expect.stringContaining("Overdue"));
      await expect(checkRow(c, "Due today task").$(".sub")).toHaveText("Due today");
      await expect(checkRow(c, "Read 20 min").$(".sub")).toHaveText("🔥 3");
    });

    it("ticks each kind of item and keeps it after a reload", async () => {
      const c = card("Today");
      for (const t of ["Read 20 min", "Vitamin D3", "Morning", "Due today task"]) {
        await checkRow(c, t).click();
        await expectChecked(checkRow(c, t), true);
      }
      await expect(c.$("header span")).toHaveText("4 of 8 done");
      await expect(checkRow(c, "Read 20 min").$(".sub")).toHaveText("🔥 4");
      const r = await record();
      expect(JSON.parse(r.completedSupplementsJson)).toContain("sup1");
      expect(JSON.parse(r.completedSkincareRoutinesJson)).toContain("Morning");
      expect(JSON.parse(r.completedSkincareStepsJson)).toEqual(["Morning_Cleanser", "Morning_Moisturizer", "Morning_Sunscreen"]);
      expect((await rows("habit_checks", { eq: { habitId: 1, dateId: today() } })).length).toBe(1);
      expect((await rows("tasks", { eq: { id: 2 } }))[0].isCompleted).toBe(true);
      await reload();
      await expect(card("Today").$("header span")).toHaveText("4 of 8 done");
    });

    it("offers Undo after finishing a task", async () => {
      await checkRow(card("Today"), "Overdue report").click();
      await expect(snackbarText()).toHaveText("“Overdue report” done");
      await $("div.snack button").click();
      await expectChecked(checkRow(card("Today"), "Overdue report"), false);
      expect((await rows("tasks", { eq: { id: 1 } }))[0].isCompleted).toBe(false);
    });

    it("unticks again (finished parts of the day fold up after a reload)", async () => {
      const morning = card("Today").$(`.//button[contains(@class,"slot")][.//span[normalize-space()="Morning"]]`);
      if ((await morning.getAttribute("aria-expanded")) === "false") await morning.click();
      await checkRow(card("Today"), "Vitamin D3").click();
      await expectChecked(checkRow(card("Today"), "Vitamin D3"), false);
      expect(JSON.parse((await record()).completedSupplementsJson)).not.toContain("sup1");
    });

    it("folds and unfolds a part of the day", async () => {
      const slot = card("Today").$(`.//button[contains(@class,"slot")][.//span[normalize-space()="Anytime"]]`);
      const open = (await slot.getAttribute("aria-expanded")) === "true";
      await slot.click();
      await expect(slot).toHaveAttribute("aria-expanded", String(!open));
      await slot.click();
      await expect(slot).toHaveAttribute("aria-expanded", String(open));
    });
  });

  describe("Habits card", () => {
    before(() => loadFixture());

    it("shows only today's habits with streaks", async () => {
      const c = card("Habits");
      await expect(checkRow(c, "Read 20 min")).toBeExisting();
      await expect(checkRow(c, "Gym")).toBeExisting();
      await expect(checkRow(c, "Not today habit")).not.toBeExisting();
      await expect(checkRow(c, "Read 20 min").$(".sub")).toHaveText("🔥 3 days");
      await expect(c.$(".summary")).toHaveText("0/2 done");
    });

    it("ticks and unticks, and Today agrees", async () => {
      const c = card("Habits");
      await checkRow(c, "Read 20 min").click();
      await expect(checkRow(c, "Read 20 min").$(".sub")).toHaveText("🔥 4 days");
      await expectChecked(checkRow(card("Today"), "Read 20 min"), true);
      await checkRow(c, "Read 20 min").click();
      await expect(checkRow(c, "Read 20 min").$(".sub")).toHaveText("🔥 3 days");
      expect((await rows("habit_checks", { eq: { habitId: 1, dateId: today() } })).length).toBe(0);
    });

    it("Manage opens the Habits page", async () => {
      await card("Habits").$("a=Manage").click();
      await expect($("main h1")).toHaveText("Habits");
      await $('nav a[href="/"]').click();
    });
  });

  describe("Hydration", () => {
    before(() => loadFixture());

    it("adds and removes drinks", async () => {
      const c = card("Hydration");
      await expect(c.$(".amount")).toHaveText("0.5 / 1 L");
      await btn(c, "+ 250ml").click();
      await expect(c.$(".amount")).toHaveText("0.75 / 1 L");
      await btn(c, "+ 250ml").click();
      await expect(c.$(".amount")).toHaveText("1 / 1 L");
      await expect(c.$("p.muted")).toHaveText("Goal reached 🎉");
      expect(JSON.parse((await record()).waterLogsJson).length).toBe(4);
      await c.$('button[aria-label="Remove last drink"]').click();
      await expect(c.$(".amount")).toHaveText("0.75 / 1 L");
    });

    it("never goes below zero", async () => {
      const c = card("Hydration");
      const remove = c.$('button[aria-label="Remove last drink"]');
      for (let i = 0; i < 3; i++) await remove.click();
      await expect(c.$(".amount")).toHaveText("0 / 1 L");
      await expect(remove).toBeDisabled();
      expect((await record()).waterIntakeMl).toBe(0);
    });
  });

  describe("Skincare", () => {
    before(() => loadFixture());

    it("steps start folded and the dropdown opens them (remembered)", async () => {
      const c = card("Skincare Routines");
      const fold = c.$('button[aria-label="Show steps of Morning"]');
      await expect(fold).toHaveAttribute("aria-expanded", "false");
      await expect(c.$(".steps")).not.toBeExisting();
      await fold.click();
      await expect(c.$('button[aria-label="Hide steps of Morning"]')).toHaveAttribute("aria-expanded", "true");
      await expect(c.$$(".steps .check-row")).toBeElementsArrayOfSize(3);
      await reload();
      await expect(card("Skincare Routines").$$(".steps .check-row")).toBeElementsArrayOfSize(3);
    });

    it("the routine tick works while folded", async () => {
      const c = card("Skincare Routines");
      await c.$('button[aria-label="Show steps of Night"]').waitForExist();
      await checkRow(c, "Night").click();
      await expect(checkRow(c, "Night").$(".sub")).toHaveText("2/2 steps");
      await checkRow(c, "Night").click();
      await expect(checkRow(c, "Night").$(".sub")).toHaveText("0/2 steps");
    });

    it("ticking a routine ticks every step", async () => {
      const c = card("Skincare Routines");
      await checkRow(c, "Morning").click();
      for (const step of ["Cleanser", "Moisturizer", "Sunscreen"]) {
        await expectChecked(c.$(`.//div[contains(@class,"routine")][.//span[normalize-space()="Morning"]]//div[contains(@class,"steps")]//button[.//span[normalize-space()="${step}"]]`), true);
      }
      await expect(checkRow(card("Today"), "Morning").$(".sub")).toHaveText("3/3 steps");
      await checkRow(c, "Morning").click();
      await expect(checkRow(card("Today"), "Morning").$(".sub")).toHaveText("0/3 steps");
    });

    after(async () => {
      // Fold everything again for the next tests
      await call("pref_set", { store: "laptop", key: "skincare_open", kind: "string", value: null });
    });

    it("one step leaves the routine partly done (old routine format too)", async () => {
      const c = card("Skincare Routines");
      await c.$('button[aria-label="Show steps of Night"]').click();
      const night = c.$(`.//div[contains(@class,"routine")][.//span[normalize-space()="Night"]]`);
      await night.$(`.//div[contains(@class,"steps")]//button[.//span[normalize-space()="Retinol"]]`).click();
      await expect(checkRow(c, "Night").$(".sub")).toHaveText("1/2 steps");
      await expectChecked(checkRow(c, "Night"), false);
      expect(JSON.parse((await record()).completedSkincareRoutinesJson)).toContain("Night");
    });
  });

  describe("Linked habits", () => {
    before(async () => {
      await loadFixture(linkedFixture());
      await call("pref_set", { store: "laptop", key: "skincare_open", kind: "string", value: '["Morning","Night"]' });
      await reload();
    });
    after(() => call("pref_set", { store: "laptop", key: "skincare_open", kind: "string", value: null }));
    const checked = async (habitId: number) => (await rows("habit_checks", { eq: { habitId, dateId: today() } })).length === 1;

    it("are marked as automatic", async () => {
      const row = checkRow(card("Today"), "3L Water Daily");
      await expect(row.$(".sub")).toHaveText("auto");
      await expect(row).toHaveAttribute("title", "Completes automatically when you reach your water goal");
    });

    it("water: ticks at the goal, unticks below it", async () => {
      const c = card("Hydration");
      await btn(c, "+ 250ml").click(); // 0.75 of 1 L
      await browser.pause(200);
      expect(await checked(5)).toBe(false);
      await btn(c, "+ 250ml").click(); // 1 L
      await browser.waitUntil(() => checked(5), { timeoutMsg: "water habit not ticked" });
      await expectChecked(checkRow(card("Today"), "3L Water Daily"), true);
      await c.$('button[aria-label="Remove last drink"]').click();
      await browser.waitUntil(async () => !(await checked(5)), { timeoutMsg: "water habit not unticked" });
    });

    it("a manual change sticks until the source changes", async () => {
      await checkRow(card("Today"), "3L Water Daily").click(); // tick by hand, below the goal
      await expectChecked(checkRow(card("Today"), "3L Water Daily"), true);
      await reload();
      await expectChecked(checkRow(card("Today"), "3L Water Daily"), true);
      await btn(card("Hydration"), "+ 250ml").click(); // reaches the goal: stays ticked
      await browser.pause(200);
      expect(await checked(5)).toBe(true);
    });

    it("skincare: ticks when every routine is done", async () => {
      const c = card("Skincare Routines");
      await checkRow(c, "Morning").click();
      await browser.pause(200);
      expect(await checked(6)).toBe(false);
      await checkRow(c, "Night").click();
      await browser.waitUntil(() => checked(6), { timeoutMsg: "skincare habit not ticked" });
      // Unticking one step unticks it again
      const night = c.$(`.//div[contains(@class,"routine")][.//span[normalize-space()="Night"]]`);
      await night.$(`.//div[contains(@class,"steps")]//button[.//span[normalize-space()="Retinol"]]`).click();
      await browser.waitUntil(async () => !(await checked(6)), { timeoutMsg: "skincare habit not unticked" });
    });

    it("supplements: ticks when all of today's are taken", async () => {
      await checkRow(card("Today"), "Vitamin D3").click(); // the only one due today
      await browser.waitUntil(() => checked(7), { timeoutMsg: "pills habit not ticked" });
      await checkRow(card("Today"), "Vitamin D3").click();
      await browser.waitUntil(async () => !(await checked(7)), { timeoutMsg: "pills habit not unticked" });
    });
  });

  describe("Nutrition", () => {
    before(() => loadFixture());

    it("shows totals against the targets", async () => {
      const c = card("Nutrition Log");
      await expect(c.$("b")).toHaveText("900 / 2,000 kcal");
      await expect(c).toHaveText(expect.stringContaining("1,100 kcal left"));
      await expect(c).toHaveText(expect.stringContaining("50g / 150g"));
    });

    it("logs a favourite food with comma decimals", async () => {
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      const d = dialog();
      await expect(d.$("p.muted.small")).toHaveText("Favourites and recent");
      const first = d.$$(".result .pick")[0];
      await expect(first).toHaveText(expect.stringContaining("Test Shake"));
      await first.click();
      const servings = d.$("#servings");
      await servings.setValue("0");
      await expect(d.$(".error-text")).toBeExisting();
      await expect(btn(d, "Log Food")).toBeDisabled();
      await servings.setValue("1,5");
      await expect(d.$(".preview")).toHaveText(expect.stringContaining("450 kcal"));
      await btn(d, "Log Food").click();
      await expect(card("Nutrition Log").$("b")).toHaveText("1,350 / 2,000 kcal");
      expect((await record()).protein).toBe(95);
    });

    it("searches built-in Persian foods and picks a serving", async () => {
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      const d = dialog();
      await d.$('input[placeholder="Search foods…"]').setValue("مرغ");
      await browser.waitUntil(async () => (await d.$$(".result").length) > 0, { timeoutMsg: "no Persian results" });
      await d.$$(".result .pick")[0].click();
      await expect(d.$("#servings")).toBeExisting();
      await btn(d, "Change").click();
      await btn(d, "Cancel").click();
    });

    it("finds English foods, one result per food, and keeps to English or Persian by the chips", async () => {
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      const d = dialog();
      const names = () => browser.execute(() => [...document.querySelectorAll("dialog[open] .result .pick span:first-child")].map((e) => e.textContent!.trim()));
      await d.$('input[placeholder="Search foods…"]').setValue("egg fried");
      await browser.waitUntil(async () => (await names()).some((n) => n.startsWith("Egg, whole, fried")), { timeoutMsg: "no English results" });
      const list = await names();
      expect(new Set(list).size).toBe(list.length);
      // Picking shows its servings
      await d.$$(".result .pick")[0].click();
      await expect(btn(d, "100 g")).toBeExisting();
      await btn(d, "Change").click();
      // فارسی: no English names; English: no Persian ones; remembered
      await btn(d, "فارسی").click();
      await d.$('input[placeholder="Search foods…"]').setValue("مرغ");
      await browser.waitUntil(async () => (await names()).length > 0 && (await names()).every((n) => /[\u0600-\u06FF]/.test(n)));
      await btn(d, "English").click();
      await browser.waitUntil(async () => (await names()).every((n) => !/[\u0600-\u06FF]/.test(n)));
      await browser.waitUntil(async () => (await call<any[]>("prefs_all", { store: "laptop" })).find((p) => p.key === "food_lang")?.value === "en");
      await btn(d, "All").click();
      await btn(d, "Cancel").click();
    });

    it("checks manual entries", async () => {
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      const d = dialog();
      await btn(d, "Manual").click();
      await expect(btn(d, "Add Macros")).toBeDisabled();
      await d.$('input[placeholder="Calories"]').setValue("abc");
      await expect(btn(d, "Add Macros")).toBeDisabled();
      await d.$('input[placeholder="Calories"]').setValue("800");
      await d.$('input[placeholder="Meal name (optional)"]').setValue("Big dinner");
      await btn(d, "Add Macros").click();
      // 1350 + 800 = 2150 > 2000: shown as over the target
      await expect(card("Nutrition Log").$("b")).toHaveText("2,150 / 2,000 kcal");
      await expect(card("Nutrition Log")).toHaveText(expect.stringContaining("150 kcal over"));
    });

    it("adds a new food to the pantry and finds it", async () => {
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      await btn(dialog(), "+ Add New Food to Pantry").click();
      const p = $$("dialog[open]")[1];
      await expect(btn(p, "Save")).toBeDisabled();
      await p.$('input[placeholder="Name"]').setValue("Greek Yogurt");
      await p.$('input[placeholder="Calories"]').setValue("120");
      await btn(p, "Save").click();
      await expect(dialog().$("strong")).toHaveText("Greek Yogurt");
      await btn(dialog(), "Cancel").click();
      expect((await call<any[]>("foods_search", { text: "greek", limit: 5 }))[0].name).toBe("Greek Yogurt");
    });

    it("stars a favourite", async () => {
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      const d = dialog();
      const star = d.$$(".result .icon-btn")[0];
      await expect(star).toHaveAttribute("aria-label", "Remove from favourites");
      await star.click();
      await browser.waitUntil(async () => !(await call<any[]>("prefs_all", { store: "prefs" })).find((p) => p.key === "favorite_foods")?.value.includes("Test Shake"));
      await btn(d, "Cancel").click();
    });

    it("changes servings of a logged meal, deletes it and undoes", async () => {
      const c = card("Nutrition Log");
      await c.$(`.//button[contains(@class,"meal")][.//span[normalize-space()="Oats"]]`).click();
      const d = dialog();
      await expect(d.$("h2")).toHaveText("Oats");
      await d.$("#meal-servings").setValue("2");
      await btn(d, "Save").click();
      await expect(c.$(`.//button[contains(@class,"meal")][.//span[contains(.,"Oats")]]`)).toHaveText(expect.stringContaining("800 kcal"));
      await c.$(`.//button[contains(@class,"meal")][.//span[contains(.,"Oats")]]`).click();
      await btn(dialog(), "Delete").click();
      await expect(snackbarText()).toHaveText("Removed Oats");
      await expect(c.$(`.//button[contains(@class,"meal")][.//span[contains(.,"Oats")]]`)).not.toBeExisting();
      await $("div.snack button").click();
      await expect(c.$(`.//button[contains(@class,"meal")][.//span[contains(.,"Oats")]]`)).toBeExisting();
    });

    it("shows all meals past five", async () => {
      for (let i = 0; i < 3; i++) {
        await btn(card("Nutrition Log"), "+ Log Meal").click();
        await btn(dialog(), "Manual").click();
        await dialog().$('input[placeholder="Calories"]').setValue("10");
        await btn(dialog(), "Add Macros").click();
      }
      const c = card("Nutrition Log");
      await expect(c.$$("button.meal")).toBeElementsArrayOfSize(5);
      await btn(c, "Show all 7").click();
      await expect(c.$$("button.meal")).toBeElementsArrayOfSize(7);
      await btn(c, "Show less").click();
    });
  });

  describe("Tasks", () => {
    before(() => loadFixture());
    const c = () => card("Tasks & Deadlines");
    const taskRow = (title: string) => c().$(`.//div[contains(@class,"task")][.//span[contains(@class,"title") and normalize-space()="${title}"]]`);

    it("lists open tasks by section and deadline, hiding old done ones", async () => {
      await expect(taskRow("Overdue report")).toBeExisting();
      await expect(taskRow("Someday idea")).toBeExisting();
      await expect(taskRow("Finished long ago")).not.toBeExisting();
      await expect(taskRow("Overdue report").$(".meta")).toHaveText(expect.stringContaining("Overdue"));
      await expect(taskRow("Someday idea").$(".meta")).toHaveText(expect.stringContaining("No Deadline"));
      await btn(c(), "Show completed (1)").click();
      await expect(taskRow("Finished long ago")).toBeExisting();
      await btn(c(), "Hide older completed").click();
    });

    it("quick-adds a task for today", async () => {
      const input = c().$('input[placeholder="Add a task for today…"]');
      await expect(c().$('button[aria-label="Add task for today"]')).toBeDisabled();
      await input.setValue("Buy milk");
      await browser.keys("Enter");
      await expect(taskRow("Buy milk")).toBeExisting();
      await expect(input).toHaveValue("");
      const t = (await rows("tasks", { eq: { title: "Buy milk" } }))[0];
      expect(t.targetDate).toBe(today());
      expect(t.sectionId).toBe(1);
    });

    it("creates a task with every field", async () => {
      await btn(c(), "+ Add Task").click();
      const d = dialog();
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$('input[placeholder="Title"]').setValue("Apply to TU Delft");
      await d.$('textarea[placeholder="Details (optional)"]').setValue("Motivation letter");
      await pickDay(d.$("#deadline"), dayOffset(10));
      await d.$("#section").click();
      await d.$(".//div[@role='listbox']//button[@role='option'][normalize-space()='Code']").click();
      await btn(d, "IN PROGRESS").click();
      await d.$(`.//button[contains(@class,"chip")][normalize-space()="5"]`).click();
      await btn(d, "University").click();
      await btn(d, "+ New tag").click();
      const tagDialog = $$("dialog[open]")[1];
      await tagDialog.$('input[placeholder="Tag name"]').setValue("Apply");
      await btn(tagDialog, "Create").click();
      const sub = d.$('input[placeholder="Add a subtask"]');
      await sub.setValue("CV");
      await browser.keys("Enter");
      await sub.setValue("Letter");
      await btn(d, "Add").click();
      await d.$(`.//div[contains(@class,"sub")][.//span[normalize-space()="CV"]]//button`).click();
      await d.$(`.//label[contains(@class,"repeat")]//input`).click();
      await d.$('select[aria-label="Repeat unit"]').selectByAttribute("value", "WEEKS");
      await btn(d, "Mon").click();
      await btn(d, "Wed").click();
      await btn(d, "Save").click();
      await expect(taskRow("Apply to TU Delft")).toBeExisting();
      const t = (await rows("tasks", { eq: { title: "Apply to TU Delft" } }))[0];
      expect(t).toMatchObject({
        description: "Motivation letter", targetDate: dayOffset(10), sectionId: 2, status: "IN PROGRESS", priority: 5,
        isRecurring: true, recurringInterval: "1 WEEKS 1,3",
      });
      expect(JSON.parse(t.tagsJson).sort()).toEqual(["Apply", "University"]);
      expect(JSON.parse(t.subtasksJson).map((s: any) => s.title)).toEqual(["Letter"]);
      // Its tags show on the list
      await expect(taskRow("Apply to TU Delft").$(".tags")).toHaveText(expect.stringContaining("University"));
      await expect(taskRow("Apply to TU Delft").$(".tags")).toHaveText(expect.stringContaining("Apply"));
    });

    it("picks a deadline in the Jalali calendar too", async () => {
      await taskRow("Apply to TU Delft").$("button.body").click();
      const d = dialog();
      await pickDay(d.$("#deadline"), dayOffset(20), true);
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await rows("tasks", { eq: { title: "Apply to TU Delft" } }))[0].targetDate === dayOffset(20));
    });

    it("renames and deletes a section from the editor's list (right-click)", async () => {
      await btn(c(), "+ Add Task").click();
      const d = dialog();
      await d.$("#section").click();
      const opt = (name: string) => d.$(`.//div[@role='listbox']//button[@role='option'][normalize-space()='${name}']`);
      await opt("Code").click({ button: "right" });
      await d.$(".//button[@role='menuitem'][normalize-space()='Rename']").click();
      const r = (await $$("dialog[open]")).at(-1)!;
      await r.$('input[aria-label="Section name"]').setValue("Coding");
      await r.$(".//button[normalize-space()='Save']").click();
      await browser.waitUntil(async () => (await rows("task_sections", { eq: { id: 2 } }))[0]?.name === "Coding");
      await d.$("#section").click();
      await opt("Coding").click({ button: "right" });
      await d.$(".//button[@role='menuitem'][normalize-space()='Delete']").click();
      const confirm = (await $$("dialog[open]")).at(-1)!;
      await confirm.$(".//button[normalize-space()='Delete']").click();
      await browser.waitUntil(async () => (await rows("task_sections", { eq: { id: 2 } })).length === 0);
      // Undo brings it back
      await $(".//div[contains(@class,'snack')]//button[normalize-space()='Undo']").click();
      await browser.waitUntil(async () => (await rows("task_sections", { eq: { id: 2 } })).length === 1);
      await btn(d, "Cancel").click();
      // Back as it was for the next tests
      const s = (await rows("task_sections", { eq: { id: 2 } }))[0];
      await call("db_upsert", { table: "task_sections", row: { ...s, name: "Code" } });
    });

    it("edits a task and clears its deadline", async () => {
      await taskRow("Someday idea").$("button.body").click();
      const d = dialog();
      await expect(d.$("h2")).toHaveText("Edit Task");
      const title = d.$('input[placeholder="Title"]');
      await title.setValue("Someday big idea");
      await pickDay(d.$("#deadline"), dayOffset(3));
      await btn(d, "Clear").click();
      await btn(d, "Save").click();
      await expect(taskRow("Someday big idea")).toBeExisting();
      expect((await rows("tasks", { eq: { id: 3 } }))[0]).toMatchObject({ title: "Someday big idea", targetDate: "" });
    });

    it("finishing a weekly task creates next week's", async () => {
      await taskRow("Weekly review").$('button[role="checkbox"]').click();
      const all = await rows("tasks", { eq: { title: "Weekly review" } });
      await browser.waitUntil(async () => (await rows("tasks", { eq: { title: "Weekly review" } })).length === 2);
      const next = (await rows("tasks", { eq: { title: "Weekly review" } })).find((t: any) => !t.isCompleted);
      expect(next.targetDate).toBe(dayOffset(7));
      expect(all.length).toBeGreaterThan(0);
    });

    it("cycles the status chip and ticks subtasks", async () => {
      const row = taskRow("Overdue report");
      await row.$("button.status").click();
      await expect(row.$("button.status")).toHaveText("IN PROGRESS");
      await row.$("button.status").click();
      await expect(row.$("button.status")).toHaveText("DONE");
      await expect(row).toHaveElementClass("done");
      await row.$("button.status").click();
      await expect(row.$("button.status")).toHaveText("TO DO");
      // Subtasks are folded until their count is clicked
      await taskRow("Due today task").$("button.subs-count").click();
      const sub = c().$(`.//div[contains(@class,"subs")]//label[.//span[normalize-space()="First step"]]//input`);
      await sub.click();
      await browser.waitUntil(async () => JSON.parse((await rows("tasks", { eq: { id: 2 } }))[0].subtasksJson)[0].isCompleted === true);
    });

    it("switches to the board, remembers it and moves cards", async () => {
      await c().$('button[aria-label="Show as board"]').click();
      await expect(c().$(".board")).toBeExisting();
      const kcard = c().$(`.//div[contains(@class,"kcard")][.//button[normalize-space()="Buy milk"]]`);
      await kcard.$('button[aria-label="Move forward"]').click();
      await browser.waitUntil(async () => (await rows("tasks", { eq: { title: "Buy milk" } }))[0].status === "IN PROGRESS");
      await reload();
      await expect(c().$(".board")).toBeExisting();
      await c().$('button[aria-label="Show as list"]').click();
      await expect(c().$(".board")).not.toBeExisting();
    });

    it("folds a section", async () => {
      const fold = c().$(`.//button[contains(@class,"fold")][.//span[normalize-space()="Uni"]]`);
      await fold.click();
      await expect(taskRow("Overdue report")).not.toBeExisting();
      await fold.click();
      await expect(taskRow("Overdue report")).toBeExisting();
    });

    it("deleting a section keeps its tasks under Unsectioned", async () => {
      await c().$('button[aria-label="Delete section Code"]').click();
      await btn(dialog(), "Delete").click();
      await expect(c().$(`.//button[contains(@class,"fold")][.//span[normalize-space()="Unsectioned"]]`)).toBeExisting();
      await expect(taskRow("Apply to TU Delft")).toBeExisting();
    });

    it("deletes a task after confirming, and Undo brings it back", async () => {
      await taskRow("Buy milk").$("button.body").click();
      await btn(dialog(), "Delete").click();
      await btn($$("dialog[open]")[1], "Delete").click();
      await expect(taskRow("Buy milk")).not.toBeExisting();
      await expect(snackbarText()).toHaveText("Deleted “Buy milk”");
      await $("div.snack button").click();
      await expect(taskRow("Buy milk")).toBeExisting();
    });
  });

  describe("Customize Home", () => {
    before(() => loadFixture());
    /** Card titles in the order they were placed (first card is always top-left) */
    const titles = async () => {
      const cards = await browser.execute(() =>
        [...document.querySelectorAll(".masonry section.card")].map((c) => {
          const r = c.getBoundingClientRect();
          return { t: c.querySelector("h2")?.textContent ?? "", x: r.left, y: r.top };
        }),
      );
      return cards.sort((a, b) => a.y - b.y || a.x - b.x).map((c) => c.t);
    };

    it("hides and shows a card", async () => {
      await $('button[aria-label="Customize Home"]').click();
      const box = dialog().$(`.//li[.//span[normalize-space()="Hydration"]]//input`);
      await box.click();
      await expect(card("Hydration")).not.toBeExisting();
      await box.click();
      await expect(card("Hydration")).toBeExisting();
    });

    it("reorders with the keyboard and keeps the order", async () => {
      await $('button[aria-label="Customize Home"]').click();
      const handle = dialog().$('button[aria-label^="Drag to reorder Tasks & Deadlines"]');
      for (let i = 0; i < 5; i++) {
        await handle.click();
        await browser.keys("ArrowUp");
      }
      await btn(dialog(), "Done").click();
      expect((await titles())[0]).toBe("Tasks & Deadlines");
      await reload();
      expect((await titles())[0]).toBe("Tasks & Deadlines");
    });

    it("reorders by dragging", async () => {
      await $('button[aria-label="Customize Home"]').click();
      // Drag Today's handle up past every row above it (real pointer down / move / up)
      const handle = await dialog().$('button[aria-label^="Drag to reorder Today"]');
      const top = await dialog().$("ul li").getLocation();
      const at = await handle.getLocation();
      await browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: handle })
        .down()
        .move({ duration: 400, x: Math.round(at.x + 10), y: Math.round(top.y - 20) })
        .up()
        .perform();
      await btn(dialog(), "Done").click();
      expect((await titles())[0]).toBe("Today");
    });
  });

  describe("layout", () => {
    before(() => loadFixture());
    after(() => resize(1280, 820));

    it("fills wide screens with more columns", async () => {
      // 1920 wide (a maximised window on a 1920x1080 monitor) gets 4 columns; a narrow window one
      for (const [w, cols] of [[1920, 4], [1280, 2], [700, 1]] as const) {
        await resize(w, 900);
        await expect($$(".masonry .col")).toBeElementsArrayOfSize(cols);
        // The columns reach the right edge: no empty band
        const gap = await browser.execute(() => {
          const m = document.querySelector(".masonry")!.getBoundingClientRect();
          const last = [...document.querySelectorAll(".masonry .col")].at(-1)!.getBoundingClientRect();
          return m.right - last.right;
        });
        expect(gap).toBeLessThan(2);
      }
    });

    it("stretches the columns to the bottom of the window, titles staying at the top", async () => {
      for (const [w, h] of [[1920, 1040], [1280, 820]] as const) {
        await resize(w, h);
        await browser.waitUntil(async () => (await columnLayout()).filled);
        await expectColumnsFilled();
      }
    });

    it("keeps the columns aligned, without moving cards, when a card grows", async () => {
      await resize(1920, 1040);
      const before = await expectColumnsFilled();
      const quick = card("Tasks & Deadlines").$('input[placeholder="Add a task for today…"]');
      for (const t of ["Grow one", "Grow two", "Grow three", "Grow four"]) {
        await quick.setValue(t);
        await browser.keys("Enter");
        await expect(card("Tasks & Deadlines")).toHaveText(expect.stringContaining(t));
      }
      const after = await expectColumnsFilled();
      expect(after.placement).toEqual(before.placement);
    });

    it("keeps natural heights in one column", async () => {
      await resize(700, 900);
      await browser.waitUntil(async () => (await $$(".masonry .col")).length === 1);
      expect((await columnLayout()).filled).toBe(false);
    });

    it("never scrolls sideways", async () => {
      for (const w of [700, 1280, 1920]) {
        await resize(w, 900);
        const overflow = await browser.execute(() => document.querySelector("main")!.scrollWidth - document.querySelector("main")!.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      }
    });
  });

  describe("day rollover", () => {
    before(() => loadFixture({ habitChecks: [] }));
    after(async () => {
      await setClock(null);
      await call("pref_set", { store: "prefs", key: "day_rollover_hour", kind: "int", value: "0" });
      await reload();
    });

    it("before the new-day hour, ticks count for yesterday", async () => {
      await call("pref_set", { store: "prefs", key: "day_rollover_hour", kind: "int", value: "4" });
      await reload();
      const d = new Date();
      d.setHours(2, 0, 0, 0);
      await setClock(d);
      await checkRow(card("Habits"), "Read 20 min").click();
      const y = dayOffset(-1);
      await browser.waitUntil(async () => (await rows("habit_checks", { eq: { habitId: 1, dateId: y } })).length === 1);
      expect((await rows("habit_checks", { eq: { habitId: 1, dateId: today() } })).length).toBe(0);
    });
  });

  describe("right-click menus", () => {
    before(() => loadFixture());
    const menu = (label: string) => $(`div[role="menu"][aria-label="${label}"]`);
    const taskRow = (title: string) => card("Tasks & Deadlines").$(`.//div[contains(@class,"task")][.//span[contains(@class,"title") and normalize-space()="${title}"]]`);

    it("a task offers its actions: status, delete with Undo", async () => {
      await taskRow("Someday idea").click({ button: "right" });
      await expect(menu("Task options")).toBeDisplayed();
      await expect(menu("Task options")).toHaveText(expect.stringContaining("Edit"));
      await btn(menu("Task options"), "Move to In progress").click();
      await browser.waitUntil(async () => (await rows("tasks", { eq: { title: "Someday idea" } }))[0].status === "IN PROGRESS");
      await taskRow("Someday idea").click({ button: "right" });
      await btn(menu("Task options"), "Delete").click();
      await browser.waitUntil(async () => !(await rows("tasks", { eq: { title: "Someday idea" } })).length);
      await $('.//div[contains(@class,"snack")]//button[normalize-space()="Undo"]').click();
      await browser.waitUntil(async () => (await rows("tasks", { eq: { title: "Someday idea" } })).length === 1);
    });

    it("a section can be renamed from its menu", async () => {
      const head = card("Tasks & Deadlines").$(".section-head");
      const name = (await head.$(".name").getText()).trim();
      await head.click({ button: "right" });
      await btn($(`div[role="menu"][aria-label="Section ${name}"]`), "Rename").click();
      await dialog().$('input[aria-label="Section name"]').setValue(`${name} 2`);
      await btn(dialog(), "Save").click();
      await browser.waitUntil(async () => (await rows("task_sections")).some((x: any) => x.name === `${name} 2`));
      await call("db_upsert", { table: "task_sections", row: { ...(await rows("task_sections")).find((x: any) => x.name === `${name} 2`), name } });
    });

    it("a habit on Home opens its editor on the Habits page; Esc closes the menu", async () => {
      await checkRow(card("Habits"), "Read 20 min").click({ button: "right" });
      await browser.keys("Escape");
      await expect(menu("Read 20 min options")).not.toBeDisplayed();
      await checkRow(card("Habits"), "Read 20 min").click({ button: "right" });
      await btn(menu("Read 20 min options"), "Edit").click();
      await browser.waitUntil(async () => (await browser.getUrl()).includes("/habits"));
      await expect(dialog()).toHaveText(expect.stringContaining("Edit Habit"));
      await expect(dialog().$("#h-name")).toHaveValue("Read 20 min");
      await btn(dialog(), "Cancel").click();
      await go("/");
    });
  });
});
