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

  it("turns on the festive look: Christmas colours, lights, snow and the cozy corner on Home", async () => {
    await go("/settings");
    await $('input[aria-label="Festive theme"]').click();
    await browser.waitUntil(async () => (await pref("festive", "laptop")) === "true");
    expect(await cssVar("--primary")).toMatch(/#B3261E|#E0605A/i);
    await expect($("div.festive .bulb")).toBeExisting();
    await expect($("div.festive .snow")).toBeExisting();
    // Snow can be turned off on its own
    await $('input[aria-label="Falling snow"]').click();
    await expect($("div.festive .snow")).not.toBeExisting();
    await $('input[aria-label="Falling snow"]').click();
    await go("/");
    await expect($('div.scene[aria-label="Merry Christmas"]')).toBeDisplayed();
    if (process.env.SHOTS) {
      await browser.pause(800);
      await browser.saveScreenshot(path.join(process.env.SHOTS, "festive-light.png"));
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: "Dark" });
      await reload();
      await browser.pause(800);
      await browser.saveScreenshot(path.join(process.env.SHOTS, "festive-dark.png"));
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: "Light" });
      await reload();
    }
    // Off again: the usual colours, nothing festive left
    await go("/settings");
    await $('input[aria-label="Festive theme"]').click();
    await expect($("div.festive")).not.toBeExisting();
    await go("/");
    await expect($("div.scene")).not.toBeExisting();
    await go("/settings");
  });
  it("applies every accent colour", async () => {
    const accents: [string, string][] = [
      ["Blue", "#5B7FA6"], ["Purple", "#8E6BA8"], ["Terracotta", "#C0705A"], ["Gold", "#C49A3A"], ["Teal", "#4E9A9A"], ["Sage", "#6B8E76"],
    ];
    for (const [name, hex] of accents) {
      await $(`button.swatch[aria-label="${name}"]`).click();
      // Gold is deepened a little in the light theme so it reads as text (the others are used as they are)
      await browser.waitUntil(async () => {
        const v = (await cssVar("--primary")).toUpperCase();
        return v === hex || (name === "Gold" && v !== "#C0705A"); // after Terracotta
      }, { timeoutMsg: `${name} not applied` });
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

  it("adds a backup on top of the data, area by area, after saying what will happen", async () => {
    const zip = path.join(dataDir, "add-on-top.json");
    fs.writeFileSync(zip, JSON.stringify({
      backupVersion: 2,
      exerciseTemplates: [{ id: 1, name: "Squat", category: "Legs" }, { id: 2, name: "Zercher Squat", category: "Legs" }],
      tasks: [{ id: 99, title: "From the file", description: "", targetDate: "", isCompleted: false, status: "TO DO", priority: 1, tagsJson: "[]", sectionId: 1, subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0 }],
      birthdays: [{ id: 1, name: "Leo", calendar: "Gregorian", month: 3, day: 4, year: null, note: "", remindDaysBefore: 0, createdAt: 0 }],
    }));
    const tasksBefore = (await rows("tasks")).map((t: any) => t.title).sort();
    const library = (await rows("exercise_templates")).length;
    await browser.execute((p: string) => (window as any).__loomImportFile(p), zip);
    let d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("Add to my data"));
    const area = (label: string) => d.$(`.//div[contains(concat(" ", @class, " "), " area ")][.//b[normalize-space()="${label}"]]`);
    await expect(area("Exercise library")).toHaveText(expect.stringContaining(`You have ${library} · the file has 2`));
    // Every area starts on "Keep both"
    await expect(area("Tasks").$('button[aria-checked="true"]')).toHaveText("Keep both");
    await expect(d).toHaveText(expect.stringContaining("Not in this file, so left as they are"));
    await btn(area("Tasks"), "Keep mine").click();
    await btn(area("Birthdays"), "Use imported").click();
    await btn(d, "Import…").click();
    d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("Import into your data?"));
    await expect(d).toHaveText(expect.stringContaining("Tasks: your"));
    await expect(d).toHaveText(expect.stringContaining("the file's 1 task is left out"));
    await expect(d).toHaveText(expect.stringContaining("what's new among the file's 2 exercises is added"));
    await expect(d).toHaveText(expect.stringContaining("exact duplicates are skipped"));
    await expect(d).toHaveText(expect.stringContaining("A safety copy of everything is saved first"));
    await btn(d, "Confirm").click();
    await browser.waitUntil(async () => (await rows("exercise_templates")).length === library + 1, { timeoutMsg: "Zercher Squat not added" });
    expect((await rows("exercise_templates")).filter((t: any) => t.name === "Squat")).toHaveLength(1);
    expect((await rows("tasks")).map((t: any) => t.title).sort()).toEqual(tasksBefore);
    expect((await rows("birthdays")).map((b: any) => b.name)).toEqual(["Leo"]);
    await expect($("div.snack span")).toHaveText(expect.stringContaining("Imported:"));
    await expect($("dialog[open]")).not.toBeExisting();
  });

  it("still offers replacing everything, and warns first", async () => {
    const zip = path.join(dataDir, "add-on-top.json");
    await browser.execute((p: string) => (window as any).__loomImportFile(p), zip);
    let d = await topDialog();
    await d.$('.//button[@role="radio"][.//b[normalize-space()="Replace everything"]]').click();
    await expect(d.$(".areas")).not.toBeExisting();
    await btn(d, "Import…").click();
    d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("Replace all data?"));
    await expect(d).toHaveText(expect.stringContaining("every task, log, entry, space and setting you have now is removed"));
    // Cancel goes back to the choices, as they were
    await btn(d, "Cancel").click();
    d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("Import a backup"));
    await expect(d.$('.//button[@role="radio"][.//b[normalize-space()="Replace everything"]]')).toHaveAttribute("aria-checked", "true");
    await btn(d, "Cancel").click();
    await expect($("dialog[open]")).not.toBeExisting();
  });

  it("shows a new version: a dot on Settings, a note on Home that 'Not now' hides, and what's new", async () => {
    const dot = () => $('nav a[href="/settings"] .dot');
    await expect(dot()).not.toBeExisting();
    await browser.execute(() => (window as any).__loomUpdates.fake("9.9.9", "## What's new\n- **Faster** start\n- Fixes"));
    await expect(dot()).toBeExisting();
    const card = $("#updates");
    await expect(card).toHaveText(expect.stringContaining("Loom 9.9.9 is available"));
    await expect(card.$(".notes h4")).toHaveText("What's new");
    await expect(card.$(".notes li b")).toHaveText("Faster");
    await expect(btn(card, "Update now")).toBeExisting();
    // The switch is on by default and remembered on this computer only
    const box = card.$('input[aria-label="Check for updates automatically"]');
    await expect(box).toBeSelected();
    await box.click();
    await browser.waitUntil(async () => (await pref("update_auto_check", "laptop")) === "false");
    await box.click();
    await browser.waitUntil(async () => (await pref("update_auto_check", "laptop")) === "true");
    // Home: the note beside the greeting opens Settings ▸ Updates; "Not now" hides it for this version
    await go("/");
    const note = $(".new-version");
    await expect(note).toHaveText(expect.stringContaining("New version available"));
    await note.$("a").click();
    await expect($("#updates")).toBeDisplayed();
    await go("/");
    await $('.new-version button[aria-label="Not now"]').click();
    await expect($(".new-version")).not.toBeExisting();
    expect(await pref("update_dismissed_version", "laptop")).toBe("9.9.9");
    await expect(dot()).toBeExisting();
    // A newer version shows again
    await browser.execute(() => (window as any).__loomUpdates.fake("9.9.10"));
    await expect($(".new-version")).toBeExisting();
    await browser.execute(() => (window as any).__loomUpdates.fake(null));
    await expect(dot()).not.toBeExisting();
    await go("/settings");
  });

  it("shows what's new in this version, and the earlier ones folded", async () => {
    const box = $("#updates details.whats-new");
    // Folded, so Settings stays short; a click opens it
    await expect(box).not.toHaveAttribute("open");
    await box.$("summary").click();
    const version = (await $("#updates .ver").getText()).replace("This is Loom ", "");
    await expect(box.$("summary")).toHaveText(expect.stringContaining(`What's new in Loom ${version}`));
    await expect(box.$("section.group")).toBeDisplayed();
    const earlier = box.$("details.earlier");
    await expect(earlier.$("h4")).not.toBeDisplayed();
    await earlier.$("summary").click();
    await expect(earlier).toHaveText(expect.stringContaining("Loom 0.1.0"));
    await earlier.$("summary").click();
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

  it("adds a profile picture: moved and zoomed in a circle, shown in Settings and the sidebar, removed with Undo", async () => {
    // (WebDriver can't use the system file picker: hand the hidden input a made-up 400×200 picture)
    await browser.execute(async () => {
      const c = document.createElement("canvas");
      c.width = 400;
      c.height = 200;
      const x = c.getContext("2d")!;
      x.fillStyle = "#E53935";
      x.fillRect(0, 0, 200, 200);
      x.fillStyle = "#1E88E5";
      x.fillRect(200, 0, 200, 200);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
      const input = document.querySelector('input[aria-label="Choose a profile picture"]') as HTMLInputElement;
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "me.png", { type: "image/png" }));
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("Profile picture"));
    const frame = d.$('div[aria-label^="Picture position"]');
    await frame.waitForExist();
    // A wide picture fills the circle's height and starts centred; dragging right shows more of the red half
    await browser.waitUntil(async () => (await browser.execute(() => (document.querySelector("dialog[open] .frame img") as HTMLImageElement)?.naturalWidth)) === 400);
    const left0 = await browser.execute(() => new DOMMatrix(getComputedStyle(document.querySelector("dialog[open] .frame img")!).transform).m41);
    expect(left0).toBe(-120);
    await browser.action("pointer").move({ origin: frame }).down().move({ origin: frame, x: 60, y: 0, duration: 100 }).up().perform();
    const left1 = await browser.execute(() => new DOMMatrix(getComputedStyle(document.querySelector("dialog[open] .frame img")!).transform).m41);
    expect(left1).toBe(-60);
    await browser.execute(() => {
      const z = document.querySelector('dialog[open] input[aria-label="Zoom"]') as HTMLInputElement;
      z.value = "2";
      z.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // 2× zoom: the 400×200 picture, 240 px high in the circle at 1×, is 960 px wide
    await browser.waitUntil(async () => (await browser.execute(() => (document.querySelector("dialog[open] .frame img") as HTMLImageElement).getBoundingClientRect().width)) === 960);
    await btn(d, "Save").click();
    await browser.waitUntil(async () => !!(await pref("profile_photo")));
    expect(await pref("profile_photo")).toMatch(/media_.*\.jpg$/);
    await expect($('button[aria-label="Change profile picture"] img')).toBeExisting();
    await expect($('nav a[aria-label="Your profile"] img')).toBeExisting();
    // Remove, then Undo brings it back
    const was = await pref("profile_photo");
    await $('button[aria-label="Change profile picture"]').click({ button: "right" });
    await $('.//div[@role="menu"]//button[normalize-space()="Remove picture"]').click();
    await browser.waitUntil(async () => !(await pref("profile_photo")));
    await expect($('nav a[aria-label="Your profile"] img')).not.toBeExisting();
    await $('.//div[contains(@class,"snack")]//button[normalize-space()="Undo"]').click();
    await browser.waitUntil(async () => (await pref("profile_photo")) === was);
  });

  it("sets the calendar, the first day of the week and when a new day starts", async () => {
    await $('input[aria-label="Jalali calendar"]').click();
    await browser.waitUntil(async () => (await pref("calendar_system")) === "Jalali");
    await go("/");
    await expect($("main header p span")).toHaveAttribute("dir", "rtl");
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
    await btn($('section[aria-label="Danger zone"]'), "Erase all data Deletes everything on this computer").click();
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
