// How fast the app answers: time from a click until the screen shows the result, measured inside the page.
import { $, browser, expect, healthFixture, loadFixture, resize } from "../helpers";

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
});
