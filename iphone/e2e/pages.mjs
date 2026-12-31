// Step 2 pages on a phone (WebKit, iPhone size), with the made-up sample data: Health's cards, Calendar (a tapped
// day's card comes into view; the calendar switch fits), Journal (the list, an entry full screen, Back to the list
// by the button and by the browser's back). Needs scripts/serve-web.mjs running.
//   node e2e/pages.mjs
import { webkit, devices } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sampleZip } from "./sample.mjs";

const base = process.env.LOOM_WEB_BASE ?? "";
const url = (p) => `http://localhost:4174${base}${p}`;
const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "loom-pages-")), "sample.zip");
fs.writeFileSync(zip, sampleZip());
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const tab = (name) => page.locator(`nav a[aria-label="${name}"]`).click();
const dialog = () => page.locator("dialog[open]").last();

await page.goto(url("/"));
await page.getByRole("button", { name: "Skip" }).click();
await tab("Settings");
const chooser = page.waitForEvent("filechooser");
await page.getByRole("button", { name: "Import data" }).click();
await (await chooser).setFiles(zip);
await dialog().getByRole("radio", { name: /Replace everything/ }).click();
await dialog().getByRole("button", { name: "Import…" }).click();
await dialog().getByRole("button", { name: "Confirm" }).click();
await page.locator("dialog[open]").waitFor({ state: "detached" });

// Home: the tip to add Loom to the Home Screen, until "Not now"; Safari's bar takes the page's colour
await tab("Home");
await page.locator('section[aria-label="Add Loom to your Home Screen"]').waitFor();
await page.getByRole("button", { name: "Not now" }).click();
await page.reload();
await page.locator("main h1").first().waitFor();
assert.equal(await page.locator('section[aria-label="Add Loom to your Home Screen"]').count(), 0, "the tip stays away");
assert.equal(await page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content")), await page.evaluate(() => getComputedStyle(document.body).backgroundColor), "bar colour = page colour");
// Backup reminder in Settings
await tab("Settings");
await page.getByText(/No backup yet|Last backup/).first().waitFor();

// Health: every card, one column, nothing wider than the screen
await tab("Health");
for (const c of ["Workouts", "Nutrition", "Hydration", "Sleep", "Body & Goals", "Measurements"]) await page.locator(`section.card h2:text-is("${c}")`).first().waitFor();
assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Health fits the screen's width");
await page.getByText("Chicken salad").first().waitFor();

// Calendar: the switch fits on the screen; a tapped day's card scrolls into view
await tab("Calendar");
const peek = await page.locator("button.peek").boundingBox();
assert.ok(peek && peek.x + peek.width <= (await page.evaluate(() => innerWidth)), "calendar switch on screen");
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const yesterday = new Date(Date.now() - 86_400_000);
if (yesterday.getMonth() !== new Date().getMonth()) await page.getByRole("button", { name: "Previous month" }).click();
await page.locator(`button.day[data-day="${iso(yesterday)}"]`).click();
await page.waitForTimeout(900);
const card = await page.locator(".side").boundingBox();
assert.ok(card && card.y < 200, "the day's card scrolled into view");
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "Calendar fits the screen's width");

// Journal: the list; an entry full screen; Back (button) to the list; again, and the browser's Back
await tab("Journal");
await page.getByText("A calm day").first().click();
await page.locator('section[aria-label="Entry"]').waitFor();
assert.equal(await page.locator('section[aria-label="Entries"]').isVisible(), false, "the list is hidden while an entry is open");
await page.getByRole("button", { name: "Journal" }).click();
await page.locator('section[aria-label="Entries"]').waitFor();
assert.equal(await page.locator('section[aria-label="Entry"]').count(), 0, "back on the list");
await page.getByText("Busy at work").first().click();
await page.locator('section[aria-label="Entry"]').waitFor();
await page.goBack();
await page.locator('section[aria-label="Entries"]').waitFor();
assert.equal(await page.locator('section[aria-label="Entry"]').count(), 0, "browser Back returns to the list");
// Typing in an entry is kept when going back
await page.getByText("A calm day").first().click();
await page.locator('section[aria-label="Entry"] input[aria-label="Title"]').fill("A calm day!");
await page.getByRole("button", { name: "Journal" }).click();
await page.getByText("A calm day!").first().waitFor({ timeout: 5000 });

assert.equal(errors.length, 0, errors.join("\n"));
console.log("web pages: ok");
await browser.close();
