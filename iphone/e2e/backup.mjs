// Backups in the web app, in WebKit at an iPhone's size: export a ZIP (with a photo), erase everything, import it
// back (Replace everything); then add a made-up backup on top (Add to my data): new habit and ticks, a journal
// entry, a space and its photo. Needs scripts/serve-web.mjs running.
//   node e2e/backup.mjs
import { webkit, devices } from "playwright";
import { zipSync, strToU8 } from "fflate";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = process.env.LOOM_WEB_BASE ?? "";
const url = (p) => `http://localhost:4174${base}${p}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "loom-web-"));
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const dialog = () => page.locator("dialog[open]").last();
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

await page.goto(url("/"));
await page.getByRole("button", { name: "Skip" }).click();
// Some data: a habit (ticked today) and a progress photo
await page.goto(url("/habits"));
await page.getByRole("button", { name: "New habit" }).click();
await page.locator("#h-name").fill("Stretch");
await dialog().getByRole("button", { name: /^(Save|Add|Create)$/ }).click();
await page.locator('nav a[aria-label="Home"]').click();
await page.getByRole("checkbox", { name: /Stretch/ }).first().click();
await page.locator('nav a[aria-label="Health"]').click();
const photo = path.join(tmp, "me.png");
fs.writeFileSync(photo, PNG);
const chooser = page.waitForEvent("filechooser");
await page.locator(".photos").getByRole("button", { name: "Photo" }).click();
await (await chooser).setFiles(photo);
await page.locator(".photos .thumb").first().waitFor();

// Export: a ZIP with backup.json and the photo
await page.locator('nav a[aria-label="Settings"]').click();
const dl = page.waitForEvent("download");
await page.getByRole("button", { name: "Export data" }).click();
const zip = path.join(tmp, (await dl).suggestedFilename());
await (await dl).saveAs(zip);
assert.ok(fs.statSync(zip).size > 200, "backup written");

// Erase everything
await page.getByRole("button", { name: /Erase all data/ }).click();
await page.locator("#erase-confirm").fill("ERASE");
await dialog().getByRole("button", { name: "Erase everything" }).click();
await page.waitForTimeout(800);
await page.locator('nav a[aria-label="Home"]').click();
assert.equal(await page.getByRole("checkbox", { name: /Stretch/ }).count(), 0, "erased");

// Import it back: Replace everything
await page.locator('nav a[aria-label="Settings"]').click();
const c2 = page.waitForEvent("filechooser");
await page.getByRole("button", { name: "Import data" }).click();
await (await c2).setFiles(zip);
await dialog().getByRole("radio", { name: /Replace everything/ }).click();
await dialog().getByRole("button", { name: "Import…" }).click();
await dialog().getByRole("button", { name: "Confirm" }).click();
await page.waitForTimeout(1200);
await page.locator('nav a[aria-label="Home"]').click();
await page.waitForTimeout(600);
assert.equal(await page.getByRole("checkbox", { name: /Stretch/ }).first().getAttribute("aria-checked"), "true", "habit and tick back");
await page.locator('nav a[aria-label="Health"]').click();
await page.locator(".photos .thumb img").first().waitFor({ timeout: 5000 });

// Add a made-up backup on top: a habit with two ticks, a journal entry, a space with a photo block
const today = new Date();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const yesterday = iso(new Date(today.getTime() - 86_400_000));
const other = {
  backupVersion: 2,
  habits: [{ id: 7, name: "Read", archived: false, orderIndex: 0, createdAt: Date.now(), frequency: "DAILY", daysJson: "[]" }],
  habitChecks: [{ habitId: 7, dateId: yesterday }, { habitId: 7, dateId: iso(today) }],
  diaryNotes: [{ id: 3, title: "From my laptop", content: "", timestamp: Date.now(), tag: "Personal", imagesJson: "[]", blocksJson: JSON.stringify([{ id: "x", type: "text", content: "Hello from the laptop" }]), isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: yesterday, mood: 4, feelingsJson: "[]" }],
  notionSpaces: [{ id: "S1", title: "Trip ideas", icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, blocks: [{ id: "b1", type: "IMAGE", url: "file:///data/user/0/com.example.loom/files/media_999.png", content: "", children: [] }] }],
};
const other_zip = path.join(tmp, "other.zip");
fs.writeFileSync(other_zip, zipSync({ "backup.json": strToU8(JSON.stringify(other)), "media/media_999.png": new Uint8Array(PNG) }));
await page.locator('nav a[aria-label="Settings"]').click();
const c3 = page.waitForEvent("filechooser");
await page.getByRole("button", { name: "Import data" }).click();
await (await c3).setFiles(other_zip);
await dialog().getByRole("button", { name: "Import…" }).click();
await dialog().getByRole("button", { name: "Confirm" }).click();
await page.waitForTimeout(1200);
await page.locator('nav a[aria-label="Home"]').click();
await page.waitForTimeout(600);
assert.equal(await page.getByRole("checkbox", { name: /Stretch/ }).count() > 0, true, "own habit kept");
assert.equal(await page.getByRole("checkbox", { name: /Read/ }).first().getAttribute("aria-checked"), "true", "imported habit with today's tick");
await page.locator('nav a[aria-label="Journal"]').click();
await page.getByText("From my laptop").first().waitFor({ timeout: 5000 });
await page.locator('nav a[aria-label="Spaces"]').click();
await page.getByText("Trip ideas").first().click();
await page.locator('[data-space-page] img').first().waitFor({ timeout: 5000 });

assert.equal(errors.length, 0, errors.join("\n"));
console.log("web backup: ok");
await browser.close();
