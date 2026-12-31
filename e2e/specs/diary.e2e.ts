// Diary: list and editor side by side (an empty page first), autosave, mood / feelings / tag in one row,
// checklist items and photos (drag to move, corner to resize), voice notes going with their entry,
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
const blank = () => $('section[aria-label="No entry open"]');
const openMenu = () => $("div.menu");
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
  /** Opens today's entry from the list */
  const openToday = async () => {
    await listing().$(`button[aria-label^="${label(today())}"]`).click();
    await expect(editor().$("button.dayname")).toHaveText(label(today()));
  };

  it("lists entries, pinned first, private ones without their text", async () => {
    await expect(entryRows()).toBeElementsArrayOfSize(3);
    await expect(listing().$$("p.group")[0]).toHaveText("Pinned");
    await expect(entryRows()[0]).toHaveText(expect.stringContaining("Leg day"));
    // The mood shows as its icon
    await expect(entryRows()[0].$("svg.ui-icon")).toBeExisting();
    await expect(entryRows()[1]).toHaveText(expect.stringContaining("Private entry"));
    await expect(entryRows()[1]).not.toHaveText(expect.stringContaining("Secret"));
  });

  it("starts on an empty page; Write about today opens today with the day's facts", async () => {
    await expect(blank()).toBeExisting();
    await expect(editor()).not.toBeExisting();
    await expect(btn(listing(), "Today")).toBeExisting();
    await btn(blank(), "Write about today").click();
    await expect(editor().$("button.dayname")).toHaveText(label(today()));
    // Today is open: no "+ Today", and no checklist or "photos side by side" controls
    await expect(btn(listing(), "Today")).not.toBeExisting();
    await expect(editor().$('button[aria-label="Checklist item"]')).not.toBeExisting();
    await expect(editor()).not.toHaveText(expect.stringContaining("side by side"));
    await expect(editor().$('div[aria-label="The day"]')).toHaveText(expect.stringContaining("7.5 h"));
    await expect(editor().$('div[aria-label="The day"]')).toHaveText(expect.stringContaining("900 kcal"));
    // Nothing is saved until something is written
    await browser.pause(700);
    expect(await todays()).toBeUndefined();
  });

  it("autosaves mood, feelings, title and text", async () => {
    await editor().$('button[aria-label="Mood Great"]').click();
    // Feelings: a dropdown in the same row
    await editor().$('button[aria-label="Feelings"]').click();
    await btn(openMenu(), "Grateful").click();
    await browser.keys("Escape");
    await expect(editor().$('button[aria-label="Feelings"]')).toHaveText("Grateful");
    await editor().$('input[aria-label="Title"]').setValue("A good Monday");
    await editor().$('textarea[aria-label="Write about your day"]').setValue("Finished the thesis draft.");
    await browser.waitUntil(async () => blocksOf((await todays()) ?? { blocksJson: "[]" })[0]?.content === "Finished the thesis draft.");
    const n = await todays();
    expect([n.mood, n.title, JSON.parse(n.feelingsJson)]).toEqual([5, "A good Monday", ["Grateful"]]);
    await expect(entryRows()[1]).toHaveText(expect.stringContaining("A good Monday"));
    // The mood, feelings and tag share one line
    const tops = await browser.execute(() => new Set([...document.querySelectorAll('section[aria-label="Entry"] .top-row > *')].map((b) => Math.round(b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2))).size);
    expect(tops).toBe(1);
  });

  it("checklist items (from the phone): Enter adds the next, Backspace joins back", async () => {
    await call("db_upsert", { table: "diary_notes", row: note({ id: 1, dateId: dayOffset(-2), title: "Leg day", tag: "Gym", mood: 4, isPinned: true, blocksJson: JSON.stringify([{ id: "a", type: "text", content: "Squats felt heavy" }, { id: "c1", type: "check", content: "Buy milk", isChecked: false }]) }) });
    // Written straight to the database: the page reads it again
    await go("/");
    await go("/diary");
    await listing().$(`button[aria-label^="${label(dayOffset(-2))}"]`).click();
    const items = () => editor().$$('input[aria-label="Checklist item"]');
    await expect(items()).toBeElementsArrayOfSize(1);
    await items()[0].click();
    await browser.keys(["End", "Enter"]);
    await browser.keys(["E", "g", "g", "s"]);
    await expect(items()).toBeElementsArrayOfSize(2);
    await editor().$$('button[role="checkbox"]')[0].click();
    const leg = async () => (await rows("diary_notes", { eq: { id: 1 } }))[0];
    const checks = async () => blocksOf(await leg()).filter((b: any) => b.type === "check");
    await browser.waitUntil(async () => (await checks()).length === 2 && !!(await checks())[0].isChecked);
    expect((await checks()).map((c: any) => [c.content, !!c.isChecked])).toEqual([["Buy milk", true], ["Eggs", false]]);
    // Backspace at the start of "Eggs" joins it onto "Buy milk"
    await items()[1].click();
    await browser.keys(["Home", "Backspace"]);
    await expect(items()).toBeElementsArrayOfSize(1);
    await expect(items()[0]).toHaveValue("Buy milkEggs");
    await openToday();
  });

  it("adds a pasted photo, changes it, and removes it with Undo", async () => {
    await pastePhoto();
    const photo = editor().$('button[aria-label="Photo"]');
    await expect(photo.$("img")).toBeExisting();
    await browser.waitUntil(async () => blocksOf(await todays()).some((b: any) => b.type === "image"));
    const img = blocksOf(await todays()).find((b: any) => b.type === "image");
    expect(img.content).toMatch(/^file:\/\/\/data\/user\/0\/com\.example\.loom\/files\/media_\d+\.png$/);
    await photo.click();
    const image = async () => blocksOf(await todays()).find((b: any) => b.type === "image");
    // The corner makes it any size (the shape stays)
    await browser.action("pointer").move({ origin: editor().$(".grip") }).down().move({ origin: "pointer", x: 120, y: 0, duration: 200 }).up().perform();
    await browser.waitUntil(async () => (await image())?.width > 330, { timeoutMsg: "photo not resized" });
    expect((await image()).height).toBe((await image()).width);
    // Left: the text flows beside it
    await editor().$('button[aria-label="Align left"]').click();
    await browser.waitUntil(async () => (await image())?.alignment === "Start");
    expect(await browser.execute(() => getComputedStyle(document.querySelector('section[aria-label="Entry"] .photo')!).float)).toBe("left");
    // Dragged above the first line, it becomes the first block
    const first = editor().$(".tw");
    const h = (await first.getSize()).height;
    await browser.action("pointer").move({ origin: photo }).down().move({ origin: first, x: 0, y: -Math.floor(h / 2) + 2, duration: 300 }).up().perform();
    await browser.waitUntil(async () => blocksOf(await todays())[0].type === "image", { timeoutMsg: "photo not moved" });
    await btn(editor(), "Delete").click();
    await expect(snackbarText()).toHaveText("Photo removed");
    await $("div.snack button").click();
    await expect(editor().$('button[aria-label="Photo"]')).toBeExisting();
  });

  it("creates a tag and adds it (several tags; the first gives the colour); deleting it moves entries to Personal, with Undo", async () => {
    const tagPick = () => editor().$('button[aria-label^="Tags: "]');
    const extras = async () => {
      const id = (await todays()).id;
      return (await browser.execute(() => (window as any).__loom.prefs.json("journal_tags", {})))[String(id)] ?? [];
    };
    await tagPick().click();
    await btn(openMenu(), "New tag…").click();
    const d = await topDialog();
    await d.$("#tag-name").setValue("Gym");
    await expect(btn(d, "Create")).toBeDisabled();
    await d.$("#tag-name").setValue("Thesis");
    await btn(d, "Create").click();
    // Added next to the tag it had
    await browser.waitUntil(async () => (await extras()).includes("Thesis"), { timeoutMsg: "tag not added" });
    expect((await todays()).tag).toBe("Personal");
    await expect(tagPick()).toHaveAttribute("aria-label", "Tags: Personal, Thesis");
    // Unpicking the first: the next one gives the colour (and is what the phone sees)
    await tagPick().click();
    await openMenu().$(`.//button[contains(normalize-space(),"Personal")]`).click();
    await browser.waitUntil(async () => (await todays()).tag === "Thesis", { timeoutMsg: "first tag not moved" });
    await expect(tagPick()).toHaveAttribute("aria-label", "Tags: Thesis");
    // Right-click a tag in the dropdown: its menu (Edit, Delete)
    await openMenu().$(`.//button[normalize-space()="Thesis"]`).click({ button: "right" });
    await btn($('div[role="menu"][aria-label="Tag Thesis"]'), "Delete").click();
    await btn(await topDialog(), "Delete").click();
    await browser.waitUntil(async () => (await todays()).tag === "Personal");
    await $("div.snack button").click();
    await browser.waitUntil(async () => (await todays()).tag === "Thesis");
    // The open entry shows (and keeps) the restored tag
    await expect(tagPick()).toHaveAttribute("aria-label", "Tags: Thesis");
    await browser.pause(800);
    expect((await todays()).tag).toBe("Thesis");
    // Renamed from the list while this entry is open: the entry follows, even after more typing
    await btn(listing(), "Thesis").click({ button: "right" });
    await btn($('div[role="menu"][aria-label="Tag Thesis"]'), "Edit").click();
    const e = await topDialog();
    await e.$("#tag-name").setValue("Writing");
    await btn(e, "Save").click();
    await expect(tagPick()).toHaveAttribute("aria-label", "Tags: Writing");
    await editor().$('input[aria-label="Title"]').addValue("!");
    await browser.waitUntil(async () => (await todays()).title === "A good Monday!");
    expect((await todays()).tag).toBe("Writing");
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

  it("deletes an entry with Undo; its voice notes go with it", async () => {
    const voice = () => browser.execute((d) => (window as any).__loom.prefs.json("diary_voice", {})[d] ?? [], today());
    await browser.execute((d) => (window as any).__loom.prefs.setJson("diary_voice", { [d]: [{ url: "file:///data/user/0/com.example.loom/files/media_1.webm", name: "Morning" }] }), today());
    await openToday();
    await expect(editor().$('input[aria-label="Voice note name"]')).toHaveValue("Morning");
    await editor().$('button[aria-label="Delete entry"]').click();
    await expect(snackbarText()).toHaveText("Entry deleted");
    await browser.waitUntil(async () => (await todays()) === undefined);
    await expect(entryRows()).toBeElementsArrayOfSize(3);
    await expect(blank()).toBeExisting();
    expect(await voice()).toEqual([]);
    // A new entry for that day doesn't bring the old voice note back
    await btn(listing(), "Today").click();
    await expect(editor().$('input[aria-label="Voice note name"]')).not.toBeExisting();
    await $("div.snack button").click();
    await browser.waitUntil(async () => (await todays())?.title === "A good Monday!");
    await browser.waitUntil(async () => (await voice()).length === 1);
  });

  it("shows voice notes an older version kept in laptop settings; changing the day moves them to the backed-up list", async () => {
    await browser.execute((d) => (window as any).__loom.laptop.setJson("diary_voice", { [d]: [{ url: "file:///media/web_1.m4a", name: "From iPhone" }] }), today());
    await openToday();
    const names = () => editor().$$('input[aria-label="Voice note name"]');
    await browser.waitUntil(async () => (await names().length) === 2);
    await expect(names()[1]).toHaveValue("From iPhone");
    await editor().$('button[aria-label="Remove From iPhone"]').click();
    await browser.waitUntil(async () => (await names().length) === 1);
    const left = await browser.execute((d) => [(window as any).__loom.prefs.json("diary_voice", {})[d], (window as any).__loom.laptop.json("diary_voice", {})[d]], today());
    expect(left[0].map((v: any) => v.name)).toEqual(["Morning"]);
    expect(left[1] ?? null).toBeNull();
  });

  it("right-click an entry in the list: pin, favourite, delete with Undo", async () => {
    const row = () => entryRows()[0];
    const m = $('div[role="menu"][aria-label="Entry options"]');
    const first = async () => (await rows("diary_notes")).find((n: any) => n.title === "A good Monday!");
    await browser.waitUntil(async () => !!(await first()));
    const target = listing().$(`.//button[contains(@class,"entry")][.//*[normalize-space()="A good Monday!"]]`);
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
        const menu = document.querySelector('section[aria-label="Entries"] button[aria-label="New tag"]')!.getBoundingClientRect();
        const card = document.querySelector('section[aria-label="Entries"]')!.getBoundingClientRect();
        return { tops: new Set(chips).size, scrolls: row.scrollWidth > row.clientWidth, left: row.scrollLeft, menuInside: menu.right <= card.right, level: Math.abs(menu.top - chips[0]) <= 1 };
      });
    await browser.waitUntil(async () => (await layout()).tops === 1 && (await layout()).scrolls, { timeoutMsg: "tags not shown" });
    const before = await layout();
    expect(before.tops).toBe(1);
    expect(before.scrolls).toBe(true);
    expect(before.menuInside).toBe(true);
    expect(before.level).toBe(true);
    await $('section[aria-label="Entries"] .tag-row').moveTo();
    await browser.action("wheel").scroll({ origin: await $('section[aria-label="Entries"] .tag-row'), deltaY: 200 }).perform();
    await browser.waitUntil(async () => (await layout()).left > 0);
    // The page opened empty; the editor's mood / feelings / tag row stays one line with many tags
    await openToday();
    const editorRow = await browser.execute(() => (document.querySelector('section[aria-label="Entry"] .top-row') as HTMLElement).getBoundingClientRect().height);
    expect(editorRow).toBeLessThan(50);
  });

  it("opens a day from Calendar's journal row", async () => {
    await go(`/calendar?date=${dayOffset(-2)}`);
    const row = $('section[aria-label="Day details"]').$(`.//button[contains(., "Leg day")]`);
    await expect(row.$("svg.ui-icon")).toBeExisting();
    await row.click();
    await expect(editor().$("button.dayname")).toHaveText(label(dayOffset(-2)));
    await expect(editor().$('input[aria-label="Title"]')).toHaveValue("Leg day");
  });
});
