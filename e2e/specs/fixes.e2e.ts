// Fixes from the laptop audit (batch 2: wrong results and lost data), checked in the real app.
import { $, $$, browser, call, card, dialog, expect, go, loadFixture, reload, resize, rows, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => (await $$("dialog[open]")).at(-1)!;
const pref = async (key: string, store = "prefs") => (await call<any[]>("prefs_all", { store })).find((p) => p.key === key)?.value;
const record = async () => (await rows("daily_records", { eq: { dateId: today() } }))[0];

describe("Audit fixes", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
  });
  afterEach(async () => {
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
  });

  describe("tasks", () => {
    before(() => loadFixture());
    const tasksCard = () => card("Tasks & Deadlines");
    const taskRow = (title: string) => tasksCard().$(`.//div[contains(@class,"task")][.//span[contains(@class,"title") and normalize-space()="${title}"]]`);
    const weekly = () => rows("tasks", { eq: { title: "Weekly review" } });

    it("Undo after finishing a recurring task leaves no extra copy", async () => {
      await go("/");
      await taskRow("Weekly review").$('button[role="checkbox"]').click();
      await browser.waitUntil(async () => (await weekly()).length === 2);
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await weekly()).length === 1);
      const [t] = await weekly();
      expect([t.isCompleted, t.isRecurring, t.targetDate]).toEqual([false, true, today()]);
    });

    it("Mark not done brings the repeating back and takes the next copy away", async () => {
      await taskRow("Weekly review").$('button[role="checkbox"]').click();
      await browser.waitUntil(async () => (await weekly()).length === 2);
      await browser.pause(300);
      const done = (await weekly()).find((t: any) => t.isCompleted);
      await tasksCard().$(`.//div[contains(@class,"task") and contains(@class,"done")][.//span[normalize-space()="Weekly review"]]//button[@role="checkbox"]`).click();
      await browser.waitUntil(async () => (await weekly()).length === 1);
      const [t] = await weekly();
      expect([t.id, t.isCompleted, t.isRecurring]).toEqual([done.id, false, true]);
    });
  });

  describe("meals and water", () => {
    before(() => loadFixture());

    it("reads 1,000 kcal as a thousand and refuses junk and huge numbers", async () => {
      await go("/");
      await btn(card("Nutrition Log"), "+ Log Meal").click();
      const d = dialog();
      await btn(d, "Manual").click();
      const cal = d.$('input[placeholder="Calories"]');
      await cal.setValue("12abc");
      await expect(btn(d, "Add Macros")).toBeDisabled();
      await cal.setValue("99999999");
      await expect(btn(d, "Add Macros")).toBeDisabled();
      await expect(d).toHaveText(expect.stringContaining("up to 20,000 kcal"));
      await cal.setValue("1,000");
      const before = (await record()).calories;
      await btn(d, "Add Macros").click();
      await browser.waitUntil(async () => (await record()).calories === before + 1000);
    });

    it("keeps a hand-set water goal when the dialog is saved untouched", async () => {
      await call("pref_set", { store: "prefs", key: "water_daily_goal", kind: "int", value: "1000" });
      await call("pref_set", { store: "prefs", key: "auto_water_goal", kind: "bool", value: null });
      await browser.execute(() => location.reload());
      await $("nav").waitForExist({ timeout: 10_000 });
      await go("/health");
      const c = () => card("Hydration");
      await c().$('button[aria-label="Edit daily goal"]').waitForExist({ timeout: 10_000 });
      await c().$('button[aria-label="Edit daily goal"]').click();
      await btn(await topDialog(), "Save").click();
      await browser.pause(600);
      expect(await pref("water_daily_goal")).toBe("1000");
    });

    it("Home's + logs the chosen container, counted the same as on Health", async () => {
      const coffee = { id: "cf", name: "Coffee", iconEmoji: "Coffee", volumeMl: 200, hydrationFactor: 0.8 };
      await call("pref_set", { store: "prefs", key: "custom_water_containers", kind: "string", value: JSON.stringify([coffee]) });
      await call("pref_set", { store: "prefs", key: "default_container_id", kind: "string", value: "cf" });
      await go("/");
      await browser.execute(() => location.reload());
      const plus = card("Hydration").$(".//button[contains(normalize-space(),'+ 160ml')]");
      await plus.waitForExist({ timeout: 10_000 });
      const before = (await record()).waterIntakeMl;
      await plus.click();
      await browser.waitUntil(async () => (await record()).waterIntakeMl === before + 160);
      const last = JSON.parse((await record()).waterLogsJson).at(-1);
      expect([last.containerName, last.hydrationFactor]).toEqual(["Coffee", 0.8]);
    });

    it("finds Persian foods typed with Arabic-keyboard letters or a half-space", async () => {
      const ids = async (q: string) => (await call<any[]>("foods_search", { text: q, limit: 30, lang: "all" })).map((f) => f.id);
      expect((await ids("كباب")).length).toBeGreaterThan(0);
      expect(await ids("كباب")).toEqual(await ids("کباب"));
      expect(await ids("قورمه\u200cسبزی")).toEqual(await ids("قورمه سبزی"));
    });
  });

  describe("Spaces and Diary polish (batch 3)", () => {
    const pageCard = () => $('section[aria-label="Space"]');
    const blocks = (id: string) => call<any[]>("space_blocks_get", { spaceId: id });
    const makeSpace = async (id: string, title: string, content: any[], extra: Record<string, any> = {}) => {
      await call("db_upsert", { table: "notion_spaces", row: { id, title, icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, ...extra } });
      await call("space_blocks_set", { spaceId: id, blocks: content });
    };
    const openSpace = async (id: string) => {
      await browser.executeAsync((h: string, done: () => void) => (window as any).__loom.goto(h).then(done), `/spaces?id=${id}`);
      await pageCard().waitForExist({ timeout: 10_000 });
    };
    before(async () => {
      await loadFixture();
      await makeSpace("MD", "Shortcuts", [{ id: "m1", type: "TEXT", content: "", children: [] }]);
      await makeSpace("FA", "فارسی", [{ id: "f1", type: "BULLET", content: "سلام دنیا", children: [] }, { id: "f2", type: "TODO", content: "خرید نان", children: [] }]);
      await makeSpace("SR", "Notes", [{ id: "s1", type: "TEXT", content: "space 59 lorem ipsum dolor", children: [] }]);
      await makeSpace("TR", "Old plans", [{ id: "t1", type: "TEXT", content: "kept in the trash", children: [] }], { isDeleted: true, deletedAt: Date.now() });
    });

    it("turns Markdown typed at the start of a line into that block", async () => {
      await openSpace("MD");
      const l = pageCard().$('[data-block-text="m1"]');
      await l.click();
      await browser.keys("## ");
      await browser.waitUntil(async () => (await blocks("MD"))[0].type === "HEADING_2");
      await browser.keys("Plan");
      await browser.waitUntil(async () => (await blocks("MD"))[0].content === "Plan");
    });

    it("puts a Persian bullet and to-do box on the right", async () => {
      await openSpace("FA");
      const side = await browser.execute(() => {
        const row = document.querySelector('[data-block-text="f2"]')!.closest(".text-block") as HTMLElement;
        const box = row.querySelector("input.tick")!.getBoundingClientRect();
        const text = row.querySelector("[data-block-text]")!.getBoundingClientRect();
        return [row.dir, box.left > text.left];
      });
      expect(side).toEqual(["rtl", true]);
    });

    it("hides the spaces list, and shows it again from the button over the cover", async () => {
      await openSpace("SR");
      await $('button[aria-label="Hide the spaces list"]').click();
      await expect($('section[aria-label="Spaces list"]')).not.toBeExisting();
      const show = pageCard().$("button.show-list");
      const pos = await browser.execute(() => {
        const b = document.querySelector("button.show-list")!.getBoundingClientRect();
        const p = document.querySelector('section[aria-label="Space"]')!.getBoundingClientRect();
        return [b.left - p.left, b.top - p.top];
      });
      expect(pos[0]).toBeLessThan(30);
      expect(pos[1]).toBeLessThan(30);
      await show.click();
      await expect($('section[aria-label="Spaces list"]')).toBeExisting();
    });

    it("with no space open and the list hidden, the list comes back from the corner button or the middle one", async () => {
      await openSpace("SR");
      await $('button[aria-label="Hide the spaces list"]').click();
      await go("/spaces");
      const empty = $('section[aria-label="No space open"]');
      await empty.$('button.show-list').click();
      await expect($('section[aria-label="Spaces list"]')).toBeExisting();
      await $('button[aria-label="Hide the spaces list"]').click();
      await btn(empty, "Show the spaces list").click();
      await expect($('section[aria-label="Spaces list"]')).toBeExisting();
    });

    it("drag-picks from the last line up to the first, scrolling the page on the way", async () => {
      const lines = Array.from({ length: 80 }, (_, i) => ({ id: `L${i}`, type: "TEXT", content: `Line ${i + 1}`, children: [] }));
      await makeSpace("LONG", "Long page", lines);
      await reload();
      await openSpace("LONG");
      const page = pageCard();
      await browser.execute(() => {
        const p = document.querySelector('section[aria-label="Space"]')!;
        p.scrollTop = p.scrollHeight;
      });
      await browser.pause(300);
      const last = page.$('[data-block-text="L79"]');
      const top = await browser.execute(() => document.querySelector('section[aria-label="Space"]')!.getBoundingClientRect().top);
      const r = await browser.execute((e: HTMLElement) => e.getBoundingClientRect().toJSON(), await last);
      await browser
        .action("pointer")
        .move({ x: Math.round(r.left + 20), y: Math.round(r.top + r.height / 2) })
        .down()
        .move({ x: Math.round(r.left + 20), y: Math.round(r.top - 40), duration: 100 })
        .move({ x: Math.round(r.left + 20), y: Math.round(top + 10), duration: 200 })
        .pause(4000)
        .up()
        .perform();
      const picked = await browser.execute(() => (window as any).__loomEditor.selected.length);
      expect(picked).toBe(80);
      await browser.keys("Escape");
    });

    it("finds a space by words in any order", async () => {
      const search = $('input[aria-label="Search spaces"]');
      await search.setValue("lorem ipsum 59");
      await browser.waitUntil(async () => (await $$('nav[aria-label="Spaces"] a').length) === 1);
      await expect($('nav[aria-label="Spaces"] a')).toHaveText(expect.stringContaining("Notes"));
      await search.setValue("");
    });

    it("keeps Undo after switching to another space and back", async () => {
      await openSpace("SR");
      const l = pageCard().$('[data-block-text="s1"]');
      await l.click();
      await browser.keys(["End", " more"]);
      await browser.waitUntil(async () => (await blocks("SR"))[0].content.endsWith(" more"));
      await browser.pause(500);
      await openSpace("MD");
      await openSpace("SR");
      await expect(pageCard().$('button[aria-label="Undo"]')).toBeEnabled();
      await pageCard().$('button[aria-label="Undo"]').click();
      await browser.waitUntil(async () => (await blocks("SR"))[0].content === "space 59 lorem ipsum dolor");
    });

    it("opens a space in the trash read-only, with Restore", async () => {
      await $(".//button[contains(@class,'trash-toggle')][.//span[normalize-space()='Trash']]").click();
      await $(".//div[@aria-label='Trash']//a[normalize-space()='Old plans']").click();
      await expect(pageCard().$(".trash-banner")).toBeExisting();
      await expect(pageCard().$('[data-block-text="t1"]')).toHaveAttribute("contenteditable", "false");
      await pageCard().$(".//div[contains(@class,'trash-banner')]//button[normalize-space()='Restore']").click();
      await expect(pageCard().$(".trash-banner")).not.toBeExisting();
      await expect(pageCard().$('[data-block-text="t1"]')).toHaveAttribute("contenteditable", "plaintext-only");
    });

    it("finds icons by Persian words", async () => {
      await pageCard().$('button[aria-label="Change icon"]').click();
      const d = await topDialog();
      await d.$(".//button[normalize-space()='Icons']").click();
      await d.$('input[aria-label="Search icons"]').setValue("کتاب");
      await browser.waitUntil(async () => (await d.$$("button[aria-label*='book' i], button[title*='book' i]").length) > 0, { timeout: 8000 });
    });

    it("Diary keeps its tag row at 1024×640", async () => {
      await resize(1024, 640);
      await go("/diary");
      await $('section[aria-label="No entry open"]').$(".//button").click();
      await $('section[aria-label="Entry"] .top-row').waitForExist();
      const h = await browser.execute(() => (document.querySelector('section[aria-label="Entry"] .top-row') as HTMLElement).getBoundingClientRect().height);
      expect(h).toBeGreaterThan(28);
      await resize(1280, 820);
    });
  });

  describe("Home, Calendar and Tasks (batch 4)", () => {
    before(() => loadFixture());
    const tasksCard = () => card("Tasks & Deadlines");
    const dayCard = () => $('section[aria-label="Day"], .side section');

    it("deleting a section offers Undo that brings its tasks back under it", async () => {
      await go("/");
      const head = tasksCard().$('button[aria-label="Delete section Code"]');
      await head.click();
      await btn(await topDialog(), "Delete").click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("Section “Code” deleted"));
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("task_sections", { eq: { id: 2 } })).length === 1);
      await expect(tasksCard()).toHaveText(expect.stringContaining("Someday idea"));
    });

    it("folds subtasks until their count is clicked", async () => {
      const count = tasksCard().$('button.subs-count');
      await expect(tasksCard()).not.toHaveText(expect.stringContaining("First step"));
      await count.click();
      await expect(tasksCard()).toHaveText(expect.stringContaining("First step"));
      await count.click();
    });

    it("board cards show overdue and priority, and moving to Done offers Undo", async () => {
      await tasksCard().$('button[aria-label="Show as board"]').click();
      const k = tasksCard().$(`.//div[contains(@class,"kcard")][.//button[normalize-space()="Overdue report"]]`);
      await expect(k.$(".kmeta")).toHaveText(expect.stringContaining("Overdue"));
      await k.$('button[aria-label="Move forward"]').click();
      const k2 = tasksCard().$(`.//div[contains(@class,"kcard")][.//button[normalize-space()="Overdue report"]]`);
      await k2.$('button[aria-label="Move forward"]').click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("done"));
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("tasks", { eq: { id: 1 } }))[0].isCompleted === false);
      await tasksCard().$('button[aria-label="Show as list"]').click();
    });

    it("the task editor asks before Cancel throws edits away, and checks the repeat number", async () => {
      await tasksCard().$(`.//span[contains(@class,"title") and normalize-space()="Someday idea"]`).click();
      const d = await topDialog();
      await d.$('input[placeholder="Title"]').setValue("Someday idea, changed");
      await btn(d, "Cancel").click();
      await expect(d).toHaveText(expect.stringContaining("Discard your changes?"));
      await btn(d, "Keep editing").click();
      await d.$(".//label[.//span[normalize-space()='Repeat']]//input").click();
      await d.$('input[aria-label="Repeat every"]').setValue("0");
      await expect(btn(d, "Save")).toBeDisabled();
      await btn(d, "Cancel").click();
      await btn(d, "Discard").click();
      await expect($("dialog[open]")).not.toBeExisting();
      expect((await rows("tasks", { eq: { id: 3 } }))[0].title).toBe("Someday idea");
    });

    it("Home's water − offers Undo", async () => {
      const before = (await record()).waterIntakeMl;
      await card("Hydration").$('button[aria-label="Remove last drink"]').click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("Removed"));
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await record()).waterIntakeMl === before);
    });

    it("Calendar: Today button, a future day has nothing to log, and day tasks tick with Undo", async () => {
      await go("/calendar");
      await $('button[aria-label="Next month"]').click();
      await $('button[aria-label="Next month"]').click();
      await btn($('section[aria-label="Calendar"]'), "Today").click();
      await expect($(`button[data-day="${today()}"]`)).toHaveAttribute("aria-pressed", "true");
      // Today's task ticks from the day card
      const t = $(`.//button[@role="checkbox"][.//span[normalize-space()="Due today task"]]`);
      await t.click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("done"));
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("tasks", { eq: { id: 2 } }))[0].isCompleted === false);
      // A future day: no food, water or sleep logging
      const future = new Date(); future.setDate(future.getDate() + 3);
      const id = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
      if (!(await $(`button[data-day="${id}"]`).isExisting())) await $('button[aria-label="Next month"]').click();
      await $(`button[data-day="${id}"]`).click();
      await expect($(".//button[normalize-space()='+ Add Food']")).not.toBeExisting();
      await expect($(".//*[normalize-space()='Log Sleep...']")).not.toBeExisting();
      await expect($(".//button[normalize-space()='+ Task']")).toBeExisting();
    });

    it("Jalali: the month reads right to left with Saturday first", async () => {
      await call("pref_set", { store: "prefs", key: "calendar_system", kind: "string", value: "Jalali" });
      await call("pref_set", { store: "prefs", key: "week_start", kind: "string", value: null });
      await browser.execute(() => location.reload());
      await $("nav").waitForExist({ timeout: 10_000 });
      await go("/calendar");
      const grid = $('section[aria-label="Calendar"] .grid.days');
      await expect(grid).toHaveAttribute("dir", "rtl");
      const first = await $('section[aria-label="Calendar"] .grid.head span').getText();
      expect(first).toBe("ش");
      await call("pref_set", { store: "prefs", key: "calendar_system", kind: "string", value: "Gregorian" });
      await browser.execute(() => location.reload());
      await $("nav").waitForExist({ timeout: 10_000 });
    });
  });

  describe("Health and Habits (batch 5)", () => {
    before(() => loadFixture());
    const habitCard = (name: string) => $(`section.card[aria-label="${name}"]`);
    const checksOf = async (id: number) => (await rows("habit_checks", { eq: { habitId: id } })).map((c: any) => c.dateId).sort();
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

    it("ticks a forgotten day on the heat map, and asks before changing an older one", async () => {
      await go("/habits");
      // Yesterday is already done (fixture): untick it, tick it again
      const titles = (await browser.execute(() =>
        [...document.querySelectorAll('section.card[aria-label="Read 20 min"] button.cell')].map((c) => c.getAttribute("title") ?? ""),
      )) as string[];
      const cells = await habitCard("Read 20 min").$$("button.cell");
      const yIdx = titles.length - 2;
      await cells[yIdx].click();
      await browser.waitUntil(async () => !(await checksOf(1)).includes(day(-1)));
      await (await habitCard("Read 20 min").$$("button.cell"))[yIdx].click();
      await browser.waitUntil(async () => (await checksOf(1)).includes(day(-1)));
      // Ten days back asks first
      await (await habitCard("Read 20 min").$$("button.cell"))[titles.length - 11].click();
      const d = await topDialog();
      await expect(d).toHaveText(expect.stringContaining("Tick an older day?"));
      await btn(d, "Tick it").click();
      await browser.waitUntil(async () => (await checksOf(1)).includes(day(-10)));
      expect(titles[titles.length - 1]).toContain("(click to");
    });

    it("ticks a habit from Calendar's day card", async () => {
      await go("/calendar");
      await $(`button[data-day="${day(-2)}"]`).click();
      const r = $(`.//section[@aria-label="Day details"]//button[@role="checkbox"][.//span[normalize-space()="Read 20 min"]]`);
      await expect(r).toHaveAttribute("aria-checked", "true");
      await r.click();
      await browser.waitUntil(async () => !(await checksOf(1)).includes(day(-2)));
      await r.click();
      await browser.waitUntil(async () => (await checksOf(1)).includes(day(-2)));
    });

    it("deleting a habit offers Undo with its history; new habits default to a star and no area", async () => {
      await go("/habits");
      const before = await checksOf(1);
      await habitCard("Read 20 min").$('button[aria-label="Options for Read 20 min"]').click();
      await btn($('div[role="menu"]'), "Delete").click();
      await btn(await topDialog(), "Delete").click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("Deleted"));
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await checksOf(1)).length === before.length);
      await btn($("main"), "New habit").click();
      const d = await topDialog();
      await expect(d.$("#h-emoji")).toHaveAttribute("aria-label", "Icon mdi:star|#E5A50A");
      // No area picked yet (the first row of chips is the areas)
      expect(await browser.execute(() => document.querySelectorAll("dialog[open] .chips")[0].querySelectorAll(".chip.selected").length)).toBe(0);
      await btn(d, "Cancel").click();
    });

    it("shows a running rest in the sidebar on every page", async () => {
      await browser.execute(() => (window as any).__loomRest.start(90));
      await go("/");
      await expect($("nav a.rest-chip")).toHaveText(expect.stringMatching(/1:[23]\d/));
      await browser.execute(() => (window as any).__loomRest.stop());
      await expect($("nav a.rest-chip")).not.toBeExisting();
    });

    it("ranks foods sensibly and finds Persian dishes by English names", async () => {
      const names = async (q: string, lang = "en") => (await call<any[]>("foods_search", { text: q, limit: 30, lang })).map((f) => f.name.toLowerCase());
      const chicken = await names("chicken");
      const feet = chicken.findIndex((n) => n.includes("feet"));
      expect(chicken.findIndex((n) => n.includes("breast"))).toBeGreaterThan(-1);
      expect(feet === -1 || chicken.findIndex((n) => n.includes("breast")) < feet).toBe(true);
      expect((await names("kebab", "all")).some((n) => n.includes("کباب"))).toBe(true);
    });
  });

  describe("Settings and the whole app (batch 6)", () => {
    before(() => loadFixture());

    it("highlights Home on Habits, has a skip link, and Ctrl+number opens pages", async () => {
      await go("/habits");
      await expect($('nav a[href="/"]')).toHaveAttribute("aria-current", "page");
      await expect($("a.skip")).toBeExisting();
      await browser.keys(["Control", "2"]);
      await browser.waitUntil(async () => (await browser.getUrl()).includes("/health"));
      await browser.keys(["Control", "1"]);
      await browser.waitUntil(async () => !(await browser.getUrl()).includes("/health"));
    });

    it("opens a right-click menu with Shift+F10 and gives the focus back on Esc", async () => {
      await go("/");
      const status = card("Tasks & Deadlines").$("button.status");
      await status.click();
      await status.click(); await status.click(); // back to where it was
      await browser.execute((el: HTMLElement) => el.focus(), await status);
      await browser.keys(["Shift", "F10", "Shift"]); // the second Shift lets go of it
      await expect($('.ctx-menu[role="menu"]')).toBeExisting();
      await browser.keys("Escape");
      await expect($('.ctx-menu[role="menu"]')).not.toBeExisting();
      expect(await browser.execute(() => document.activeElement?.classList.contains("status"))).toBe(true);
    });

    it("saves a profile with just a name", async () => {
      await go("/settings");
      await $('button[aria-label="Edit profile"]').click();
      const d = await topDialog();
      const fields = await d.$$("input.field");
      await fields[0].setValue("Sam");
      for (const k of ["age", "height", "weight"]) await d.$(`#pf-${k}`).setValue("");
      await expect(btn(d, "Save")).toBeEnabled();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await pref("user_name")) === "Sam");
    });

    it("dims settings that can't apply, and changes the text size", async () => {
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: "Light" });
      await browser.execute(() => location.reload());
      await $("nav").waitForExist({ timeout: 10_000 });
      await go("/settings");
      await expect($(".//label[contains(., 'Pure black')]//input")).toBeDisabled();
      await btn($("main"), "Larger").click();
      await browser.waitUntil(async () => (await browser.execute(() => getComputedStyle(document.documentElement).fontSize)) === "17.25px");
      await btn($("main"), "Normal").click();
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: null });
    });

    it("lists safety copies, and Undo after Erase all brings the data back", async () => {
      const tasksBefore = (await rows("tasks")).length;
      await go("/settings");
      await btn($('section[aria-label="Danger zone"]'), "Erase all data Deletes everything on this computer").click();
      const d = await topDialog();
      await d.$("#erase-confirm").setValue("ERASE");
      await btn(d, "Erase everything").click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("Everything was erased"));
      await browser.waitUntil(async () => (await rows("tasks")).length < tasksBefore);
      await $("div.snack button").click();
      await browser.waitUntil(async () => (await rows("tasks")).length === tasksBefore, { timeout: 10_000 });
      await btn($("main"), "Restore a safety copy…").click();
      await browser.waitUntil(async () => (await $$("dialog[open]").length) > 0);
      const c = await topDialog();
      await expect(c).toHaveText(expect.stringContaining("Before Erase all"));
      await btn(c, "Close").click();
    });

    it("first run: a three-step welcome that can be skipped", async () => {
      await browser.execute(() => (window as any).__loomOnboarding());
      const d = await topDialog();
      await expect(d).toHaveText(expect.stringContaining("Welcome to Loom"));
      await btn(d, "Next").click();
      await expect(d).toHaveText(expect.stringContaining("Bring your data"));
      await d.$(".//button[contains(., 'Start fresh')]").click();
      await expect(d).toHaveText(expect.stringContaining("You're set"));
      await btn(d, "Start").click();
      await expect($("dialog[open]")).not.toBeExisting();
    });

    it("keeps the same sync port when the window opens again", async () => {
      const a = await call<any>("sync_open");
      await call("sync_close");
      await browser.pause(1500);
      const b = await call<any>("sync_open");
      await call("sync_close");
      expect(b.port).toBe(a.port);
    });
  });

  describe("settings", () => {
    before(() => loadFixture());

    it("Erase all also removes the password and weekly backups, and keeps the theme", async () => {
      await call("pref_set", { store: "laptop", key: "lock_password", kind: "string", value: "x" });
      await call("pref_set", { store: "laptop", key: "auto_backup_folder", kind: "string", value: "C:\\nowhere" });
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: "Dark" });
      const r = await call("erase_all");
      expect(r?.__error).toBeUndefined();
      expect(await pref("lock_password", "laptop")).toBeUndefined();
      expect(await pref("auto_backup_folder", "laptop")).toBeUndefined();
      expect(await pref("app_theme")).toBe("Dark");
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: null });
    });
  });
});
