import fs from "node:fs";
import path from "node:path";
import { $, $$, browser, call, card, dataDir, expect, go, loadFixture, reload, rows } from "../helpers";

const cssVar = (name: string) => browser.execute((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const radio = (label: string) => $(`button[role="radio"]=${label}`);
const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => {
  await $("dialog[open]").waitForExist();
  return (await $$("dialog[open]")).at(-1)!;
};
const pref = async (key: string, store = "prefs") => (await call<any[]>("prefs_all", { store })).find((p) => p.key === key)?.value;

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

  it("edits the profile: checks the numbers, greets by name, and works out the targets again", async () => {
    await $('button[aria-label="Edit profile"]').click();
    const d = await topDialog();
    await d.$("#pf-name").setValue("Sara");
    await d.$("#pf-age").setValue("8");
    await d.$("#pf-height").setValue("173");
    await d.$("#pf-weight").setValue("66,5");
    await expect(d).toHaveText(expect.stringContaining("Enter an age from 10 to 100"));
    await expect(btn(d, "Save")).toBeDisabled();
    await d.$("#pf-age").setValue("22");
    await btn(d, "Save").click();
    await browser.waitUntil(async () => (await pref("bio_weight")) === "66.5");
    expect([await pref("user_name"), await pref("bio_age"), await pref("bio_height")]).toEqual(["Sara", "22", "173"]);
    expect(Number(await pref("target_calories"))).toBeGreaterThan(1000);
    await expect($('button[aria-label="Edit profile"]')).toHaveText(expect.stringContaining("22 yrs • 173 cm • 66.5 kg"));
    await go("/");
    await expect($("main h1")).toHaveText(expect.stringContaining("Sara"));
    await go("/settings");
  });

  it("sets the calendar, the first day of the week and when a new day starts", async () => {
    await $('input[aria-label="Jalali calendar"]').click();
    await browser.waitUntil(async () => (await pref("calendar_system")) === "Jalali");
    await go("/");
    await expect($("main header p")).toHaveAttribute("dir", "rtl");
    await go("/settings");
    await $('input[aria-label="Jalali calendar"]').click();
    await browser.waitUntil(async () => (await pref("calendar_system")) === "Gregorian");
    await radio("Sunday").click();
    await browser.waitUntil(async () => (await pref("week_start")) === "SUNDAY");
    await go("/");
    await expect($$("ol.week li a")[0]).toHaveAttribute("aria-label", expect.stringContaining("Sunday"));
    await go("/settings");
    await $('select[aria-label="New day starts at"]').selectByAttribute("value", "4");
    await browser.waitUntil(async () => (await pref("day_rollover_hour")) === "4");
    await expect(card("Date & time")).toHaveText(expect.stringContaining("New day starts at 4:00 AM"));
    await $('select[aria-label="New day starts at"]').selectByAttribute("value", "0");
    await expect(card("Date & time")).toHaveText(expect.stringContaining("New day starts at midnight"));
  });

  it("backs up weekly into a chosen folder, now and when a week has passed", async () => {
    const folder = path.join(dataDir, "weekly");
    fs.mkdirSync(folder, { recursive: true });
    // The folder picker is Windows' own dialog: the test sets the folder the way it would
    await call("pref_set", { store: "laptop", key: "auto_backup_folder", kind: "string", value: folder });
    await reload();
    await go("/settings");
    await expect($('input[aria-label="Weekly automatic backup"]')).toBeSelected();
    await expect(card("Backup & restore")).toHaveText(expect.stringContaining("No backup yet"));
    await btn(card("Backup & restore"), "Back up now").click();
    await expect(card("Backup & restore")).toHaveText(expect.stringContaining("Last backup today"));
    expect(fs.readdirSync(folder).filter((f) => /^Loom_AutoBackup_\d{4}-\d{2}-\d{2}\.zip$/.test(f)).length).toBe(1);
    // A folder that's gone is reported in red
    fs.rmSync(folder, { recursive: true });
    await btn(card("Backup & restore"), "Back up now").click();
    await expect(card("Backup & restore").$(".error-text")).toHaveText(expect.stringContaining("can't be found"));
    // Off
    await $('input[aria-label="Weekly automatic backup"]').click();
    await browser.waitUntil(async () => (await pref("auto_backup_folder", "laptop")) === undefined);
    await expect(btn(card("Backup & restore"), "Back up now")).not.toBeExisting();
  });

  it("shows the version and data folder", async () => {
    await expect(card("About")).toHaveText(expect.stringMatching(/Loom \d+\.\d+\.\d+/));
    await expect(card("About")).toHaveText(expect.stringContaining(path.basename(dataDir)));
  });

  it("erases everything only after typing ERASE, with a safety copy", async () => {
    expect((await rows("tasks")).length).toBeGreaterThan(0);
    await btn($('section[aria-label="Danger zone"]'), "Erase all data Delete every task, log, entry, space and setting on this computer").click();
    const d = await topDialog();
    await expect(btn(d, "Erase everything")).toBeDisabled();
    await d.$("#erase-confirm").setValue("erase");
    await expect(btn(d, "Erase everything")).toBeDisabled();
    await d.$("#erase-confirm").setValue("ERASE");
    await btn(d, "Erase everything").click();
    await browser.waitUntil(async () => (await rows("tasks")).length === 0);
    expect((await rows("habits")).length).toBe(0);
    expect(await pref("user_name")).toBeUndefined();
    expect(fs.readdirSync(path.join(dataDir, "backups")).some((f) => f.startsWith("pre-erase"))).toBe(true);
    // Built-in foods stay
    expect((await call<any[]>("foods_search", { text: "مرغ", limit: 5 })).length).toBeGreaterThan(0);
    await go("/");
    await expect($("main")).toHaveText(expect.stringContaining("No habits yet"));
  });
});
