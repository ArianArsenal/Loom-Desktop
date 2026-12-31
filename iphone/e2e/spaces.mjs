// Spaces on a phone (WebKit, iPhone size) with the made-up sample data: the list, a space full screen with Back,
// ticking a to-do, typing, adding a to-do with "/", a block's menu by holding it, and nothing picked when a finger
// drags across the page. Needs scripts/serve-web.mjs running.
//   node e2e/spaces.mjs
import { webkit, devices } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sampleZip } from "./sample.mjs";

const base = process.env.LOOM_WEB_BASE ?? "";
const url = (p) => `http://localhost:4174${base}${p}`;
const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "loom-spaces-")), "sample.zip");
fs.writeFileSync(zip, sampleZip());
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const tab = (name) => page.locator(`nav a[aria-label="${name}"]`).click();
const dialog = () => page.locator("dialog[open]").last();
const space = () => page.locator('section[aria-label="Space"]');
const line = (text) => space().locator(`[data-block-text]`, { hasText: text }).first();
/** Press and hold with a finger (pointer events, as Safari sends them) */
const hold = async (el) => {
  const b = await el.boundingBox();
  const at = { clientX: b.x + 6, clientY: b.y + b.height / 2, bubbles: true, pointerType: "touch", isPrimary: true, button: 0, pointerId: 7 };
  await el.dispatchEvent("pointerdown", at);
  await page.waitForTimeout(650);
  await el.dispatchEvent("pointerup", at);
};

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

// The list fills the page; no "hide the list" button on a phone
await tab("Spaces");
await page.getByText("Trip ideas").first().waitFor();
assert.equal(await page.getByRole("button", { name: "Hide the spaces list" }).count(), 0, "no hide-list button");
assert.equal(await page.locator('section[aria-label="No space open"]').count(), 0, "no empty page under the list");
// A space opens full screen, with Back
await page.getByText("Trip ideas").first().click();
await space().waitFor();
assert.equal(await page.locator('section[aria-label="Spaces list"]').isVisible(), false, "the list is hidden");
assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "the space fits the screen's width");

// Tick a to-do
const todo = space().locator('input[type=checkbox][aria-label="Not done"]').first();
await todo.click();
await page.waitForTimeout(400);
// Type at the end of a line
await line("Ask Sara about the car").click();
await page.keyboard.press("End");
await page.keyboard.type(" today");
// A new line at the end, made into a to-do with "/"
await space().locator("button.below").click();
await page.keyboard.type("/todo");
await page.waitForTimeout(300);
await page.keyboard.press("Enter");
await page.keyboard.type("Pack the bags");
await page.waitForTimeout(800);

// A block's menu: its ⋮⋮ handle (shown beside the line being edited); holding text is left to iOS's selection
await line("Summer trip").click();
await space().locator(".row:focus-within > .handle").first().click();
await page.locator(".row-menu, [role='menu']").first().waitFor({ timeout: 3000 });
await page.keyboard.press("Escape");
// Holding a space in the list opens its menu (Move to…)
await page.getByRole("button", { name: "Spaces" }).first().click();
await hold(page.locator("nav[aria-label='Spaces'] a", { hasText: "Reading list" }).first());
await page.locator("[role='menu']", { hasText: "Move to" }).first().waitFor({ timeout: 3000 });
await page.keyboard.press("Escape");
await page.getByText("Trip ideas").first().click();
await space().waitFor();

// A finger dragging over the page scrolls it, it doesn't pick blocks
const a = await line("Two weeks by the sea").boundingBox();
await line("Two weeks by the sea").dispatchEvent("pointerdown", { clientX: a.x + 10, clientY: a.y + 5, bubbles: true, pointerType: "touch", isPrimary: true, button: 0, pointerId: 9 });
await page.evaluate(([x, y]) => window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, pointerType: "touch", bubbles: true, pointerId: 9 })), [a.x + 10, a.y + 300]);
await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true, pointerId: 9 })));
assert.equal(await space().locator(".row.picked").count(), 0, "nothing picked by a finger drag");

// Back to the list, and everything was kept
await page.getByRole("button", { name: "Spaces" }).first().click();
await page.locator('section[aria-label="Spaces list"]').waitFor();
await page.getByText("Trip ideas").first().click();
await line("Ask Sara about the car today").waitFor({ timeout: 5000 });
await line("Pack the bags").waitFor();
assert.equal(await space().locator('input[type=checkbox][aria-label="Done"]').count() >= 2, true, "the ticked to-do stayed ticked");

assert.equal(errors.length, 0, errors.join("\n"));
console.log("web spaces: ok");
await browser.close();
