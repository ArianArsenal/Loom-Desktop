// The Habits page: week score, streaks and history, add / edit / link / reorder / archive / delete.
import { $, $$, browser, call, card, dayOffset, expect, fixture, go, loadFixture, resize, rows, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => (await $$("dialog[open]")).at(-1)!;
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const habitCard = (name: string) => $(`section.card[aria-label="${name}"]`);
const menu = async (name: string, item: string) => {
  await $(`button[aria-label="Options for ${name}"]`).click();
  await $(`.//div[@role="menu"]//button[normalize-space()="${item}"]`).click();
};
const links = async () => JSON.parse((await call<any[]>("prefs_all", { store: "prefs" })).find((p) => p.key === "habit_links")?.value ?? "{}");
const order = async () => (await $$("div.grid section.card b")).map((b) => b.getText());

describe("Habits page", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 860);
    const f = fixture();
    // Today's water already meets the 1000 ml goal (for the link test)
    await loadFixture({ dailyRecords: [{ ...f.dailyRecords[0], waterIntakeMl: 1000, waterLogsJson: "[]" }] });
    await go("/");
    await card("Habits").$(`.//a[normalize-space()="Manage"]`).click();
    await $(`//main//h1[normalize-space()="Habits"]`).waitForExist();
  });
  afterEach(closeDialogs);

  it("lists active habits with their streak, week score and 12-week history", async () => {
    await expect($$("div.grid section.card")).toBeElementsArrayOfSize(3);
    await expect(habitCard("Read 20 min")).toHaveText(expect.stringContaining("🔥 3 day streak · best 3"));
    await expect(habitCard("Gym")).toHaveText(expect.stringContaining("Body · Afternoon"));
    await expect($("p.week")).toHaveText(expect.stringMatching(/^This week: \d+ of \d+ done \(\d+%\)$/));
    const cells = await habitCard("Read 20 min").$$(".cell:not(.blank)");
    expect(cells.length).toBe(84);
    expect(await habitCard("Read 20 min").$$(".cell.done").length).toBe(3);
  });

  it("adds a habit with days and a link, and it shows on Home", async () => {
    await btn($("main"), "New habit").click();
    const d = await topDialog();
    await expect(btn(d, "Save")).toBeDisabled();
    await d.$("#h-name").setValue("Drink water");
    // The icon: emojis found by name
    await d.$("#h-emoji").click();
    const e = await topDialog();
    await e.$('input[aria-label="Search icons"]').setValue("droplet");
    await e.$('button[aria-label="Emoji 💧"]').click();
    await expect(d.$("#h-emoji")).toHaveText("💧");
    await btn(d, "Body").click();
    await btn(d, "Morning").click();
    await btn(d, "Water goal reached").click();
    await expect(d).toHaveText(expect.stringContaining("Ticks itself when you reach your water goal"));
    await btn(d, "Save").click();
    await expect(habitCard("Drink water")).toHaveText(expect.stringContaining("🔗 Ticks itself when you reach your water goal"));
    const h = (await rows("habits")).find((x) => x.name === "Drink water");
    expect([h.emoji, h.area, h.timeOfDay, h.daysOfWeek, h.orderIndex]).toEqual(["💧", "Body", "Morning", "", 4]);
    expect((await links())[String(h.id)]).toBe("water");
    // The goal is already met today, so linking ticked it right away
    await browser.waitUntil(async () => (await rows("habit_checks", { eq: { habitId: h.id, dateId: today() } })).length === 1);
    await go("/");
    await expect(card("Habits")).toHaveText(expect.stringContaining("Drink water"));
    await card("Habits").$(`.//a[normalize-space()="Manage"]`).click();
  });

  it("edits a habit: days from the week start, and unlinking", async () => {
    await habitCard("Drink water").$('button[aria-label="Edit Drink water"]').click();
    const d = await topDialog();
    const days = await d.$$(".chips")[2].$$("button");
    expect(await days[0].getText()).toBe("Sat");
    await btn(d, "Mon").click();
    await btn(d, "Sat").click();
    await btn(d, "Never (tick by hand)").click();
    await d.$("#h-name").setValue("Water");
    await btn(d, "Save").click();
    await expect(habitCard("Water")).toHaveText(expect.stringContaining("Sat Mon"));
    const h = (await rows("habits")).find((x) => x.name === "Water");
    expect(h.daysOfWeek).toBe("SAT,MON");
    expect((await links())[String(h.id)]).toBeUndefined();
  });

  it("moves habits up and down", async () => {
    expect((await order())[0]).toBe("Read 20 min");
    await menu("Gym", "Move up");
    await browser.waitUntil(async () => (await order())[0] === "Gym");
    await menu("Gym", "Move down");
    await browser.waitUntil(async () => (await order())[0] === "Read 20 min");
  });

  it("archives, restores and deletes a habit with its history", async () => {
    await menu("Read 20 min", "Archive");
    await expect(habitCard("Read 20 min")).not.toBeExisting();
    await btn($("main"), "Show archived (2)").click();
    await btn($('section[aria-label="Read 20 min (archived)"]'), "Restore").click();
    await expect(habitCard("Read 20 min")).toBeExisting();
    await btn($('section[aria-label="Archived habit (archived)"]'), "Delete").click();
    const d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("all its history and streaks will be deleted"));
    await btn(d, "Delete").click();
    await browser.waitUntil(async () => !(await rows("habits")).some((x) => x.name === "Archived habit"));
    await expect($("main")).not.toHaveText(expect.stringContaining("Show archived"));
    // Deleting a habit takes its ticks with it
    await menu("Read 20 min", "Archive");
    // The archived list stays open
    await expect(btn($("main"), "Hide archived (1)")).toBeExisting();
    await btn($('section[aria-label="Read 20 min (archived)"]'), "Delete").click();
    await btn(await topDialog(), "Delete").click();
    await browser.waitUntil(async () => (await rows("habit_checks", { eq: { habitId: 1 } })).length === 0);
    expect(dayOffset(0)).toBe(today());
  });
  it("picks a doodle or an icon from the pack for a habit, searched, in any colour", async () => {
    await btn($("main"), "New habit").click();
    const d = await topDialog();
    await d.$("#h-name").setValue("Run");
    await d.$("#h-emoji").click();
    let p = await topDialog();
    // Icons: the whole pack, searchable
    await btn(p, "Icons").click();
    await p.$('input[aria-label="Search icons"]').setValue("run fast");
    await p.$('div[aria-label="Icons"] button[aria-label="run fast"]').click();
    await expect(d.$("#h-emoji svg path")).toBeExisting();
    // A colour recolours the chosen icon straight away
    await d.$("#h-emoji").click();
    p = await topDialog();
    await expect(btn(p, "Icons")).toHaveAttribute("aria-selected", "true");
    // The icon in use is shown, and a colour only recolours it
    await expect(p.$('div[aria-label="Current icon"] svg path')).toBeExisting();
    await p.$('button[aria-label="Colour #1E88E5"]').click();
    await expect(p.$('div[aria-label="Current icon"] svg')).toHaveAttribute("style", expect.stringMatching(/1E88E5|30, 136, 229/i));
    await btn(p, "Done").click();
    await btn(d, "Save").click();
    await browser.waitUntil(async () => (await rows("habits")).find((x) => x.name === "Run")?.emoji === "mdi:run-fast|#1E88E5");
    await expect(habitCard("Run").$("svg path")).toBeExisting();
    // Doodles too
    await menu("Run", "Edit");
    const d2 = await topDialog();
    await d2.$("#h-emoji").click();
    p = await topDialog();
    await btn(p, "Doodles").click();
    await p.$('input[aria-label="Search icons"]').setValue("sun");
    await p.$$('div[aria-label="Doodles"] button')[0].click();
    await btn(d2, "Save").click();
    await browser.waitUntil(async () => /^sun\w*\|#1E88E5$/.test((await rows("habits")).find((x) => x.name === "Run")?.emoji ?? ""));
    await menu("Run", "Delete");
    await btn(await topDialog(), "Delete").click();
  });
  it("right-click on a habit card opens its menu", async () => {
    const first = (await $$("div.grid section.card b"))[0];
    const name = await first.getText();
    await habitCard(name).$("b").click({ button: "right" });
    const m = $(`.//div[@role="menu"][.//button[normalize-space()="Archive"]]`);
    await expect(m).toBeDisplayed();
    await expect(m).toHaveText(expect.stringContaining("Delete"));
    await browser.keys("Escape");
    await expect(m).not.toBeExisting();
  });
  it("deletes a habit straight from its menu, without archiving first", async () => {
    await btn($("main"), "New habit").click();
    const n = await topDialog();
    await n.$("#h-name").setValue("Short lived");
    await btn(n, "Save").click();
    await expect(habitCard("Short lived")).toBeExisting();
    await menu("Short lived", "Delete");
    const d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("all its history and streaks will be deleted"));
    await btn(d, "Delete").click();
    await browser.waitUntil(async () => !(await rows("habits")).some((x) => x.name === "Short lived"));
    await expect(habitCard("Short lived")).not.toBeExisting();
  });
});
