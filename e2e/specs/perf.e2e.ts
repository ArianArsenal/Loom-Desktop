// How fast the app answers: time from a click until the screen shows the result, measured inside the page.
import { $, browser, call, expect, healthFixture, loadFixture, resize } from "../helpers";

/** Clicks `selector` (CSS, or XPath starting with //) in the page and waits (per animation frame) until `doneJs` is true; returns ms. */
function timeClick(selector: string, doneJs: string): Promise<number> {
  return browser.executeAsync(
    (sel: string, done: string, cb: (ms: number) => void) => {
      const check = new Function(`return (${done})`) as () => boolean;
      const t0 = performance.now();
      const el = sel.startsWith("//")
        ? (document.evaluate(sel, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue as HTMLElement)
        : (document.querySelector(sel) as HTMLElement);
      el.click();
      const poll = () => (check() ? cb(performance.now() - t0) : performance.now() - t0 > 3000 ? cb(9999) : requestAnimationFrame(poll));
      poll();
    },
    selector,
    doneJs,
  );
}

const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe("Speed", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
    await loadFixture(healthFixture());
  });

  it("ticks a habit in under 100 ms", async () => {
    const sel = 'section.card button[role="checkbox"]';
    const times: number[] = [];
    for (let i = 0; i < 6; i++) {
      const before = await browser.execute((s) => document.querySelector(s)!.getAttribute("aria-checked"), sel);
      times.push(await timeClick(sel, `document.querySelector('${sel}').getAttribute('aria-checked') !== '${before}'`));
    }
    console.log("tick ms", times.map(Math.round));
    expect(median(times)).toBeLessThan(100);
  });

  it("logs water in under 100 ms", async () => {
    const times: number[] = [];
    for (let i = 0; i < 6; i++) {
      const before = await $(".amount").getText();
      times.push(
        await timeClick(
          '//section[.//h2[normalize-space()="Hydration"]]//button[starts-with(normalize-space(),"+ ")]',
          `document.querySelector('.amount').textContent !== ${JSON.stringify(before)}`,
        ),
      );
    }
    console.log("water ms", times.map(Math.round));
    expect(median(times)).toBeLessThan(100);
  });

  it("opens dialogs in under 100 ms", async () => {
    const t = await timeClick('button[aria-label="Customize Home"]', "!!document.querySelector('dialog[open] li')");
    console.log("dialog ms", Math.round(t));
    expect(t).toBeLessThan(100);
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
  });

  it("shows Home within 300 ms of switching back to it", async () => {
    await $('nav a[href="/settings"]').click();
    await expect($("main h1")).toHaveText("Settings");
    const t = await timeClick('nav a[href="/"]', "document.querySelectorAll('section.card').length >= 6 && !!document.querySelector('section.card button[role=checkbox]')");
    console.log("home ms", Math.round(t));
    expect(t).toBeLessThan(300);
  });

  it("shows Health within 300 ms, and the workout log opens in under 100 ms", async () => {
    const t = await timeClick('nav a[href="/health"]', "!!document.querySelector('section.card button[aria-label=Achievements]') && !!document.querySelector('.badges')");
    console.log("health ms", Math.round(t));
    expect(t).toBeLessThan(300);
    const d = await timeClick('//section[.//h2[normalize-space()="Workouts"]]//button[normalize-space()="+ Log"]', "!!document.querySelector('dialog[open] #ex-name')");
    console.log("log dialog ms", Math.round(d));
    expect(d).toBeLessThan(100);
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((x) => (x as HTMLDialogElement).close()));
    const tr = await timeClick('section.card button[aria-label="Achievements"]', "!!document.querySelector('dialog.panel[open] .tiles')");
    console.log("trophy room ms", Math.round(tr));
    expect(tr).toBeLessThan(150);
  });

  it("shows Calendar within 300 ms, switches days in under 100 ms, and pages months fast", async () => {
    const t = await timeClick('nav a[href="/calendar"]', "!!document.querySelector('section[aria-label=\"Day details\"] .fuel')");
    console.log("calendar ms", Math.round(t));
    expect(t).toBeLessThan(300);
    const times: number[] = [];
    for (const n of [3, 4, 5, 6, 7]) {
      const id = await browser.execute((k) => (document.querySelectorAll("div.grid.days button.day")[k] as HTMLElement).dataset.day!, n);
      times.push(await timeClick(`button[data-day="${id}"]`, `document.querySelector('section[aria-label="Day details"]')?.dataset.loaded === '${id}'`));
    }
    console.log("day switch ms", times.map(Math.round));
    expect(median(times)).toBeLessThan(100);
    const title = await $("main h1").getText();
    const m = await timeClick('button[aria-label="Next month"]', `document.querySelector('main h1').textContent !== ${JSON.stringify(title)} && document.querySelectorAll('div.grid.days button.day').length >= 28`);
    console.log("month page ms", Math.round(m));
    expect(m).toBeLessThan(100);
  });

  it("shows Habits within 300 ms", async () => {
    await browser.executeAsync((done: () => void) => (window as any).__loom.goto("/").then(done));
    const t = await timeClick('//section[.//h2[normalize-space()="Habits"]]//a[normalize-space()="Manage"]', "document.querySelectorAll('div.grid section.card .heat').length >= 3");
    console.log("habits ms", Math.round(t));
    expect(t).toBeLessThan(300);
  });

  it("shows Spaces within 300 ms, switches spaces and types in under 100 ms", async () => {
    const block = (id: string, type: string, content: string) => ({ id, type, content, children: [] });
    await call("db_upsert", { table: "notion_spaces", row: { id: "pa", title: "Perf A", icon: "dish|#D2791F", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0 } });
    await call("db_upsert", { table: "notion_spaces", row: { id: "pb", title: "Perf B", icon: "📄", bannerUrl: "", updatedAt: Date.now() - 5, isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0 } });
    await call("space_blocks_set", { spaceId: "pa", blocks: Array.from({ length: 60 }, (_, i) => block(`a${i}`, i % 3 ? "TODO" : "TEXT", `Line ${i}`)) });
    await call("space_blocks_set", { spaceId: "pb", blocks: [block("b0", "TEXT", "Hello")] });
    // Spaces opens on an empty page with the list (no space opened for you)
    const t = await timeClick('nav a[href="/spaces"]', "!!document.querySelector('a[href=\"/spaces?id=pa\"]')");
    console.log("spaces ms", Math.round(t));
    expect(t).toBeLessThan(300);
    const sw = await timeClick('a[href="/spaces?id=pa"]', "!!document.querySelector('[data-block-text=\"a59\"]')");
    console.log("space switch ms", Math.round(sw));
    expect(sw).toBeLessThan(100);
    const typing: number = await browser.executeAsync((done: (ms: number) => void) => {
      const el = document.querySelector('[data-block-text="a1"]') as HTMLElement;
      el.focus();
      const t0 = performance.now();
      document.execCommand("insertText", false, "x");
      requestAnimationFrame(() => done(performance.now() - t0));
    });
    console.log("typing ms", Math.round(typing));
    expect(typing).toBeLessThan(100);
  });
});
