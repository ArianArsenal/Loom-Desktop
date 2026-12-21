// The user's own phone backup (when LOOM_REAL_BACKUP points at it): everything imports and shows.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { $, browser, call, card, go, reload, resize, rows } from "../helpers";

const zip = process.env.LOOM_REAL_BACKUP;
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "screens");

(zip ? describe : describe.skip)("Real backup", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1920, 1040);
    const r = await call("backup_import", { path: zip });
    if (r?.__error) throw new Error(r.__error);
    await reload();
  });

  it("shows the workout history, routines and profile", async () => {
    await go("/health");
    await $("main h1").waitForExist();
    expect((await rows("exercises")).length).toBeGreaterThan(0);
    await expect(card("Body & Goals")).toHaveText(expect.stringContaining("kg ·"));
    await browser.saveScreenshot(path.join(out, "real-health-1920.png"));
    await card("Workouts").$('button[aria-label="Achievements"]').click();
    await browser.pause(200);
    await browser.saveScreenshot(path.join(out, "real-trophies-1920.png"));
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
    await card("Workouts").$("button=+ Log").click();
    await $("button=Routines").click();
    await browser.saveScreenshot(path.join(out, "real-routines-1920.png"));
  });

  it("shows the calendar and the habits page", async () => {
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
    await go("/calendar");
    await $('section[aria-label="Day details"] .fuel').waitForExist();
    await browser.saveScreenshot(path.join(out, "real-calendar-1920.png"));
    await go("/habits");
    await $("div.grid section.card .heat").waitForExist();
    await browser.saveScreenshot(path.join(out, "real-habits-1920.png"));
  });
});
