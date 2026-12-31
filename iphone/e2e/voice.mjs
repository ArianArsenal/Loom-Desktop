// Journal voice notes on a phone (WebKit, iPhone size, a simulated microphone): record one, it's saved with its
// audio type and plays; it goes into a backup and comes back from it; a note in a format the phone can't play
// says so. Needs scripts/serve-web.mjs running.
//   node e2e/voice.mjs
import { webkit, chromium, devices } from "playwright";
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = process.env.LOOM_WEB_BASE ?? "";
const url = (p) => `http://localhost:4174${base}${p}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "loom-voice-"));
// BROWSER=chromium: Chromium with its simulated microphone (Playwright's WebKit for Windows can't record at all)
const browser = process.env.BROWSER === "chromium" ? await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }) : await webkit.launch();
const { defaultBrowserType: _, ...phone } = devices["iPhone 13"];
const ctx = await browser.newContext({ ...phone, permissions: ["microphone"], acceptDownloads: true });
// The microphone: a generated tone (this WebKit has no simulated one); the browser's real recorder records it
if (process.env.BROWSER !== "chromium") await ctx.addInitScript(() => {
  if (!navigator.mediaDevices) Object.defineProperty(navigator, "mediaDevices", { value: {} });
  navigator.mediaDevices.getUserMedia = async () => {
    const ac = new AudioContext();
    const osc = ac.createOscillator();
    const dest = ac.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    return dest.stream;
  };
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const tab = (name) => page.locator(`nav a[aria-label="${name}"]`).click();
const dialog = () => page.locator("dialog[open]").last();
const editor = () => page.locator('section[aria-label="Entry"]');

await page.goto(url("/"));
await page.getByRole("button", { name: "Skip" }).click();
const hasMic = await page.evaluate(async () => {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return typeof MediaRecorder !== "undefined";
  } catch {
    return false;
  }
});

await tab("Journal");
await page.getByRole("button", { name: "Write about today" }).click();
await editor().locator('input[aria-label="Title"]').fill("Voice test");
if (hasMic) {
  // Record two seconds
  await editor().getByRole("button", { name: /record/i }).first().click();
  await page.waitForTimeout(2000);
  await editor().getByRole("button", { name: /stop/i }).first().click();
  const player = editor().locator('div[aria-label="Voice notes"] audio');
  await player.waitFor({ timeout: 8000 });
  // Saved in the backed-up settings, with an audio type, and the player can load it
  const saved = await page.evaluate(async () => {
    const list = Object.values(JSON.parse((await new Promise((res) => { const r = indexedDB.open("loom"); r.onsuccess = () => { const g = r.result.transaction("prefs").objectStore("prefs").get("prefs\u0002diary_voice"); g.onsuccess = () => res(g.result?.value ?? "{}"); }; }))))[0] ?? [];
    return list;
  });
  assert.equal(saved.length, 1, "the voice note is in the backed-up settings");
  assert.match(saved[0].url, /media_\d+\.(m4a|webm)$/);
  const src = await player.getAttribute("src");
  const type = await page.evaluate(async (u) => (await (await fetch(u)).blob()).type, src);
  assert.match(type, /^audio\//, `stored with its audio type (got "${type}")`);
  await page.waitForFunction(() => { const a = document.querySelector('div[aria-label="Voice notes"] audio'); return a && (a.readyState >= 1 || a.error); }, null, { timeout: 8000 });
  assert.equal(await player.evaluate((a) => a.error?.code ?? 0), 0, "the recording plays");

  // Into a backup and back
  await tab("Settings");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export data" }).click();
  const zip = path.join(tmp, "b.zip");
  await (await dl).saveAs(zip);
  const files = unzipSync(new Uint8Array(fs.readFileSync(zip)));
  const json = JSON.parse(strFromU8(files["backup.json"]));
  assert.ok(json.preferences.some((p) => p.key === "diary_voice"), "the backup lists the voice note");
  assert.ok(Object.keys(files).some((k) => /^media\/media_\d+\.(m4a|webm)$/.test(k)), "the backup has the recording");
  await page.getByRole("button", { name: /Erase all data/ }).click();
  await page.locator("#erase-confirm").fill("ERASE");
  await dialog().getByRole("button", { name: "Erase everything" }).click();
  // Erase all's Undo brings everything back
  await page.locator("div.snack button", { hasText: "Undo" }).click();
  await page.getByText("Your data is back").waitFor({ timeout: 8000 });
  await tab("Journal");
  await page.getByText("Voice test").first().waitFor({ timeout: 8000 });
  await tab("Settings");
  await page.getByRole("button", { name: /Erase all data/ }).click();
  await page.locator("#erase-confirm").fill("ERASE");
  await dialog().getByRole("button", { name: "Erase everything" }).click();
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  const ch = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import data" }).click();
  await (await ch).setFiles(zip);
  await dialog().getByRole("radio", { name: /Replace everything/ }).click();
  await dialog().getByRole("button", { name: "Import…" }).click();
  await dialog().getByRole("button", { name: "Confirm" }).click();
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await tab("Journal");
  await page.getByText("Voice test").first().click();
  await editor().locator('div[aria-label="Voice notes"] audio').waitFor({ timeout: 8000 });
} else console.log("(no simulated microphone in this WebKit: recording skipped)");

// A note recorded elsewhere in a format Safari can't play says so instead of a dead player (Safari only:
// Chromium plays more formats)
if (process.env.BROWSER !== "chromium") {
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
const other = {
  backupVersion: 2,
  diaryNotes: [{ id: 50, title: "From Android", content: "", timestamp: Date.now(), tag: "Personal", imagesJson: "[]", blocksJson: "[]", isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: "2026-01-05", mood: 0, feelingsJson: "[]" }],
  preferences: [{ key: "diary_voice", type: "string", value: JSON.stringify({ "2026-01-05": [{ url: "file:///data/user/0/com.example.loom/files/media_123.amr", name: "Old note" }] }) }],
};
const odd = path.join(tmp, "odd.zip");
fs.writeFileSync(odd, zipSync({ "backup.json": strToU8(JSON.stringify(other)), "media/media_123.amr": new Uint8Array([0x23, 0x21, 0x41, 0x4d, 0x52, 0x0a, 1, 2, 3, 4]) }));
await tab("Settings");
const c2 = page.waitForEvent("filechooser");
await page.getByRole("button", { name: "Import data" }).click();
await (await c2).setFiles(odd);
await dialog().getByRole("button", { name: "Import…" }).click();
await dialog().getByRole("button", { name: "Confirm" }).click();
await page.locator("dialog[open]").waitFor({ state: "detached" });
await tab("Journal");
await page.getByText("From Android").first().click();
await editor().getByText("can't play on this phone").waitFor({ timeout: 8000 });
}

assert.equal(errors.length, 0, errors.join("\n"));
console.log(`web voice: ok${hasMic ? "" : " (playback-format check only)"}`);
await browser.close();
