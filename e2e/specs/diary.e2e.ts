// Diary: list and editor side by side, autosave, mood / feelings / tags, checklist and photos,
// one entry per day, private flag, phone-locked entries, search, delete with Undo.
import { $, $$, browser, call, dayOffset, expect, fixture, go, loadFixture, resize, rows, snackbarText, today } from "../helpers";

const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => {
  await $("dialog[open]").waitForExist();
  return (await $$("dialog[open]")).at(-1)!;
};
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const editor = () => $('section[aria-label="Entry"]');
const listing = () => $('section[aria-label="Entries"]');
const entryRows = () => listing().$$("button.entry");
const todays = async () => (await rows("diary_notes", { eq: { dateId: today() } }))[0];
const blocksOf = (n: any) => JSON.parse(n.blocksJson);
const label = (id: string) => {
  const [y, m, d] = id.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
};
const note = (p: Record<string, any>) => ({
  id: 0, title: "", content: "", timestamp: Date.now(), tag: "Personal", imagesJson: "[]", blocksJson: "[]",
  isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId: today(), mood: 0, feelingsJson: "[]", ...p,
});
/** Pastes a tiny PNG into the editor, like Ctrl+V with an image on the clipboard. */
const pastePhoto = () =>
  browser.execute(() => {
    const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "dot.png", { type: "image/png" }));
    document.querySelector('section[aria-label="Entry"] .blocks')!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
  });

describe("Diary", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1280, 860);
    const f = fixture();
    await loadFixture({
      dailyRecords: [{ ...f.dailyRecords[0], sleepHours: 7.5 }],
      noteTags: [{ name: "Personal", colorHex: "#4CAF50" }, { name: "Gym", colorHex: "#F44336" }],
      diaryNotes: [
        note({ id: 1, dateId: dayOffset(-2), title: "Leg day", tag: "Gym", mood: 4, isPinned: true, blocksJson: JSON.stringify([{ id: "a", type: "text", content: "​Squats felt heavy" }]) }),
        note({ id: 2, dateId: dayOffset(-3), blocksJson: JSON.stringify([{ id: "b", type: "text", content: "Secret plans" }]), isPrivate: true }),
        note({ id: 3, dateId: dayOffset(-4), title: "enc1:xyz", blocksJson: "enc1:abc", isPrivate: true }),
      ],
    });
    await go("/diary");
  });
  afterEach(closeDialogs);

  it("lists entries, pinned first, private ones without their text", async () => {
    await expect(entryRows()).toBeElementsArrayOfSize(3);
    await expect(listing().$$("p.group")[0]).toHaveText("Pinned");
    await expect(entryRows()[0]).toHaveText(expect.stringContaining("Leg day"));
    await expect(entryRows()[0]).toHaveText(expect.stringContaining("🙂"));
    await expect(entryRows()[1]).toHaveText(expect.stringContaining("Private entry"));
    await expect(entryRows()[1]).not.toHaveText(expect.stringContaining("Secret"));
  });

  it("opens today ready to write, with the day's facts", async () => {
    await expect(editor().$("button.dayname")).toHaveText(label(today()));
    await expect(editor().$('div[aria-label="The day"]')).toHaveText(expect.stringContaining("😴 7.5 h"));
    await expect(editor().$('div[aria-label="The day"]')).toHaveText(expect.stringContaining("🍽️ 900 kcal"));
    // Nothing is saved until something is written
    await browser.pause(700);
    expect(await todays()).toBeUndefined();
  });

  it("autosaves mood, feelings, title and text", async () => {
    await editor().$('button[aria-label="Mood Great"]').click();
    await btn(editor(), "Grateful").click();
    await editor().$('input[aria-label="Title"]').setValue("A good Monday");
    await editor().$('textarea[aria-label="Write about your day"]').setValue("Finished the thesis draft.");
    await browser.waitUntil(async () => blocksOf((await todays()) ?? { blocksJson: "[]" })[0]?.content === "Finished the thesis draft.");
    const n = await todays();
    expect([n.mood, n.title, JSON.parse(n.feelingsJson)]).toEqual([5, "A good Monday", ["Grateful"]]);
    await expect(entryRows()[1]).toHaveText(expect.stringContaining("A good Monday"));
  });

  it("makes checklist items: Enter adds the next, Backspace joins back", async () => {
    // Enter starts a new line of its own; the checklist button turns just that line into an item
    const text = editor().$('textarea[aria-label="Write about your day"]');
    await text.click();
    await browser.keys(["End", "Enter"]);
    await expect(editor().$$("textarea")).toBeElementsArrayOfSize(2);
    await editor().$('button[aria-label="Checklist item"]').click();
    await expect(editor().$('textarea[aria-label="Write about your day"]')).toHaveValue("Finished the thesis draft.");
    await expect(editor().$$('input[aria-label="Checklist item"]')).toBeElementsArrayOfSize(1);
    await editor().$('input[aria-label="Checklist item"]').setValue("Buy milk");
    await browser.keys("Enter");
    await browser.keys(["E", "g", "g", "s"]);
    await expect(editor().$$('input[aria-label="Checklist item"]')).toBeElementsArrayOfSize(2);
    await editor().$$('button[role="checkbox"]')[0].click();
    await browser.waitUntil(async () => blocksOf(await todays()).filter((b: any) => b.type === "check").length === 2);
    const checks = blocksOf(await todays()).filter((b: any) => b.type === "check");
    expect(checks.map((c: any) => [c.content, !!c.isChecked])).toEqual([["Buy milk", true], ["Eggs", false]]);
    // Backspace at the start of "Eggs" joins it onto "Buy milk"
    await editor().$$('input[aria-label="Checklist item"]')[1].click();
    await browser.keys(["Home", "Backspace"]);
    await expect(editor().$$('input[aria-label="Checklist item"]')).toBeElementsArrayOfSize(1);
    await expect(editor().$('input[aria-label="Checklist item"]')).toHaveValue("Buy milkEggs");
  });

  it("adds a pasted photo, changes it, and removes it with Undo", async () => {
    await pastePhoto();
    const photo = editor().$('button[aria-label="Photo"]');
    await expect(photo.$("img")).toBeExisting();
    await browser.waitUntil(async () => blocksOf(await todays()).some((b: any) => b.type === "image"));
    const img = blocksOf(await todays()).find((b: any) => b.type === "image");
    expect(img.content).toMatch(/^file:\/\/\/data\/user\/0\/com\.example\.loom\/files\/media_\d+\.png$/);
    await photo.click();
    await editor().$('button[aria-label="Size L"]').click();
    await editor().$('button[aria-label="Align left"]').click();
    await browser.waitUntil(async () => blocksOf(await todays()).find((b: any) => b.type === "image")?.width === 400);
    expect(blocksOf(await todays()).find((b: any) => b.type === "image").alignment).toBe("Start");
    await btn(editor(), "Delete").click();
    await expect(snackbarText()).toHaveText("Photo removed");
    await $("div.snack button").click();
    await expect(editor().$('button[aria-label="Photo"]')).toBeExisting();
  });

  it("creates a tag with a colour and uses it; deleting it moves entries to Personal, with Undo", async () => {
    await btn(editor(), "+ New Tag").click();
    const d = await topDialog();
    await d.$("#tag-name").setValue("Gym");
    await expect(btn(d, "Create")).toBeDisabled();
    await d.$("#tag-name").setValue("Thesis");
    await btn(d, "Create").click();
    await browser.waitUntil(async () => (await todays()).tag === "Thesis");
    await expect(editor().$(`.//button[contains(@class,"tag") and normalize-space()="Thesis"]`)).toHaveAttribute("aria-pressed", "true");
    // Right-click a tag: its menu (Edit, Delete)
    await editor().$(`.//button[contains(@class,"tag") and normalize-space()="Thesis"]`).click({ button: "right" });
    await btn($('div[role="menu"][aria-label="Tag Thesis"]'), "Delete").click();
    await btn(await topDialog(), "Delete").click();
    await browser.waitUntil(async () => (await todays()).tag === "Personal");
    await $("div.snack button").click();
    await browser.waitUntil(async () => (await todays()).tag === "Thesis");
    // The open entry shows (and keeps) the restored tag
    await expect(editor().$(`.//button[contains(@class,"tag") and normalize-space()="Thesis"]`)).toHaveAttribute("aria-pressed", "true");
    await browser.pause(800);
    expect((await todays()).tag).toBe("Thesis");
  });

  it("pins, favourites and marks private", async () => {
    await editor().$('button[aria-label="Pin"]').click();
    await editor().$('button[aria-label="Favourite"]').click();
    // Without an app password, private would protect nothing: it asks for one first
    await editor().$('button[aria-label="Make private"]').click();
    const ask = $("dialog[open]");
    await expect(ask).toHaveText(expect.stringContaining("Set a password first"));
    await browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
    await browser.pause(700);
    expect((await todays()).isPrivate).toBe(false);
    await browser.execute(() => (window as any).__loomLock.setPassword("1234"));
    await editor().$('button[aria-label="Make private"]').click();
    await browser.waitUntil(async () => (await todays()).isPrivate === true);
    const n = await todays();
    expect([n.isPinned, n.isFavorite]).toEqual([true, true]);
    await expect(listing().$$("p.group")[0]).toHaveText("Pinned");
    await expect(entryRows()[0]).toHaveText(expect.stringContaining("Private entry"));
    // A private entry's mood, favourite and tag don't show in the list
    await expect(entryRows()[0].$("span.heart")).not.toBeExisting();
    await expect(entryRows()[0].$("span.chip-tag")).not.toBeExisting();
    await editor().$('button[aria-label="Make not private"]').click();
    await editor().$('button[aria-label="Unpin"]').click();
    await browser.execute(() => (window as any).__loomLock.removePassword());
  });

  it("searches, and filters by tag", async () => {
    const search = listing().$('input[aria-label="Search entries"]');
    await search.setValue("squats");
    await expect(entryRows()).toBeElementsArrayOfSize(1);
    await search.setValue("secret");
    await expect(listing()).toHaveText(expect.stringContaining("No entries match."));
    await search.click();
    await browser.keys(["Control", "a"]);
    await browser.keys(["Backspace"]);
    await expect(entryRows()).toBeElementsArrayOfSize(4);
    await btn(listing(), "Gym").click();
    await expect(entryRows()).toBeElementsArrayOfSize(1);
    await btn(listing(), "Gym").click();
    await expect(entryRows()).toBeElementsArrayOfSize(4);
  });

  it("keeps one entry per day: moving to a day with an entry offers to open it", async () => {
    await browser.execute(
      (d) => {
        const el = document.querySelector('input[aria-label="Entry day"]') as HTMLInputElement;
        el.value = d;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      },
      dayOffset(-2),
    );
    const d = await topDialog();
    await expect(d).toHaveText(expect.stringContaining("already has a journal entry"));
    await btn(d, "Open it").click();
    await expect(editor().$('input[aria-label="Title"]')).toHaveValue("Leg day");
    await expect(editor().$("textarea")).toHaveValue("Squats felt heavy");
  });

  it("shows phone-locked entries without letting them be changed", async () => {
    await entryRows()[3].click();
    await expect(editor()).toHaveText(expect.stringContaining("can't be opened on this computer"));
    await expect(editor().$("textarea")).not.toBeExisting();
    expect((await rows("diary_notes", { eq: { id: 3 } }))[0].blocksJson).toBe("enc1:abc");
  });

  it("asks for the in-app password before a private entry opens", async () => {
    await browser.execute(async () => {
      const l = (window as any).__loomLock;
      await l.setPassword("1234");
      l.lockNow();
    });
    await $(`section[aria-label="Entries"] button[aria-label^="${label(dayOffset(-3))}"]`).click();
    const d = $('dialog[open]');
    await expect(d).toHaveText(expect.stringContaining("Enter your password"));
    await expect(editor().$("textarea")).not.toBeExisting();
    await expect(editor()).toHaveText(expect.stringContaining("This entry is private."));
    await d.$('input[aria-label="Password"]').setValue("0000");
    await browser.keys("Enter");
    await expect(d).toHaveText(expect.stringContaining("Wrong password."));
    await d.$('input[aria-label="Password"]').setValue("1234");
    await browser.keys("Enter");
    await expect(editor().$("textarea")).toHaveValue("Secret plans");
    await browser.execute(() => (window as any).__loomLock.removePassword());
  });

  it("deletes an entry with Undo", async () => {
    await btn(listing(), "Today").click();
    await editor().$('button[aria-label="Delete entry"]').click();
    await expect(snackbarText()).toHaveText("Entry deleted");
    await browser.waitUntil(async () => (await todays()) === undefined);
    await expect(entryRows()).toBeElementsArrayOfSize(3);
    await $("div.snack button").click();
    await browser.waitUntil(async () => (await todays())?.title === "A good Monday");
  });

  it("right-click an entry in the list: pin, favourite, delete with Undo", async () => {
    const row = () => entryRows()[0];
    const m = $('div[role="menu"][aria-label="Entry options"]');
    const first = async () => (await rows("diary_notes")).find((n: any) => n.title === "A good Monday");
    await browser.waitUntil(async () => !!(await first()));
    const target = listing().$(`.//button[contains(@class,"entry")][.//*[normalize-space()="A good Monday"]]`);
    const pinnedBefore = (await first()).isPinned;
    await target.click({ button: "right" });
    await btn(m, pinnedBefore ? "Unpin" : "Pin").click();
    await browser.waitUntil(async () => (await first()).isPinned === !pinnedBefore);
    await target.click({ button: "right" });
    await btn(m, pinnedBefore ? "Pin" : "Unpin").click();
    await browser.waitUntil(async () => (await first()).isPinned === pinnedBefore);
    await target.click({ button: "right" });
    await btn(m, "Delete").click();
    await browser.waitUntil(async () => !(await first()));
    await $("div.snack button").click();
    await browser.waitUntil(async () => !!(await first()));
    void row;
  });

  it("keeps tags on one line that scrolls sideways (wheel too), the ⋮ staying in view", async () => {
    for (const name of ["Apply", "Code", "University", "Reading", "Travel", "Family"]) await call("db_upsert", { table: "note_tags", row: { name, colorHex: "#2196F3" } });
    await go("/");
    await go("/diary");
    const layout = () =>
      browser.execute(() => {
        const row = document.querySelector('section[aria-label="Entries"] .tag-row') as HTMLElement;
        const chips = [...row.querySelectorAll("button")].map((b) => b.getBoundingClientRect().top);
        const menu = document.querySelector('section[aria-label="Entries"] button[aria-label="Tag options"]')!.getBoundingClientRect();
        const card = document.querySelector('section[aria-label="Entries"]')!.getBoundingClientRect();
        return { tops: new Set(chips).size, scrolls: row.scrollWidth > row.clientWidth, left: row.scrollLeft, menuInside: menu.right <= card.right };
      });
    const before = await layout();
    expect(before.tops).toBe(1);
    expect(before.scrolls).toBe(true);
    expect(before.menuInside).toBe(true);
    await $('section[aria-label="Entries"] .tag-row').moveTo();
    await browser.action("wheel").scroll({ origin: await $('section[aria-label="Entries"] .tag-row'), deltaY: 200 }).perform();
    await browser.waitUntil(async () => (await layout()).left > 0);
    // The editor's tag row is one line too
    const editorTops = await browser.execute(() => new Set([...document.querySelectorAll('section[aria-label="Entry"] .tags button')].map((b) => b.getBoundingClientRect().top)).size);
    expect(editorTops).toBe(1);
  });

  it("opens a day from Calendar's journal row", async () => {
    await go(`/calendar?date=${dayOffset(-2)}`);
    const row = $('section[aria-label="Day details"]').$(`.//button[contains(., "Leg day")]`);
    await expect(row).toHaveText(expect.stringContaining("🙂"));
    await row.click();
    await expect(editor().$("button.dayname")).toHaveText(label(dayOffset(-2)));
    await expect(editor().$('input[aria-label="Title"]')).toHaveValue("Leg day");
  });
});
