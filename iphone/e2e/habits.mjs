// The web app in WebKit (Safari's engine) at an iPhone's size: add a habit, tick it on Home, and both are still
// there after closing and opening Loom again (kept in the browser's storage). Needs scripts/serve-web.mjs running.
//   node e2e-web/habits.mjs
import { webkit, devices } from "playwright";
import assert from "node:assert/strict";

const base = process.env.LOOM_WEB_BASE ?? "";
const url = (p) => `http://localhost:4174${base}${p}`;
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

await page.goto(url("/"));
await page.getByRole("button", { name: "Skip" }).click();
// The tab bar is there, with every page and Settings
for (const t of ["Home", "Health", "Calendar", "Journal", "Spaces", "Settings"]) assert.ok(await page.locator(`nav a[aria-label="${t}"]`).isVisible(), `tab ${t}`);
// Home ▸ Habits ▸ New habit
await page.getByRole("button", { name: "+ Add Habit" }).click().catch(async () => page.goto(url("/habits")));
await page.waitForTimeout(500);
if (!(await page.locator("#h-name").isVisible())) await page.getByRole("button", { name: "New habit" }).click();
await page.locator("#h-name").fill("Drink water");
await page.locator("dialog[open]").getByRole("button", { name: /^(Save|Add|Create)$/ }).click();
await page.waitForTimeout(500);
// Back on Home: tick it
await page.locator('nav a[aria-label="Home"]').click();
await page.waitForTimeout(800);
const row = page.getByRole("checkbox", { name: /Drink water/ }).first();
await row.click();
await page.waitForTimeout(600);
// Close and open Loom again: still there, still ticked
await page.reload();
await page.waitForTimeout(1500);
const again = page.getByRole("checkbox", { name: /Drink water/ }).first();
assert.equal(await again.getAttribute("aria-checked"), "true", "habit ticked after reload");
// Opening a page directly (as from the Home Screen) and the tab bar's paths work under the site's sub-path
await page.locator('nav a[aria-label="Health"]').click();
await page.waitForURL(url("/health"));
// The page scrolls (by finger or mouse wheel); the tab bar stays at the bottom
await page.waitForTimeout(800);
assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).overflowY), "hidden", "the page may scroll");
assert.ok(await page.evaluate(() => document.scrollingElement.scrollHeight > innerHeight + 100), "Health is taller than the screen");
await page.evaluate(() => scrollBy(0, 600));
await page.waitForTimeout(300);
assert.ok((await page.evaluate(() => scrollY)) > 100, "the page scrolls");
const bar = await page.locator("nav[aria-label=Main]").boundingBox();
assert.ok(bar && bar.y + bar.height >= (await page.evaluate(() => innerHeight)) - 2, "tab bar at the bottom");
assert.equal(errors.length, 0, errors.join("\n"));
console.log("web habits: ok");
await browser.close();
