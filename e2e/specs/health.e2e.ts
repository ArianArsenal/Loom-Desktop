// Health, step 1: the page, Workouts (log, sets, rest, PRs, routines, library, trophy room) and Body & Goals.
import { $, $$, browser, call, card, columnLayout, dialog, expectColumnsFilled, expect, go, healthFixture, loadFixture, reload, resize, rows, snackbarText, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const pref = async (key: string) => (await call<any[]>("prefs_all", { store: "prefs" })).find((p) => p.key === key)?.value;
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const workouts = () => card("Workouts");
const exRow = (name: string) => workouts().$(`.//div[contains(@class,"exercise")][.//span[contains(@class,"name") and normalize-space()="${name}"]]`);
const topDialog = async () => (await $$("dialog[open]")).at(-1)!;

/** Picks an exercise in the open log dialog's picker. */
async function pickExercise(text: string, name: string, inputId = "ex-name") {
  const d = await topDialog();
  const input = d.$(`#${inputId}`);
  await input.click();
  await input.setValue(text);
  await d.$(`.//div[contains(@class,"suggestions")]//button[@role="option" and normalize-space()="${name}"]`).click();
}

describe("Health", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
    await loadFixture(healthFixture());
    await go("/health");
  });
  afterEach(closeDialogs);

  describe("page", () => {
    it("shows the cards in the phone's order", async () => {
      await expect($("main h1")).toHaveText("Health");
      for (const t of ["Workouts", "Body & Goals", "Trends & Streaks", "Fasting"]) await expect(card(t)).toBeExisting();
      // Every card is built now: none says "coming soon"
      expect(await $("main").getText()).not.toContain("Coming in the next update");
    });

    it("hides and reorders cards, and reads old hidden-card names", async () => {
      await $('button[aria-label="Customize Health"]').click();
      await dialog().$(`.//li[.//span[normalize-space()="Body & Goals"]]//input`).click();
      await expect(card("Body & Goals")).not.toBeExisting();
      await dialog().$(`.//li[.//span[normalize-space()="Body & Goals"]]//input`).click();
      await expect(card("Body & Goals")).toBeExisting();
      await closeDialogs();
      // The phone used to save hidden cards by title
      await call("pref_set", { store: "prefs", key: "hidden_health_cards", kind: "string", value: '["Bio Engine","Fasting Timer"]' });
      await reload();
      await go("/health");
      await expect(card("Body & Goals")).not.toBeExisting();
      await expect(card("Fasting")).not.toBeExisting();
      await call("pref_set", { store: "prefs", key: "hidden_health_cards", kind: "string", value: "[]" });
      await reload();
      await go("/health");
    });
  });

  describe("Workouts", () => {
    it("starts empty with a routine shortcut", async () => {
      await expect(workouts()).toHaveText(expect.stringContaining("No exercises logged today."));
      await expect(btn(workouts(), "Start a routine")).toBeExisting();
    });

    it("logs an exercise pre-filled from last time", async () => {
      await btn(workouts(), "+ Log").click();
      await pickExercise("ben", "Bench Press");
      const d = await topDialog();
      await expect(d.$("#ex-reps")).toHaveValue("5");
      await expect(d.$("#ex-weight")).toHaveValue("70");
      await expect(d).toHaveText(expect.stringContaining("PR 70 kg"));
      await d.$("#ex-weight").setValue("75");
      await btn(d, "Log").click();
      await expect(exRow("Bench Press")).toBeExisting();
      await expect(exRow("Bench Press").$(".muted")).toHaveText("0/3 sets · 5 reps @ 75 kg");
    });

    it("shows a bodyweight body-part filter and adds a new exercise to the library", async () => {
      await btn(workouts(), "+ Log").click();
      const d = await topDialog();
      await btn(d, "Other").click();
      await d.$("#ex-name").click();
      await expect(d.$(`.//button[@role="option" and normalize-space()="Neck Curl"]`)).toBeExisting();
      await expect(d.$(`.//button[@role="option" and normalize-space()="Bench Press"]`)).not.toBeExisting();
      await d.$("#ex-name").setValue("Farmer Carry");
      await d.$(`.//button[contains(@class,"add")]`).click();
      await browser.waitUntil(async () => (await rows("exercise_templates", { eq: { name: "Farmer Carry" } })).length === 1);
      const t = (await rows("exercise_templates", { eq: { name: "Farmer Carry" } }))[0];
      expect(t.category).toBe("Other");
    });

    it("ticks sets, starts the rest timer, and celebrates the PR and medal", async () => {
      await exRow("Bench Press").$("button.body").click();
      const set = (i: number) => exRow("Bench Press").$(`button[aria-label="Set ${i} done"]`);
      // The first finished set at 75 × 5 already beats 70 × 5: a PR, and 1RM 87.5 against the first
      // session's 70 is Gold (it was Silver)
      await set(1).click();
      await expect(snackbarText()).toHaveText(expect.stringContaining("🏅 New PR · Bench Press"));
      await expect(dialog().$("h2")).toHaveText("Gold unlocked!");
      await btn(dialog(), "Nice").click();
      await expect(workouts().$(".rest.running")).toBeExisting();
      await btn(workouts(), "Skip").click();
      await expect(workouts().$(".rest.running")).not.toBeExisting();
      await set(2).click();
      await set(3).click();
      // The last set of the workout ends the rest instead of starting one
      await expect(workouts().$(".rest.running")).not.toBeExisting();
      await expect(exRow("Bench Press").$(".pr")).toHaveText("New PR");
      expect((await rows("exercises", { eq: { dateId: today(), exerciseName: "Bench Press" } }))[0].isCompleted).toBe(true);
    });

    it("edits a set in place and adds or removes sets", async () => {
      const row = exRow("Bench Press");
      // Typed like a person: select, type, leave the field
      await row.$('input[aria-label="Reps, set 1"]').click();
      await browser.keys(["Control", "a"]);
      await browser.keys("6");
      await browser.keys("Tab");
      await browser.waitUntil(async () => JSON.parse((await rows("exercises", { eq: { dateId: today(), exerciseName: "Bench Press" } }))[0].setLogJson)[0].reps === 6);
      await btn(row, "Add set").click();
      await expect(row.$$(".set")).toBeElementsArrayOfSize(4);
      await btn(row, "Remove last").click();
      await expect(row.$$(".set")).toBeElementsArrayOfSize(3);
      // Garbage is refused and the old value comes back
      await row.$('input[aria-label="Weight, set 2"]').click();
      await browser.keys(["Control", "a"]);
      await browser.keys("abc");
      await browser.keys("Tab");
      await expect(row.$('input[aria-label="Weight, set 2"]')).toHaveValue("75");
    });

    it("logs a routine as one session, removes it and undoes", async () => {
      await btn(workouts(), "+ Log").click();
      const d = await topDialog();
      await btn(d, "Routines").click();
      await d.$("#routine-pick").selectByVisibleText("PPL – Push");
      await expect(d.$$(".entry")).toBeElementsArrayOfSize(2);
      await btn(d, "Log").click();
      const head = workouts().$(`.//div[contains(@class,"session-head")][.//span[normalize-space()="PPL – Push"]]`);
      await expect(head).toBeExisting();
      await expect(head.$(".muted")).toHaveText("0/2");
      await head.$('button[aria-label="Options for PPL – Push"]').click();
      await $(`.//div[@role="menu"]//button[normalize-space()="Remove today's logs"]`).click();
      await btn(dialog(), "Remove").click();
      await expect(head).not.toBeExisting();
      await $("div.snack button").click();
      await expect(head).toBeExisting();
    });

    it("builds, edits, reorders and deletes a routine (with Undo)", async () => {
      await btn(workouts(), "+ Log").click();
      const d = await topDialog();
      await btn(d, "Routines").click();
      await d.$('input[placeholder="Routine name (e.g. Push day)"]').setValue("Arms");
      // Not in the library (built-ins included): added as a new exercise
      await d.$("#builder-name").click();
      await d.$("#builder-name").setValue("Zottman Curl");
      await d.$(`.//button[contains(@class,"add")]`).click();
      await btn(d, "Add to routine").click();
      await pickExercise("push", "Push-ups", "builder-name");
      await btn(d, "Add to routine").click();
      await expect(d.$$(".entry")).toBeElementsArrayOfSize(2);
      await d.$('button[aria-label="Move Push-ups up"]').click();
      await expect((await d.$$(".entry .entry-name"))[0]).toHaveText("Push-ups");
      // Edit an entry
      await (await d.$$(".entry-body"))[1].click();
      const entry = await topDialog();
      await entry.$("#ex-sets").setValue("4");
      await btn(entry, "Save").click();
      await expect((await d.$$(".entry .muted"))[1]).toHaveText(expect.stringContaining("4 ×"));
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await rows("workout_presets")).some((p: any) => p.presetName === "Arms"));
      const arms = (await rows("workout_presets")).find((p: any) => p.presetName === "Arms");
      expect(arms.exercises.map((x: any) => x.name)).toEqual(["Push-ups", "Zottman Curl"]);
      expect(arms.exercises[1].sets).toBe(4);
      // Delete with Undo
      await btn(d, "Delete").click();
      await btn(await topDialog(), "Delete").click();
      await expect(snackbarText()).toHaveText("Deleted Arms");
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("workout_presets")).some((p: any) => p.presetName === "Arms"));
    });

    it("renames an exercise everywhere and changes its body part", async () => {
      await btn(workouts(), "+ Log").click();
      const d = await topDialog();
      await d.$("#ex-name").click();
      await d.$('button[aria-label="Edit Neck Curl"]').click();
      const e = await topDialog();
      await e.$('input[aria-label="Name"]').setValue("Neck Flexion");
      await btn(e, "Back").click();
      await btn(e, "Save").click();
      await browser.waitUntil(async () => (await rows("exercise_templates", { eq: { name: "Neck Flexion" } })).length === 1);
      expect((await rows("exercise_templates", { eq: { name: "Neck Flexion" } }))[0].category).toBe("Back");
      // Renaming Bench Press carries its history and routines along
      await d.$("#ex-name").setValue("Bench");
      await d.$('button[aria-label="Edit Bench Press"]').click();
      const e2 = await topDialog();
      await e2.$('input[aria-label="Name"]').setValue("Barbell Bench Press");
      await btn(e2, "Save").click();
      await browser.waitUntil(async () => (await rows("exercises", { eq: { exerciseName: "Barbell Bench Press" } })).length >= 3);
      expect((await rows("exercises", { eq: { exerciseName: "Bench Press" } })).length).toBe(0);
      const push = (await rows("workout_presets")).find((p: any) => p.presetName === "PPL – Push");
      expect(push.exercises[0].name).toBe("Barbell Bench Press");
    });

    it("deletes an exercise from its menu and undoes", async () => {
      await go("/health");
      const row = exRow("Lateral Raises");
      await row.$('button[aria-label="Options for Lateral Raises"]').click();
      await $(`.//div[@role="menu"]//button[normalize-space()="Delete"]`).click();
      await expect(row).not.toBeExisting();
      await $("div.snack button").click();
      await expect(exRow("Lateral Raises")).toBeExisting();
    });

    it("right-click on an exercise opens the same menu as its ⋮", async () => {
      const row = exRow("Lateral Raises");
      await row.$(".name").click({ button: "right" });
      const m = $(`.//div[@role="menu"][.//button[normalize-space()="Delete"]]`);
      await expect(m).toBeDisplayed();
      await btn(m, "Delete").click();
      await expect(row).not.toBeExisting();
      await $("div.snack button").click();
      await expect(exRow("Lateral Raises")).toBeExisting();
    });

    it("rest timer: length is remembered, and the end chimes", async () => {
      await browser.execute(() => (window as any).__loomRest.stop());
      await workouts().$('select[aria-label="Rest length"]').selectByAttribute("value", "120");
      await browser.waitUntil(async () => (await call<any[]>("prefs_all", { store: "laptop" })).some((p) => p.key === "rest_seconds" && p.value === "120"));
      await browser.execute(() => (window as any).__loomRest.start(1));
      await expect(workouts().$(".rest.running")).toBeExisting();
      await expect(workouts().$(".rest.finished")).toBeExisting();
      expect(await browser.execute(() => (window as any).__loomLastChime > 0)).toBe(true);
    });
  });

  describe("Trophy Room", () => {
    it("shows milestones and medals, locked ones on demand, details, and resets with Undo", async () => {
      await workouts().$('button[aria-label="Achievements"]').click();
      const panel = { $: (sel: string) => $("dialog.panel[open]").$(sel) };
      await expect(panel.$(".//h3[normalize-space()='Workouts']")).toBeExisting();
      await expect(panel.$(".//h3[normalize-space()='Chest']")).toBeExisting();
      await expect(panel.$(`.//button[contains(@class,"tile")][.//span[normalize-space()="Barbell Bench Press"]]`)).toBeExisting();
      await expect(panel.$(`.//button[contains(@class,"tile")][.//span[normalize-space()="Squat"]]`)).not.toBeExisting();
      await panel.$(".switch-row input").click();
      await expect(panel.$(`.//button[contains(@class,"tile") and contains(@class,"locked")][.//span[normalize-space()="Squat"]]`)).toBeExisting();
      expect(await pref("achievements_show_locked")).toBe("true");
      await panel.$(`.//button[contains(@class,"tile")][.//span[normalize-space()="Barbell Bench Press"]]`).click();
      const d = await topDialog();
      await expect(d.$$(".rung")).toBeElementsArrayOfSize(5);
      await expect(d.$("polyline")).toBeExisting();
      await btn(d, "Close").click();
      await panel.$('button[aria-label="Achievement options"]').click();
      await $(`.//div[@role="menu"]//button[normalize-space()="Reset achievements"]`).click();
      await btn(await topDialog(), "Reset").click();
      await browser.waitUntil(async () => (await pref("achievements_since")) === today());
      await $("div.snack button").click();
      await browser.waitUntil(async () => !(await pref("achievements_since")));
    });
  });

  describe("Body & Goals", () => {
    const body = () => card("Body & Goals");

    it("shows the profile, phase and the phone's targets", async () => {
      await go("/health");
      await expect(body()).toHaveText(expect.stringContaining("Build Muscle"));
      await expect(body()).toHaveText(expect.stringContaining("Week 2 of 12"));
      await expect(body()).toHaveText(expect.stringContaining("66 kg · 173 cm · 22 yrs"));
      await expect(body()).toHaveText(expect.stringContaining("BMI 22.1 · Healthy"));
      await expect(body().$(".badges")).toHaveText(expect.stringContaining("3122"));
    });

    it("logging a weight updates the profile, targets and Home", async () => {
      await btn(body(), "Log today's weight").click();
      const d = await topDialog();
      await d.$('input[aria-label="Weight in kg"]').setValue("5");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$('input[aria-label="Weight in kg"]').setValue("66");
      await btn(d, "+1").click();
      await expect(d.$('input[aria-label="Weight in kg"]')).toHaveValue("67");
      await btn(d, "Save").click();
      await expect(body()).toHaveText(expect.stringContaining("Today 67 kg"));
      await expect(body()).toHaveText(expect.stringContaining("+2 kg since the start of this phase"));
      // 67 kg: BMR 1646.25 × 1.725 + 300 = 3139; protein 147, fats 53, carbs 518
      await expect(body().$(".badges")).toHaveText(expect.stringContaining("3139"));
      expect(await pref("target_protein")).toBe("147");
      await go("/");
      await expect(card("Nutrition Log").$("b")).toHaveText(expect.stringContaining("/ 3,139 kcal"));
      await go("/health");
      await body().$('button[aria-label="Remove today\'s weight"]').click();
      await expect(btn(body(), "Log today's weight")).toBeExisting();
      await $("div.snack button").click();
      await expect(body()).toHaveText(expect.stringContaining("Today 67 kg"));
    });

    it("checks the profile form and starts a new phase when the goal changes", async () => {
      await btn(body(), "Edit").click();
      const d = await topDialog();
      await d.$("#b-a").setValue("5");
      await expect(d.$(".error-text")).toHaveText("Age: 10–100");
      await expect(btn(d, "Save")).toBeDisabled();
      await d.$("#b-a").setValue("22");
      await btn(d, "Lose Weight").click();
      await expect(d).toHaveText(expect.stringContaining("Saving starts a new phase from today."));
      await d.$(`.//label[contains(@class,"toggle")]//input`).click();
      await btn(d, "Save").click();
      await expect(body()).toHaveText(expect.stringContaining("Lose Weight"));
      await expect(body()).toHaveText(expect.stringContaining("Week 1 of 12"));
      const cals = Number(await pref("target_calories"));
      expect(cals).toBe(2339); // 3139 − 300 − 500
      // Calorie cycling: train days +10 %, rest days −10 %
      await btn(body(), "Train day").click();
      await expect(body().$(".badges")).toHaveText(expect.stringContaining(String(cals + Math.round(cals * 0.1))));
      await btn(body(), "Rest day").click();
      await expect(body().$(".badges")).toHaveText(expect.stringContaining(String(cals - Math.round(cals * 0.1))));
    });
  });

  describe("layout", () => {
    after(() => resize(1280, 820));
    it("stretches the columns to the bottom of the window, titles staying at the top", async () => {
      for (const [w, h] of [[1920, 1040], [1280, 820]] as const) {
        await resize(w, h);
        await browser.waitUntil(async () => (await columnLayout()).filled);
        await expectColumnsFilled();
      }
    });
    it("keeps natural heights in one column", async () => {
      await resize(700, 900);
      await browser.waitUntil(async () => (await $$(".masonry .col")).length === 1);
      expect((await columnLayout()).filled).toBe(false);
    });
  });
});
