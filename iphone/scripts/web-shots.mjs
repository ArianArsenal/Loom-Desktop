// Opens the web app in WebKit (Safari's engine) at an iPhone's size and saves screenshots of pages.
//   node scripts/web-shots.mjs <outDir> [path ...]
import { webkit, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2] ?? "web-shots";
const pages = process.argv.slice(3).length ? process.argv.slice(3) : ["/"];
const base = process.env.LOOM_WEB_BASE ?? "";
fs.mkdirSync(out, { recursive: true });
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], colorScheme: process.env.DARK ? "dark" : "light" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
for (const p of pages) {
  await page.goto(`http://localhost:4174${base}${p}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  const skip = page.getByRole("button", { name: "Skip" });
  if (await skip.isVisible().catch(() => false)) (await skip.click(), await page.waitForTimeout(600));
  if (process.env.FULL) await page.screenshot({ path: path.join(out, "full-" + ((p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home") + ".png")), fullPage: true });
  const name = (p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home") + ".png";
  await page.screenshot({ path: path.join(out, name) });
  console.log("shot", name);
}
console.log(errors.length ? errors.join("\n") : "no errors");
await browser.close();
