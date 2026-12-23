import { $, $$, browser, call, expect, go, loadFixture, rows } from "../helpers";

// The Sync window against a stand-in phone running inside the app (test builds only), over a real
// local connection: pairing with the code, a sync both ways, then a conflict chosen in the window.

const btn = (text: string) => $(`.//button[normalize-space()="${text}"]`);

const task = (id: number, title: string) => ({
  id, title, description: "", targetDate: "", isCompleted: false, status: "TODO", priority: 0, tagsJson: "[]", sectionId: 0,
  subtasksJson: "[]", isRecurring: false, recurringInterval: "NONE", completionDateMillis: 0,
});

/** Starts the test phone without waiting (the window must stay clickable meanwhile) */
const startPhone = (args: Record<string, any>) =>
  browser.execute((a: any) => {
    (window as any).__phone = null;
    (window as any).__TAURI_INTERNALS__.invoke("test_fake_phone", a).then(
      (r: any) => ((window as any).__phone = r),
      (e: any) => ((window as any).__phone = { __error: String(e) }),
    );
  }, args);
const phoneResult = async () => {
  await browser.waitUntil(() => browser.execute(() => (window as any).__phone !== null), { timeout: 20_000 });
  return browser.execute(() => (window as any).__phone);
};

describe("Sync with the phone", () => {
  let pairing: [string, string];
  let phoneData: any;

  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await loadFixture();
    await go("/settings");
  });

  it("pairs with the code and syncs both ways", async () => {
    await $("#sync").scrollIntoView();
    await btn("Pair your phone").click();
    const code = await $('[data-testid="sync-code"]');
    await code.waitForDisplayed();
    const digits = (await code.getText()).replace(/\s/g, "");
    expect(digits).toMatch(/^\d{6}$/);
    const { port } = await call<any>("sync_info");
    const laptopTasks = (await rows("tasks")).length;

    await startPhone({ port, code: digits, pairing: null, data: { tasks: [task(1, "Bought on the phone")] } });
    const r = await phoneResult();
    expect(r.__error).toBeUndefined();
    pairing = r.pairing;
    phoneData = r.data;
    await $('[data-testid="sync-done"]').waitForDisplayed();
    // The phone got the laptop's tasks, the laptop got the phone's
    expect(phoneData.tasks.length).toBe(laptopTasks + 1);
    expect((await rows("tasks")).some((t) => t.title === "Bought on the phone")).toBe(true);
    await btn("Done").click();
    await expect($('[data-testid="sync-paired"]')).toHaveText(expect.stringContaining("Paired with Test phone"));
  });

  it("asks which to keep when the same thing changed on both", async () => {
    const mine = (await rows("tasks")).find((t) => t.title === "Bought on the phone");
    await call("db_upsert", { table: "tasks", row: { ...mine, title: "Changed on the laptop" } });
    const theirs = phoneData.tasks.find((t: any) => t.title === "Bought on the phone");
    theirs.title = "Changed on the phone";

    await btn("Sync now").click();
    await $(".//div[contains(@class,'wait')][contains(., 'Waiting for your phone')]").waitForDisplayed();
    const { port } = await call<any>("sync_info");
    await startPhone({ port, code: null, pairing, data: phoneData });

    const conflict = await $('[data-testid="conflict"]');
    await conflict.waitForDisplayed({ timeout: 10_000 });
    expect(await $$('[data-testid="conflict"]').length).toBe(1);
    await expect(conflict.$("h3")).toHaveText("Task “Changed on the laptop”");
    await expect(btn("1 left to choose")).toBeDisabled();
    await conflict.$(".//button[normalize-space()=\"Keep phone's\"]").click();
    await btn("Save on both").click();

    const r = await phoneResult();
    expect(r.__error).toBeUndefined();
    await $('[data-testid="sync-done"]').waitForDisplayed();
    expect(r.data.tasks.some((t: any) => t.title === "Changed on the phone")).toBe(true);
    const titles = (await rows("tasks")).map((t) => t.title);
    expect(titles).toContain("Changed on the phone");
    expect(titles).not.toContain("Changed on the laptop");
    await btn("Done").click();
  });

  it("closing the window stops listening, and unpairing asks for a code again", async () => {
    await go("/settings");
    await $("#sync").scrollIntoView();
    await btn("Sync now").click();
    await $(".//div[contains(@class,'wait')][contains(., 'Waiting for your phone')]").waitForDisplayed();
    await btn("Close").click();
    await browser.waitUntil(async () => !(await call<any>("sync_info")).open, { timeout: 5000 });
    await btn("Unpair").click();
    await $(".//dialog[@open]//button[normalize-space()='Unpair']").click();
    await btn("Pair your phone").waitForDisplayed();
  });
});
