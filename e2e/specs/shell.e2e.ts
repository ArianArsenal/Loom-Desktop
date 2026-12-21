import { $, $$, browser, expect, loadFixture, resize } from "../helpers";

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
      ["/calendar", "Calendar"],
      ["/diary", "Diary"],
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
});
