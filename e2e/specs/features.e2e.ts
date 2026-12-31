// New features (Loom Test Features): shortcuts and search, the Tasks page, reminders, and more as they come.
import { $, $$, browser, call, card, expect, go, loadFixture, resize, rows, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => {
  await browser.waitUntil(async () => (await $$("dialog[open]").length) > 0);
  return (await $$("dialog[open]")).at(-1)!;
};
const pref = async (key: string, store = "laptop") => (await call<any[]>("prefs_all", { store })).find((p) => p.key === key)?.value;

describe("New features", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 820);
    await loadFixture();
  });
  afterEach(async () => {
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
  });

  describe("shortcuts and search", () => {
    it("Ctrl+K finds a task and opens it in Home's editor", async () => {
      await go("/");
      await browser.keys(["Control", "k", "Control"]);
      const d = await topDialog();
      await d.$('input[aria-label="Search everything"]').setValue("Weekly");
      const hit = d.$(".//button[@role='option'][contains(., 'Weekly review')]");
      await hit.waitForExist({ timeout: 5000 });
      await hit.click();
      const e = await topDialog();
      await expect(e.$('input[placeholder="Title"]')).toHaveValue("Weekly review");
    });
    it("? shows every shortcut", async () => {
      await go("/");
      await browser.keys("?");
      await expect(await topDialog()).toHaveText(expect.stringContaining("Ctrl K"));
    });
  });

  describe("Tasks", () => {
    it("a reminder is kept with the task", async () => {
      await go("/");
      await card("Tasks & Deadlines").$(".//span[contains(@class,'title') and normalize-space()='Due today task']").click();
      const d = await topDialog();
      await d.$('select[aria-label="Remind me"]').selectByAttribute("value", "60");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse((await pref("task_reminders")) ?? "{}")["2"]?.before === 60);
    });
  });

  describe("Health extras", () => {
    it("shows pounds with Imperial units", async () => {
      await go("/settings");
      await $(".//button[@role='radio'][normalize-space()='Imperial (lb, ft and in)']").click();
      await $(".//*[normalize-space()='Click to set your age, height and weight']").click();
      await expect(await topDialog()).toHaveText(expect.stringContaining("Weight (lb)"));
      await browser.keys("Escape");
      await $(".//button[@role='radio'][normalize-space()='Metric (kg, cm)']").click();
      await browser.waitUntil(async () => (await pref("units")) === "metric");
      await go("/health");
    });
  });

  describe("Habits", () => {
    const habitCard = () => $('section.card[aria-label="Read 20 min"]');
    it("shows statistics", async () => {
      await go("/habits");
      await habitCard().$('button[aria-label="Options for Read 20 min"]').click();
      await $(".//button[normalize-space()='Statistics']").click();
      const d = await topDialog();
      await expect(d).toHaveText(expect.stringContaining("Longest streak"));
      await expect(d.$$(".mday").length).resolves.toBeGreaterThan(27);
    });
  });

  describe("Spaces and privacy", () => {
    const note = (p: Record<string, any>) => ({ id: 0, title: "", content: "", timestamp: Date.now(), tag: "Personal", imagesJson: "[]", blocksJson: "[]", isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: today(), mood: 0, feelingsJson: "[]", ...p });
    const space = (id: string, title: string, blocks: any[], p: Record<string, any> = {}) => ({ id, title, icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, blocks, ...p });
    const text = (id: string, content: string) => ({ id, type: "TEXT", content, textFormats: [], children: [] });
    before(async () => {
      const lastYear = `${Number(today().slice(0, 4)) - 1}${today().slice(4)}`;
      await loadFixture({
        diaryNotes: [note({ id: 1, dateId: lastYear, blocksJson: JSON.stringify([{ id: "b", type: "text", content: "A year ago today" }]), isFavorite: true }), note({ id: 2, dateId: today(), title: "Secret", blocksJson: JSON.stringify([{ id: "c", type: "text", content: "Hidden words" }]), isPrivate: true })],
        notionSpaces: [space("P", "Parent", [text("t1", "apples and apples"), { id: "l", type: "SPACE", url: "C", content: "Child", children: [] }]), space("C", "Child", [text("t2", "inside")]), space("S", "Secret space", [text("t3", "classified")], { isPrivate: true })],
      });
    });
    it("a linked space is listed only under its parent, with breadcrumbs", async () => {
      await go("/spaces?id=C");
      await expect($('nav[aria-label="Where this space is"]')).toHaveText(expect.stringContaining("Parent"));
      const top = await browser.execute(() => [...document.querySelectorAll('nav[aria-label="Spaces"] > .item-row .name')].map((e) => e.textContent));
      expect(top).not.toContain("Child");
    });
    it("finds and replaces in a space with one Undo", async () => {
      await go("/spaces?id=P");
      await $('section[aria-label="Space"] [data-block-text="t1"]').waitForExist();
      await browser.execute(() => window.dispatchEvent(new CustomEvent("loom:find", { cancelable: true })));
      await $('input[aria-label="Find"]').setValue("apples");
      await expect($(".find .count")).toHaveText("1 of 2");
      await $('input[aria-label="Replace with"]').setValue("pears");
      await btn($(".find"), "All").click();
      await browser.waitUntil(async () => (await call<any[]>("space_blocks_get", { spaceId: "P" }))[0].content === "pears and pears");
    });
    it("encrypts private things with the password", async () => {
      await browser.keys("Escape");
      await go("/settings");
      await btn($("#privacy"), "Set a password").click();
      let d = await topDialog();
      await d.$("#pw-new").setValue("test1234");
      await d.$("#pw-again").setValue("test1234");
      await btn(d, "Save").click();
      await $('input[aria-label="Encrypt private entries and spaces"]').click();
      d = await topDialog();
      await d.$(".//label[contains(., 'I understand')]/input").click();
      await btn(d, "Encrypt").click();
      await browser.waitUntil(async () => ((await rows("diary_notes")).find((n) => n.id === 2)?.content ?? "").startsWith("LOOMENC1:"), { timeoutMsg: "entry not sealed" });
      await browser.waitUntil(async () => (await call<any[]>("space_blocks_get", { spaceId: "S" }))[0]?.type === "ENCRYPTED", { timeoutMsg: "space not sealed" });
      const sealedSpace = await call<any[]>("space_blocks_get", { spaceId: "S" });
      expect(sealedSpace[0].type).toBe("ENCRYPTED");
      expect(JSON.stringify(sealedSpace)).not.toContain("classified");
      // The salt is copied into the backed-up settings (so the phone can open them with the password)
      const salts = await browser.execute(() => [(window as any).__loom.laptop.str("enc_salt"), (window as any).__loom.prefs.str("enc_salt")]);
      expect(salts[0]).toBeTruthy();
      expect(salts[1]).toBe(salts[0]);
      // Still readable here while unlocked, and plain text again when turned off
      await $('input[aria-label="Encrypt private entries and spaces"]').click();
      await browser.waitUntil(async () => !((await rows("diary_notes")).find((n) => n.id === 2)?.content ?? "").startsWith("LOOMENC1:"), { timeoutMsg: "entry not opened again" });
      await browser.waitUntil(async () => JSON.stringify(await call<any[]>("space_blocks_get", { spaceId: "S" })).includes("classified"), { timeoutMsg: "space not opened again" });
    });
  });
});
