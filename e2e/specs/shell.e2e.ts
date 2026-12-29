import { $, $$, browser, call, expect, isFullscreen, loadFixture, reload, resize } from "../helpers";

describe("App shell", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await loadFixture();
  });

  it("runs on the test data folder", async () => {
    const on = await browser.execute(() => !!(window as any).__loom);
    expect(on).toBe(true);
  });

  it("opens every page from the sidebar and marks it active", async () => {
    const pages = [
      ["/health", "Health"],
      // Calendar's heading is the month shown
      ["/calendar", new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" })],
      ["/diary", "Journal"],
      ["/spaces", "Spaces"],
      ["/settings", "Settings"],
      ["/", "Good"],
    ];
    for (const [href, heading] of pages) {
      await $(`nav a[href="${href}"]`).click();
      await expect($("main h1")).toHaveText(expect.stringContaining(heading));
      await expect($(`nav a[href="${href}"]`)).toHaveAttribute("aria-current", "page");
      expect(await $$("nav a[aria-current=page]").length).toBe(1);
    }
  });

  it("shows only icons in a narrow window and keeps Settings visible", async () => {
    await resize(640, 700);
    const label = await $('nav a[href="/health"] span:last-child');
    expect(await label.isDisplayed()).toBe(false);
    const settings = await $('nav a[href="/settings"]');
    expect(await settings.isDisplayed({ withinViewport: true })).toBe(true);
    await resize(1280, 800);
  });

  it("folds the sidebar to icons and remembers it", async () => {
    await resize(1280, 800);
    const toggle = $('button[aria-label="Collapse sidebar"]');
    await toggle.click();
    await expect($("nav")).toHaveElementClass("collapsed");
    expect(await $('nav a[href="/health"] .label').isDisplayed()).toBe(false);
    await expect($('nav a[href="/health"]')).toHaveAttribute("title", "Health");
    await reload();
    await expect($("nav")).toHaveElementClass("collapsed");
    await $('nav a[href="/settings"]').click();
    await expect($("main h1")).toHaveText("Settings");
    await $('button[aria-label="Expand sidebar"]').click();
    await expect($("nav")).not.toHaveElementClass("collapsed");
    expect(await $('nav a[href="/health"] .label').isDisplayed()).toBe(true);
  });

  it("goes full screen with the button, F11 and leaves with Esc", async () => {
    await $('nav button[aria-label="Full screen"]').click();
    await browser.waitUntil(() => isFullscreen(), { timeoutMsg: "button didn't go full screen" });
    await expect($("nav .nav-btn")).toHaveAttribute("aria-pressed", "true");
    await browser.keys("Escape");
    await browser.waitUntil(async () => !(await isFullscreen()), { timeoutMsg: "Esc didn't leave" });
    await browser.keys("F11");
    await browser.waitUntil(() => isFullscreen(), { timeoutMsg: "F11 didn't go full screen" });
    await browser.keys("F11");
    await browser.waitUntil(async () => !(await isFullscreen()), { timeoutMsg: "F11 didn't leave" });
    await expect($("nav .nav-btn")).toHaveAttribute("aria-pressed", "false");
  });

  it("Esc closes a dialog first instead of leaving full screen", async () => {
    await $('nav a[href="/"]').click();
    await $('nav button[aria-label="Full screen"]').click();
    await browser.waitUntil(() => isFullscreen());
    await $('button[aria-label="Customize Home"]').click();
    await $("dialog[open]").waitForExist();
    await browser.keys("Escape");
    await browser.waitUntil(async () => !(await $("dialog[open]").isExisting()));
    expect(await isFullscreen()).toBe(true);
    await browser.keys("Escape");
    await browser.waitUntil(async () => !(await isFullscreen()));
    await resize(1280, 800);
  });
});
