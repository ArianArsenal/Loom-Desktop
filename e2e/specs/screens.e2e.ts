// Screenshots of every screen and dialog at three window sizes, light and dark, for review.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { $, browser, call, card, dialog, loadFixture, reload, resize } from "../helpers";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "screens");
const shot = (name: string) => browser.saveScreenshot(path.join(out, `${name}.png`));
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));

describe("Screenshots", () => {
  before(async () => {
    fs.mkdirSync(out, { recursive: true });
    await $("nav").waitForExist({ timeout: 20_000 });
    await loadFixture();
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
