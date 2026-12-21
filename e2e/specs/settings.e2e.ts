import fs from "node:fs";
import path from "node:path";
import { $, browser, call, dataDir, expect, go, loadFixture, reload, rows } from "../helpers";

const cssVar = (name: string) => browser.execute((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const radio = (label: string) => $(`button[role="radio"]=${label}`);

describe("Settings", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await loadFixture();
    await go("/settings");
  });

  it("switches the theme and keeps it after a reload", async () => {
    await radio("Dark").click();
    await browser.waitUntil(async () => (await cssVar("--background")) === "#262626");
    await expect(radio("Dark")).toHaveAttribute("aria-checked", "true");
    await radio("Light").click();
    await browser.waitUntil(async () => (await cssVar("--background")) === "#F9F8F4");
    await radio("Dark").click();
    await reload();
    await go("/settings");
    expect(await cssVar("--background")).toBe("#262626");
  });

  it("pure black only changes dark mode", async () => {
    const box = await $("label.switch-row input");
    await box.click();
    await browser.waitUntil(async () => (await cssVar("--background")) === "#000000");
    await box.click();
    await browser.waitUntil(async () => (await cssVar("--background")) === "#262626");
  });

  it("applies every accent colour", async () => {
    const accents: [string, string][] = [
      ["Blue", "#5B7FA6"], ["Purple", "#8E6BA8"], ["Terracotta", "#C0705A"], ["Gold", "#C49A3A"], ["Teal", "#4E9A9A"], ["Sage", "#6B8E76"],
    ];
    for (const [name, hex] of accents) {
      await $(`button.swatch[aria-label="${name}"]`).click();
      await browser.waitUntil(async () => (await cssVar("--primary")).toUpperCase() === hex, { timeoutMsg: `${name} not applied` });
      await expect($(`button.swatch[aria-label="${name}"]`)).toHaveElementClass("selected");
    }
  });

  it("exports a backup that imports back to the same data", async () => {
    const zip = path.join(dataDir, "roundtrip.zip");
    const r = await call("backup_export", { path: zip });
    expect(r?.__error).toBeUndefined();
    expect(fs.statSync(zip).size).toBeGreaterThan(100);
    const before = { tasks: (await rows("tasks")).length, habits: (await rows("habits")).length };
    const msg = await call<string>("backup_import", { path: zip });
    expect(msg).toContain("Imported");
    expect((await rows("tasks")).length).toBe(before.tasks);
    expect((await rows("habits")).length).toBe(before.habits);
    // A safety copy was written before replacing the data
    const copies = fs.readdirSync(path.join(dataDir, "backups")).filter((f) => f.startsWith("pre-import"));
    expect(copies.length).toBeGreaterThan(0);
  });

  it("refuses a file that isn't a backup and changes nothing", async () => {
    const bad = path.join(dataDir, "not-a-backup.json");
    fs.writeFileSync(bad, '{"hello": 1}');
    const n = (await rows("tasks")).length;
    const r = await call("backup_import", { path: bad });
    expect(String(r?.__error)).toContain("isn't a Loom backup");
    expect((await rows("tasks")).length).toBe(n);
  });
});
