// Screenshots of the web app at an iPhone's size in WebKit, with the made-up sample data imported first.
//   node scripts/shots.mjs <outDir> [path ...]      (DARK=1 for the dark theme, FULL=1 for whole pages)
import { webkit, devices } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sampleZip } from "../e2e/sample.mjs";

const out = process.argv[2] ?? "shots";
const pages = process.argv.slice(3).length ? process.argv.slice(3) : ["/"];
const base = process.env.LOOM_WEB_BASE ?? "";
fs.mkdirSync(out, { recursive: true });
const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "loom-shots-")), "sample.zip");
fs.writeFileSync(zip, sampleZip());

const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], colorScheme: process.env.DARK ? "dark" : "light" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
await page.goto(`http://localhost:4174${base}/`);
await page.getByRole("button", { name: "Skip" }).click();
await page.locator('nav a[aria-label="Settings"]').click();
const chooser = page.waitForEvent("filechooser");
await page.getByRole("button", { name: "Import data" }).click();
await (await chooser).setFiles(zip);
const dlg = () => page.locator("dialog[open]").last();
await dlg().getByRole("radio", { name: /Replace everything/ }).click();
await dlg().getByRole("button", { name: "Import…" }).click();
await dlg().getByRole("button", { name: "Confirm" }).click();
// Wait until the import has finished (its dialog closes) and Journal shows the sample entries
await page.locator("dialog[open]").waitFor({ state: "detached" }).catch(() => {});
await page.locator('nav a[aria-label="Journal"]').click();
await page.getByText("A calm day").first().waitFor();

for (const p of pages) {
  const [where, action] = p.split("#");
  await page.goto(`http://localhost:4174${base}${where}`);
  await page.waitForTimeout(3000);
  if (action) {
    await page.getByRole("button", { name: action }).first().click();
    await page.waitForTimeout(800);
  }
  const name = (p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home") + ".png";
  await page.screenshot({ path: path.join(out, name), fullPage: !!process.env.FULL });
  console.log("shot", name);
}
console.log(errors.length ? errors.join("\n") : "no errors");
await browser.close();
