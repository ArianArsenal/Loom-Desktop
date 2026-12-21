// The `loom` command, run for real against the test data folder while the app is open.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { $, browser, card, dataDir, expect, isFullscreen, linkedFixture, loadFixture, resize, rows, today } from "../helpers";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const loom = path.join(root, "src-tauri", "target", "debug", "loom.exe");

function run(...args: string[]) {
  const r = spawnSync(loom, args, { env: { ...process.env, LOOM_DATA_DIR: dataDir }, encoding: "utf8", input: "" });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** The window catches up when it gets focus (as when you switch back to it) */
const focusApp = () => browser.execute(() => window.dispatchEvent(new Event("focus")));

describe("loom command", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await loadFixture(linkedFixture());
  });

  it("shows help with every command, plain when not in a terminal", () => {
    const r = run("help");
    expect(r.code).toBe(0);
    for (const c of ["loom add", "loom water", "loom backup", "loom import", "loom <page>", "loom --version"]) expect(r.out).toContain(c);
    expect(r.out).not.toContain("\x1b[");
    expect(run("help", "add").out).toContain("--section");
    expect(run("--version").out).toMatch(/^loom \d+\.\d+\.\d+/);
  });

  it("explains mistakes and exits with 1", () => {
    const r = run("dance");
    expect(r.code).toBe(1);
    expect(r.err).toContain("Unknown command");
    expect(run("add").code).toBe(1);
    expect(run("add", "x", "--section", "Nope").err).toContain("Uni, Code");
  });

  it("adds a task that shows up in the open window", async () => {
    const r = run("add", "Call the bank", "--section", "Code", "--date", "tomorrow");
    expect(r.code).toBe(0);
    expect(r.out).toContain("Added “Call the bank” to Code");
    expect((await rows("tasks", { eq: { title: "Call the bank" } })).length).toBe(1);
    await focusApp();
    await expect(card("Tasks & Deadlines").$(`.//span[normalize-space()="Call the bank"]`)).toBeExisting();
  });

  it("logs water and the Hydration card follows", async () => {
    const r = run("water", "500");
    expect(r.code).toBe(0);
    expect(r.out).toContain("+500 ml · 1 / 1 L today · goal reached");
    await focusApp();
    await expect(card("Hydration").$(".amount")).toHaveText("1 / 1 L");
    // The habit linked to the water goal ticked itself
    expect((await rows("habit_checks", { eq: { habitId: 5, dateId: today() } })).length).toBe(1);
  });

  it("saves a backup and imports it again", () => {
    const dir = path.join(dataDir, "cli-backup");
    fs.mkdirSync(dir, { recursive: true });
    const r = run("backup", dir);
    expect(r.code).toBe(0);
    const zip = fs.readdirSync(dir).find((f) => /^Loom_Backup_\d{4}-\d{2}-\d{2}\.zip$/.test(f));
    expect(zip).toBeDefined();
    // Without --yes it asks first; an empty answer changes nothing
    expect(run("import", path.join(dir, zip!)).out).toContain("Nothing changed");
    const r2 = run("import", "--yes", path.join(dir, zip!));
    expect(r2.code).toBe(0);
    expect(r2.out).toContain("Imported");
  });

  it("`loom health` brings the open window to Health (one window only)", async () => {
    const before = await browser.getWindowHandles();
    const r = run("health");
    expect(r.code).toBe(0);
    await browser.waitUntil(async () => (await $("main h1").getText()) === "Health", { timeout: 8000, timeoutMsg: "didn't navigate" });
    expect((await browser.getWindowHandles()).length).toBe(before.length);
    const r2 = run("tasks");
    expect(r2.code).toBe(0);
    await browser.waitUntil(async () => (await $("main h1").getText()).startsWith("Good"), { timeout: 8000 });
  });

  it("`loom --fullscreen` makes the open window full screen", async () => {
    expect(run("--fullscreen").code).toBe(0);
    await browser.waitUntil(() => isFullscreen(), { timeout: 8000, timeoutMsg: "not full screen" });
    await browser.keys("Escape");
    await browser.waitUntil(async () => !(await isFullscreen()));
    await resize(1280, 800);
  });
});
