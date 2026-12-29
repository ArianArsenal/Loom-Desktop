// Screenshots of every screen and dialog at three window sizes, light and dark, for review.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { $, browser, call, card, dialog, go, healthFixture, loadFixture, reload, resize } from "../helpers";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "screens");
const shot = (name: string) => browser.saveScreenshot(path.join(out, `${name}.png`));
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));

describe("Screenshots", () => {
  before(async () => {
    fs.mkdirSync(out, { recursive: true });
    await $("nav").waitForExist({ timeout: 20_000 });
    await loadFixture(healthFixture());
  });
  after(() => resize(1280, 820));

  for (const theme of ["Light", "Dark"]) {
    for (const [w, h] of [[1920, 1040], [1280, 800], [700, 900]]) {
      it(`${theme} ${w}x${h}`, async () => {
        await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: theme });
        await reload();
        await resize(w, h);
        const tag = `${theme.toLowerCase()}-${w}`;
        await shot(`home-${tag}`);
        await card("Tasks & Deadlines").scrollIntoView();
        await shot(`home-tasks-${tag}`);
        await card("Nutrition Log").$("button=+ Log Meal").click();
        await shot(`dialog-logmeal-${tag}`);
        await closeDialogs();
        await card("Tasks & Deadlines").$("button=+ Add Task").click();
        await shot(`dialog-task-${tag}`);
        await closeDialogs();
        await $('button[aria-label="Customize Home"]').click();
        await shot(`dialog-customize-${tag}`);
        await closeDialogs();
        await $('nav a[href="/health"]').click();
        await $("main h1").waitForExist();
        await shot(`health-${tag}`);
        await card("Workouts").$("button=+ Log").click();
        await $("#ex-name").click();
        await shot(`dialog-logworkout-${tag}`);
        await dialog().$("button=Routines").click();
        await dialog().$("#routine-pick").selectByVisibleText("PPL – Push");
        await shot(`dialog-routine-${tag}`);
        await closeDialogs();
        await card("Workouts").$('button[aria-label="Achievements"]').click();
        await browser.pause(150);
        await shot(`trophies-${tag}`);
        await closeDialogs();
        await card("Body & Goals").$("button=Edit").click();
        await shot(`dialog-body-${tag}`);
        await closeDialogs();
        await $('nav a[href="/calendar"]').click();
        await $('section[aria-label="Day details"]').waitForExist();
        await shot(`calendar-${tag}`);
        await $('button[aria-label="Close day"]').click();
        await shot(`calendar-overview-${tag}`);
        await $('button[aria-label^="Birthdays"]').click();
        await browser.pause(150);
        await shot(`birthdays-${tag}`);
        await closeDialogs();
        await go("/diary");
        await $('section[aria-label="No entry open"]').waitForExist();
        await shot(`diary-empty-${tag}`);
        const entry = $('section[aria-label="Entries"] button.entry');
        if (await entry.isExisting()) await entry.click();
        else await $('section[aria-label="No entry open"] button').click();
        await $('section[aria-label="Entry"]').waitForExist();
        await shot(`diary-${tag}`);
        await go("/habits");
        await shot(`habits-${tag}`);
        await $('nav a[href="/settings"]').click();
        await shot(`settings-${tag}`);
        await $('nav a[href="/"]').click();
        if (w === 1920) {
          await call("pref_set", { store: "laptop", key: "sidebar_collapsed", kind: "bool", value: "true" });
          await call("pref_set", { store: "laptop", key: "skincare_open", kind: "string", value: '["Morning"]' });
          await reload();
          await shot(`home-collapsed-${tag}`);
          await call("pref_set", { store: "laptop", key: "sidebar_collapsed", kind: "bool", value: null });
          await call("pref_set", { store: "laptop", key: "skincare_open", kind: "string", value: null });
          await reload();
        }
      });
    }
  }
});
