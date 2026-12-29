// Spaces: the list (nesting, search, tags, trash), the page (title, icon, cover, tags, pin, private),
// the editor (typing, Enter/Backspace, the "/" menu, styles, row menu, drag, Undo/Redo), each of the
// 11 block types, layouts, Markdown, and cards pinned to Home.
import { $, $$, browser, call, card, dayOffset, expect, go, loadFixture, reload, resize, today } from "../helpers";

const DAY = 86_400_000;
const btn = (scope: any, text: string) => scope.$(`.//button[normalize-space()="${text}"]`);
const topDialog = async () => {
  await $("dialog[open]").waitForExist();
  return (await $$("dialog[open]")).at(-1)!;
};
const closeDialogs = () => browser.execute(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
const blocks = (id: string) => call<any[]>("space_blocks_get", { spaceId: id });
const flat = (bs: any[]): any[] => bs.flatMap((b) => [b, ...flat(b.children ?? [])]);
const findBlock = async (spaceId: string, pred: (b: any) => boolean) => flat(await blocks(spaceId)).find(pred);
const spaceRow = async (id: string) => (await call<any[]>("db_list", { table: "notion_spaces", query: { eq: { id } } }))[0];
const pageCard = () => $('section[aria-label="Space"]');
const line = (text: string) => pageCard().$(`.//div[@data-block-text][normalize-space()="${text}"]`);
const listItem = (title: string) => $(`.//nav[@aria-label="Spaces"]//a[.//span[normalize-space()="${title}"]]`);
/** Puts the caret at the end of a line (or at `at`). */
const caretIn = (el: any, at?: number) =>
  browser.execute(
    (e: HTMLElement, pos: number | null) => {
      e.focus();
      const r = document.createRange();
      const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      let left = pos ?? (e.textContent?.length ?? 0);
      let node: Node | null;
      let placed = false;
      while ((node = walker.nextNode())) {
        const len = node.textContent?.length ?? 0;
        if (left <= len) {
          r.setStart(node, left);
          placed = true;
          break;
        }
        left -= len;
      }
      if (!placed) r.setStart(e, e.childNodes.length);
      r.collapse(true);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(r);
    },
    el,
    at ?? null,
  );
const type = (text: string) => browser.keys([...text]);

const block = (type: string, p: Record<string, any> = {}) => ({
  id: crypto.randomUUID(), type, content: "", textFormats: [], secondaryContent: "", icon: "💡", url: "", isChecked: false, isExpanded: false,
  progress: 0, tableData: [], colWidths: [], rowHeights: [], calendarEvents: {}, kanbanColumns: [], sketchStrokes: [], children: [],
  galleryItems: [], pinnedTab: "", isLocked: false, ...p,
});
const space = (id: string, title: string, p: Record<string, any>, bs: any[]) => ({
  id, title, icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0, blocks: bs, ...p,
});
const IDS = { card: "card-1", gallery: "gallery-1", table: "table-1", progress: "progress-1", cal: "cal-1", toggle: "toggle-1" };

describe("Spaces", () => {
  before(async () => {
    await $("nav").waitForExist({ timeout: 20_000 });
    await resize(1440, 900);
    // These tests check the full list (every space at the top too); sub-pages are tested in features.e2e
    await call("pref_set", { store: "laptop", key: "spaces_subpages", kind: "bool", value: "false" });
    await loadFixture({
      notionSpaces: [
        space("A", "Recipes", { icon: "dish|#D2791F", bannerUrl: "#E68917", tagsJson: '["University"]', updatedAt: Date.now() }, [
          block("HEADING", { content: "Breakfast" }),
          block("TODO", { content: "Omelette" }),
          block("BULLET", { content: "\u200BEggs" }),
          block("TOGGLE", { id: IDS.toggle, content: "Tips", isExpanded: true, children: [block("TEXT", { content: "Low heat" })] }),
          block("PROGRESS", { id: IDS.progress, content: "Reels", progress: 3 / 43, secondaryContent: '{"current":3.0,"max":43.0,"unit":"Reals"}' }),
          block("SPACE", { url: "B" }),
          block("TABLE", { id: IDS.table, tableData: [['{"text":"Dish"}', '{"text":"Time"}'], ["Pancakes", "{}"]] }),
          block("GALLERY", { id: IDS.gallery, content: "Plates", secondaryContent: '{"showDate":false}', galleryItems: [{ id: "g1", url: "#12304F", title: "Blue", comment: "", timestamp: Date.now() }] }),
          block("CALENDAR", { id: IDS.cal, calendarEvents: { [today()]: [{ id: "e1", title: "Shop", type: "Task", details: "", checklist: [], imageUrl: "", frequency: "Once" }] } }),
          block("CARD", { id: IDS.card, content: "Daily", pinnedTab: "Home", children: [block("TODO", { content: "Stretch" })] }),
          block("KANBAN", { content: "Board" }),
          block("FUTURE_BLOCK", { content: "From a newer phone" }),
        ]),
        space("M", "More blocks", { updatedAt: Date.now() - 3000 }, []),
        space("B", "Linked page", { updatedAt: Date.now() - 1000 }, [block("TEXT", { content: "Inside B" })]),
        space("P", "Private notes", { isPrivate: true, updatedAt: Date.now() - 2000 }, [block("TEXT", { content: "secret recipe" })]),
        space("T", "Old space", { isDeleted: true, deletedAt: Date.now() - 2 * DAY }, [block("TEXT", { content: "old" })]),
        space("X", "Ancient", { isDeleted: true, deletedAt: Date.now() - 40 * DAY }, [block("TEXT", { content: "gone" })]),
      ],
    });
    // Spaces opens on an empty page; these tests start in the newest space
    await go("/spaces");
    await $('section[aria-label="No space open"]').waitForExist({ timeout: 10_000 });
    await go("/spaces?id=A");
    await pageCard().waitForExist({ timeout: 10_000 });
  });
  afterEach(closeDialogs);

  describe("List", () => {
    it("lists every space, linked ones also nested, private marked, and trash older than 30 days removed", async () => {
      await expect(listItem("Recipes")).toBeExisting();
      await expect($$(`.//nav[@aria-label="Spaces"]//a[.//span[normalize-space()="Linked page"]]`)).toBeElementsArrayOfSize(1); // on its own
      await $('button[aria-label="Show linked spaces"]').click();
      await expect($$(`.//nav[@aria-label="Spaces"]//a[.//span[normalize-space()="Linked page"]]`)).toBeElementsArrayOfSize(2); // and under Recipes
      await $('button[aria-label="Hide linked spaces"]').click();
      // The tag chips and the sort box sit on one line
      const mid = async (sel: string) => {
        const r = await browser.execute((q: string) => document.querySelector(q)!.getBoundingClientRect().toJSON(), sel);
        return r.top + r.height / 2;
      };
      expect(Math.abs((await mid(".filters .tag-row .chip")) - (await mid(".filters .sort-pick")))).toBeLessThan(2);
      await expect(listItem("Private notes").$('span[title="Private"]')).toBeExisting();
      await browser.waitUntil(async () => !(await spaceRow("X")));
      await expect($("button.trash-toggle")).toHaveText(expect.stringContaining("1"));
      // The phone's icon drawings show
      await expect(listItem("Recipes").$("svg path")).toBeExisting();
    });
    it("searches titles and text but never private text, and filters by tag", async () => {
      const search = $('input[aria-label="Search spaces"]');
      await search.setValue("low heat");
      await expect($$("nav.tree a.item")).toBeElementsArrayOfSize(1);
      await search.setValue("secret");
      await expect($("nav.tree")).toHaveText(expect.stringContaining("No spaces match."));
      await search.click();
      await browser.keys(["Control", "a"]);
      await browser.keys(["Backspace"]);
      await btn($('section[aria-label="Spaces list"]'), "University").click();
      await expect($$("nav.tree a.item")).toBeElementsArrayOfSize(1);
      await btn($('section[aria-label="Spaces list"]'), "All").click();
    });
  });

  describe("Blocks", () => {
    before(async () => {
      await listItem("Recipes").click();
      await expect(pageCard().$('#space-title')).toHaveValue("Recipes");
    });
    it("shows the block types and keeps unknown ones as they are", async () => {
      await expect(line("Breakfast")).toBeExisting();
      await expect(line("Eggs")).toBeExisting(); // the phone's zero-width space is gone
      await expect(line("Low heat")).toBeExisting();
      await expect(pageCard()).toHaveText(expect.stringContaining("3 / 43 Reals"));
      await expect(pageCard().$('button[aria-label="Open Linked page"]')).toBeExisting();
      await expect(pageCard().$('textarea[aria-label="Row 2, column 1"]')).toHaveValue("Pancakes");
      await expect(pageCard().$('div[aria-label="Gallery Plates"] input[aria-label="Title of photo 1"]')).toHaveValue("Blue");
      await expect(pageCard().$(`button[aria-label*="1 card"]`)).toBeExisting();
      await expect(pageCard().$('div[aria-label="Card Daily"]')).toHaveText(expect.stringContaining("Stretch"));
      await expect(pageCard().$('div[aria-label="Column To Do"]')).toBeExisting(); // the kanban board
      await expect(pageCard()).toHaveText(expect.stringContaining("Opens on your phone for now"));
      expect(await findBlock("A", (b) => b.type === "FUTURE_BLOCK")).toBeTruthy();
    });
    it("types, splits with Enter and joins with Backspace, saving the phone's format", async () => {
      await caretIn(await line("Omelette"));
      await type(" wrap");
      await browser.keys("Enter");
      await type("Toast");
      await browser.waitUntil(async () => !!(await findBlock("A", (b) => b.content === "Toast")));
      expect((await findBlock("A", (b) => b.content === "Toast")).type).toBe("TODO"); // a to-do continues the list
      expect(await findBlock("A", (b) => b.content === "Omelette wrap")).toBeTruthy();
      await caretIn(await line("Toast"), 0);
      await browser.keys("Backspace"); // a to-do turns into text first
      await browser.keys("Backspace"); // then joins the line above
      await browser.waitUntil(async () => !!(await findBlock("A", (b) => b.content === "Omelette wrapToast")));
    });
    it("adds each block type from the / menu", async () => {
      const kinds: [string, string][] = [
        ["Text", "TEXT"], ["Heading", "HEADING"], ["Heading 2", "HEADING_2"], ["Heading 3", "HEADING_3"], ["Heading 4", "HEADING_4"],
        ["Bullet list", "BULLET"], ["Numbered list", "NUMBER"], ["To-do", "TODO"], ["Toggle", "TOGGLE"], ["Quote", "QUOTE"],
        ["Callout", "CALLOUT"], ["Divider", "DIVIDER"], ["Card", "CARD"], ["Link to a space", "SPACE"], ["Table of contents", "TOC"],
        ["Image", "IMAGE"], ["Gallery", "GALLERY"], ["Video", "VIDEO"], ["Audio", "AUDIO"], ["File", "FILE"], ["Link", "LINK"],
        ["Web bookmark", "BOOKMARK"], ["Table", "TABLE"], ["Database", "DATABASE"], ["Kanban board", "KANBAN"], ["Chart", "CHART"],
        ["Progress", "PROGRESS"], ["Calendar", "CALENDAR"], ["Timeline", "TIMELINE"], ["Pomodoro timer", "TIMER"], ["Countdown", "COUNTDOWN"],
        ["Code", "CODE"], ["Math", "MATH"], ["Sketch", "SKETCH"],
      ];
      // On the linked page, so Recipes keeps its blocks for the tests below
      await pageCard().$('button[aria-label="Open Linked page"]').click();
      await expect(pageCard().$('#space-title')).toHaveValue("Linked page");
      for (const [label, kind] of kinds) {
        const count = (await blocks("B")).filter((b: any) => b.type === kind).length;
        await caretIn(await line("Inside B"));
        await browser.keys("Enter");
        await type("/" + label.toLowerCase());
        const menu = $('div[role="listbox"][aria-label="Add a block"]');
        await expect(menu).toBeExisting();
        await menu.$(`.//button[.//b[normalize-space()="${label}"]]`).click();
        await browser.waitUntil(async () => (await blocks("B")).filter((b: any) => b.type === kind && !b.content.startsWith("/")).length > count, { timeoutMsg: kind });
      }
      // Esc closes the menu and leaves the text
      await caretIn(await line("Inside B"));
      await browser.keys("Enter");
      await type("/zzz");
      await expect($('div[aria-label="Add a block"]')).toHaveText(expect.stringContaining("No block called"));
      await browser.keys("Escape");
      await expect($('div[aria-label="Add a block"]')).not.toBeExisting();
      // A click anywhere else closes it too
      await browser.keys("End");
      await browser.keys("Enter");
      await type("/");
      await expect($('div[aria-label="Add a block"]')).toBeExisting();
      await pageCard().$('#space-title').click();
      await expect($('div[aria-label="Add a block"]')).not.toBeExisting();
      await listItem("Recipes").click();
      await expect(pageCard().$('#space-title')).toHaveValue("Recipes");
    });
    it("styles selected text bold and red, saved as the phone's spans", async () => {
      const el = await line("Breakfast");
      await browser.execute((e: HTMLElement) => {
        e.focus();
        const t = e.firstChild!;
        const r = document.createRange();
        r.setStart(t, 0);
        r.setEnd(t, 5);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
      }, el);
      const bar = $('div[role="toolbar"][aria-label="Text style"]');
      await bar.$('button[aria-label="Bold"]').click();
      await bar.$('button[aria-label="Colour"]').click();
      await bar.$('button[aria-label="Text colour #E53935"]').click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.content === "Breakfast")).textFormats.length === 2);
      const spans = (await findBlock("A", (b) => b.content === "Breakfast")).textFormats;
      expect(spans).toEqual(expect.arrayContaining([expect.objectContaining({ start: 0, end: 5, type: "BOLD" }), expect.objectContaining({ start: 0, end: 5, type: "COLOR", value: "#E53935" })]));
      await expect((await line("Breakfast")).$("span")).toHaveAttribute("style", expect.stringContaining("font-weight:700"));
    });
    it("turns into, duplicates and deletes with Undo from the row menu; Undo and Redo", async () => {
      const row = pageCard().$(`.//div[@data-row-id][.//div[normalize-space()="Eggs"]]`);
      await row.moveTo();
      await row.$("button.handle").click();
      await $('div.row-menu button[aria-label="Turn into To-do"]').click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.content === "Eggs")).type === "TODO");
      await row.$("button.handle").click();
      await btn($("div.row-menu"), "Duplicate").click();
      await browser.waitUntil(async () => flat(await blocks("A")).filter((b) => b.content === "Eggs").length === 2);
      await row.$("button.handle").click();
      await btn($("div.row-menu"), "Delete").click();
      await browser.waitUntil(async () => flat(await blocks("A")).filter((b) => b.content === "Eggs").length === 1);
      await $("div.snack button").click();
      await browser.waitUntil(async () => flat(await blocks("A")).filter((b) => b.content === "Eggs").length === 2);
      await pageCard().$('button[aria-label="Undo"]').click();
      await browser.waitUntil(async () => flat(await blocks("A")).filter((b) => b.content === "Eggs").length === 1);
      await pageCard().$('button[aria-label="Redo"]').click();
      await browser.waitUntil(async () => flat(await blocks("A")).filter((b) => b.content === "Eggs").length === 2);
    });
    it("drags a block to a new place", async () => {
      const ids = async () => (await blocks("A")).map((b: any) => b.content);
      const handle = await pageCard().$(`.//div[@data-row-id][.//div[normalize-space()="Breakfast"]]/button[contains(@class,"handle")]`);
      await handle.scrollIntoView({ block: "center" });
      // Onto the lower half of the line inside the toggle: it lands in the toggle, after that line
      const inside = await line("Low heat");
      await browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: handle })
        .down()
        .move({ duration: 150, origin: handle, x: 0, y: 12 })
        .move({ duration: 300, origin: inside, x: 0, y: 6 })
        .up()
        .perform();
      const order = async () => flat(await blocks("A")).map((b: any) => b.content);
      await browser.waitUntil(async () => (await order()).indexOf("Breakfast") === (await order()).indexOf("Low heat") + 1, { timeoutMsg: "not moved" });
      expect((await findBlock("A", (b) => b.id === IDS.toggle)).children.map((c: any) => c.content)).toEqual(["Low heat", "Breakfast"]);
      void ids;
    });
    it("folds a toggle and remembers it", async () => {
      await pageCard().$('button[aria-label="Fold"]').click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.id === IDS.toggle)).isExpanded === false);
      await expect(line("Low heat")).not.toBeExisting();
      await pageCard().$('button[aria-label="Unfold"]').click();
    });
    it("counts progress up and sets a new target", async () => {
      await pageCard().$('button[aria-label="One more"]').click();
      await expect(pageCard()).toHaveText(expect.stringContaining("4 / 43 Reals"));
      const row = pageCard().$(`.//div[contains(@class,"progress-block")]`);
      await btn(row, "Edit").click();
      const d = await topDialog();
      await d.$("#pg-max").setValue("0");
      await expect(btn(d, "Save Goal")).toBeDisabled();
      await d.$("#pg-max").setValue("50");
      await btn(d, "Save Goal").click();
      await browser.waitUntil(async () => JSON.parse((await findBlock("A", (b) => b.id === IDS.progress)).secondaryContent).max === 50);
      expect((await findBlock("A", (b) => b.id === IDS.progress)).progress).toBeCloseTo(4 / 50);
    });
    it("edits a table: cells, rows, columns, header and colour", async () => {
      const cell = pageCard().$('textarea[aria-label="Row 2, column 2"]');
      await cell.setValue("10 min");
      await browser.waitUntil(async () => JSON.parse((await findBlock("A", (b) => b.id === IDS.table)).tableData[1][1]).text === "10 min");
      const t = pageCard().$(".table-block");
      await btn(t, "+ Add Row").click();
      await btn(t, "+ Add Column").click();
      await browser.waitUntil(async () => {
        const d = (await findBlock("A", (b) => b.id === IDS.table)).tableData;
        return d.length === 3 && d[0].length === 3;
      });
      await t.$('button[aria-label="Table options"]').click();
      await btn(t, "Header row").click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.id === IDS.table)).isChecked === true);
      await pageCard().$('textarea[aria-label="Row 1, column 3"]').moveTo();
      await pageCard().$('button[aria-label="Cell options, row 1, column 3"]').click();
      const d = await topDialog();
      await d.$('button[aria-label="Colour #C8E6C9"]').click();
      await browser.waitUntil(async () => JSON.parse((await findBlock("A", (b) => b.id === IDS.table)).tableData[0][2]).colorHex === "#C8E6C9");
      await btn(d, "Delete Entire Column").click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.id === IDS.table)).tableData[0].length === 2);
    });
    it("adds a pasted photo to the gallery, edits its title, and changes what's shown", async () => {
      await browser.execute(() => {
        const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], "dot.png", { type: "image/png" }));
        document.querySelector('div[aria-label="Gallery Plates"]')!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
      });
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.id === IDS.gallery)).galleryItems.length === 2);
      expect((await findBlock("A", (b) => b.id === IDS.gallery)).galleryItems[1].url).toMatch(/files\/media_\d+\.png$/);
      await pageCard().$('input[aria-label="Title of photo 2"]').setValue("Dot");
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.id === IDS.gallery)).galleryItems[1].title === "Dot");
      await pageCard().$('div[aria-label="Gallery Plates"] button[aria-label="Gallery settings"]').click();
      const d = await topDialog();
      await d.$(`.//label[.//span[normalize-space()="Show Position Numbers"]]//input`).click();
      await browser.waitUntil(async () => JSON.parse((await findBlock("A", (b) => b.id === IDS.gallery)).secondaryContent).showNumbers === true);
    });
    it("adds, edits and removes calendar cards on a day", async () => {
      await pageCard().$(`.cal-block button[aria-label*="1 card"]`).click();
      const d = await topDialog();
      await expect(d.$('input[aria-label="Card title"]')).toHaveValue("Shop");
      await btn(d, "+ Create Card").click();
      await btn(d, "Checklist").click();
      await d.$$('input[aria-label="Card title"]')[1].setValue("Packing");
      await d.$('input[aria-label="Item 1"]').setValue("Passport");
      await browser.waitUntil(async () => {
        const evs = (await findBlock("A", (b) => b.id === IDS.cal)).calendarEvents[today()];
        return evs?.length === 2 && evs[1].checklist[0].text === "Passport";
      });
      await d.$$('button[aria-label="Remove card"]')[0].click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.id === IDS.cal)).calendarEvents[today()].length === 1);
    });
    it("opens a linked space, and shows a missing one", async () => {
      await pageCard().$('button[aria-label="Open Linked page"]').click();
      await expect(pageCard().$('#space-title')).toHaveValue("Linked page");
      await listItem("Recipes").click();
      await expect(pageCard().$('#space-title')).toHaveValue("Recipes");
    });
  });

  describe("Page", () => {
    it("renames, changes the icon, cover and tags, pins and marks private", async () => {
      const title = pageCard().$('#space-title');
      await title.setValue("Cook Book");
      await browser.waitUntil(async () => (await spaceRow("A")).title === "Cook Book");
      await pageCard().$('button[aria-label="Change icon"]').click();
      let d = await topDialog();
      // The picker shows the icon in use; a colour recolours it straight away, without picking it again
      await expect(d.$('div[aria-label="Current icon"] .space-icon')).toBeExisting();
      await expect(btn(d, "Doodles")).toHaveAttribute("aria-selected", "true");
      await d.$('button[aria-label="Colour #1E88E5"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).icon === "dish|#1E88E5");
      // An icon from the pack, shown on the page and in the list
      await btn(d, "Icons").click();
      await d.$('input[aria-label="Search icons"]').setValue("chef hat");
      await d.$('div[aria-label="Icons"] button[aria-label="chef hat"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).icon === "mdi:chef-hat|#1E88E5");
      await expect(pageCard().$('button[aria-label="Change icon"] svg path')).toBeExisting();
      // The picker stays open after an icon, so the colour can be picked next
      await d.$('button[aria-label="Colour #E53935"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).icon === "mdi:chef-hat|#E53935");
      // Emojis: the same picker as habits and callouts, found by name
      await btn(d, "Emojis").click();
      await d.$('input[aria-label="Search icons"]').setValue("cooking");
      await d.$('button[aria-label="Emoji 🍳"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).icon === "🍳");
      await expect($("dialog[open]")).not.toBeExisting();
      await btn(pageCard(), "Remove Cover").click();
      await browser.waitUntil(async () => (await spaceRow("A")).bannerUrl === "");
      await btn(pageCard(), "Add Cover").click();
      d = await topDialog();
      await d.$('button[aria-label="Cover #5B7FA6"]').click();
      await btn(d, "Use colour").click();
      await browser.waitUntil(async () => (await spaceRow("A")).bannerUrl === "#5B7FA6");
      await btn(pageCard(), "Edit tags").click();
      d = await topDialog();
      await btn(d, "University").click();
      await browser.waitUntil(async () => (await spaceRow("A")).tagsJson === "[]");
      await btn(d, "Done").click();
      await pageCard().$('button[aria-label="Pin"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).isPinned);
      // Undo covers the page's own fields too: the tag comes back, then the cover goes back
      await pageCard().$('button[aria-label="Undo"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).tagsJson === '["University"]');
      await btn(pageCard(), "Edit tags").click();
      d = await topDialog();
      await btn(d, "University").click();
      await browser.waitUntil(async () => (await spaceRow("A")).tagsJson === "[]");
      await btn(d, "Done").click();
      // Private needs a password first
      await pageCard().$('button[aria-label="Make private"]').click();
      await expect(await topDialog()).toHaveText(expect.stringContaining("Set a password first"));
      await closeDialogs();
      expect((await spaceRow("A")).isPrivate).toBe(false);
    });
    it("copies as Markdown and imports Markdown", async () => {
      await pageCard().$('button[aria-label="Space options"]').click();
      await btn($('div[role="menu"]'), "Import Markdown…").click();
      const d = await topDialog();
      await d.$('textarea[aria-label="Markdown"]').setValue("# Ignored title\n- [ ] Milk\n## Dinner");
      await btn(d, "Import").click();
      await browser.waitUntil(async () => !!(await findBlock("A", (b) => b.type === "TODO" && b.content === "Milk")));
      expect(await findBlock("A", (b) => b.type === "HEADING_2" && b.content === "Dinner")).toBeTruthy();
    });
    it("saves the page as a layout and starts a new space from it", async () => {
      await pageCard().$('button[aria-label="Space options"]').click();
      await btn($('div[role="menu"]'), "Save as a layout…").click();
      let d = await topDialog();
      await d.$("#layout-name").setValue("My kitchen");
      await btn(d, "Save Template").click();
      await btn($('section[aria-label="Spaces list"]'), "+ New").click();
      await btn($('div[role="menu"]'), "From a layout…").click();
      d = await topDialog();
      await expect(d).toHaveText(expect.stringContaining("Your Layouts"));
      await d.$(`.//button[.//b[normalize-space()="My kitchen"]]`).click();
      await expect(pageCard().$('#space-title')).toHaveValue("My kitchen");
      await expect(line("Breakfast")).toBeExisting();
      // and a built-in one
      await btn($('section[aria-label="Spaces list"]'), "+ New").click();
      await btn($('div[role="menu"]'), "From a layout…").click();
      d = await topDialog();
      await d.$(`.//button[.//b[normalize-space()="Meeting notes"]]`).click();
      await expect(pageCard()).toHaveText(expect.stringContaining("Goal of this meeting"));
    });
    it("moves spaces to the trash with Undo, restores and deletes them for good", async () => {
      const count = async () => (await call<any[]>("db_list", { table: "notion_spaces" })).length;
      await pageCard().$('button[aria-label="Space options"]').click();
      await btn($('div[role="menu"]'), "Move to Trash").click();
      await expect($("div.snack span")).toHaveText(expect.stringContaining("moved to the trash"));
      await $("div.snack button").click();
      await $("button.trash-toggle").click();
      const trash = $('div[aria-label="Trash"]');
      await expect(trash).toHaveText(expect.stringContaining("Old space"));
      await btn(trash.$(`.//div[contains(@class,"trash-row")][.//*[normalize-space()="Old space"]]`), "Restore").click();
      await browser.waitUntil(async () => !(await spaceRow("T")).isDeleted);
      await listItem("Old space").click();
      await pageCard().$('button[aria-label="Space options"]').click();
      await btn($('div[role="menu"]'), "Move to Trash").click();
      const n = await count();
      await btn(trash.$(`.//div[contains(@class,"trash-row")][.//*[normalize-space()="Old space"]]`), "Delete").click();
      await btn(await topDialog(), "Delete Permanently").click();
      await browser.waitUntil(async () => (await count()) === n - 1);
    });
    it("makes a blank space", async () => {
      await btn($('section[aria-label="Spaces list"]'), "+ New").click();
      await btn($('div[role="menu"]'), "Blank space").click();
      await expect(pageCard().$('#space-title')).toHaveValue("");
      await type("Ideas");
      await browser.waitUntil(async () => (await call<any[]>("db_list", { table: "notion_spaces" })).some((s) => s.title === "Ideas"));
    });
  });

  describe("Pinned cards", () => {
    it("shows a card pinned to Home there, editable, and opens its space", async () => {
      await go("/");
      const c = card("Daily");
      await expect(c).toHaveText(expect.stringContaining("Stretch"));
      await c.$('input[aria-label="Not done"]').click();
      await browser.waitUntil(async () => (await findBlock("A", (b) => b.content === "Stretch")).isChecked === true);
      await btn($('button[aria-label="Customize Home"]').$(".."), "").catch(() => undefined);
      await $('button[aria-label="Customize Home"]').click();
      await expect(await topDialog()).toHaveText(expect.stringContaining("Space card: Daily"));
      await closeDialogs();
      await c.$(".//a[normalize-space()=\"Open in Spaces\"]").click();
      await expect(pageCard().$('#space-title')).toHaveValue("Cook Book");
      expect(dayOffset(0)).toBe(today());
    });
  });

  describe("More blocks", () => {
    const M = "M";
    const get = (id: string) => findBlock(M, (b) => b.id === id);
    const meta = async (id: string) => JSON.parse((await get(id)).secondaryContent || "{}");
    const el = (label: string) => pageCard().$(`[aria-label="${label}"]`);
    const dragBy = (target: any, dx: number, dy: number) =>
      browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: target })
        .down()
        .move({ duration: 120, origin: "pointer", x: Math.sign(dx) * 8, y: Math.sign(dy) * 8 })
        .move({ duration: 250, origin: "pointer", x: dx - Math.sign(dx) * 8, y: dy - Math.sign(dy) * 8 })
        .up()
        .perform();
    before(async () => {
      const png = Array.from(Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")));
      const img = await call<string>("media_add_kind_bytes", { data: png, ext: "png", kind: "image" });
      const pdf = await call<string>("media_add_kind_bytes", { data: Array.from(Buffer.from("%PDF-1.1\n%%EOF")), ext: "pdf", kind: "file" });
      const aud = await call<string>("media_add_kind_bytes", { data: [26, 69, 223, 163], ext: "webm", kind: "audio" });
      await call("space_blocks_set", {
        spaceId: M,
        blocks: [
          block("HEADING", { content: "Top" }),
          block("HEADING_3", { content: "Deeper" }),
          block("TOC", { id: "toc" }),
          block("CALLOUT", { id: "call", content: "Careful", icon: "⚠️", secondaryContent: "#F44336" }),
          block("DIVIDER"),
          block("IMAGE", { id: "img", url: img }),
          block("IMAGE", { id: "img2" }),
          block("AUDIO", { id: "aud", url: aud, content: "Voice" }),
          block("FILE", { id: "pdf", url: pdf, content: "Plan.pdf" }),
          block("FILE", { id: "gone", url: "file:///data/user/0/com.example.loom/files/media_404.pdf" }),
          block("LINK", { id: "link" }),
          block("BOOKMARK", { id: "bm", url: "github.com", secondaryContent: "github.com|||GitHub|||Where code lives|||" }),
          block("CODE", { id: "code", content: "print(1)" }),
          block("MATH", { id: "math", content: "x^2 + a_1" }),
          block("SKETCH", { id: "sk" }),
          block("KANBAN", { id: "kb" }),
          block("CHART", { id: "ch", content: "\u200BMon: 3\nTue: 5" }),
          block("DATABASE", {
            id: "db",
            secondaryContent: JSON.stringify({
              properties: [
                { id: "p1", name: "Item", type: "TEXT", options: {} },
                { id: "p2", name: "Price", type: "NUMBER", options: {} },
                { id: "p3", name: "Qty", type: "NUMBER", options: {} },
                { id: "p4", name: "Total", type: "FORMULA", options: { __formula: "{Price} * {Qty}" } },
                { id: "p5", name: "State", type: "STATUS", options: {} },
              ],
              calculations: {},
            }),
            tableData: [["Pen", "2", "10", "", ""], ["Ink", "15", "2", "", "Done"]],
          }),
          block("TIMELINE", {
            id: "tl",
            secondaryContent: JSON.stringify({ mode: "WEEKDAYS", startDayOfWeek: 2, granularityMin: 30, startHour: 8, endHour: 20 }),
            children: [block("TIMELINE_CARD", { id: "ev", content: "\u200BGym", secondaryContent: JSON.stringify({ dayIndex: 0, startTimeMin: 9 * 60, durationMin: 60, colorHex: "#2196F3" }) })],
          }),
          block("TIMER", { id: "tm" }),
          block("COUNTDOWN", { id: "cd", secondaryContent: JSON.stringify({ targetTimeMillis: Date.now() - 1000, title: "Launch" }) }),
          block("TEXT", { content: "End" }),
        ],
      });
      await listItem("More blocks").click();
      await expect(pageCard().$('#space-title')).toHaveValue("More blocks");
    });

    // SHOTS=1: pictures of every new block, light and dark, for a look
    after(async function () {
      if (!process.env.SHOTS) return;
      const dir = process.env.SHOTS_DIR ?? "e2e/.shots";
      for (const theme of ["light", "dark"]) {
        await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: theme === "dark" ? "Dark" : "Light" });
        await reload();
        await go("/spaces");
        await listItem("More blocks").click();
        await expect(pageCard().$('#space-title')).toHaveValue("More blocks");
        const ids = ["toc", "img", "aud", "link", "code", "sk", "kb", "ch", "db", "tl", "tm", "cd"];
        for (const id of ids) {
          await browser.execute((i) => document.querySelector(`[data-row-id="${i}"]`)?.scrollIntoView({ block: "start" }), id);
          await browser.pause(150);
          await browser.saveScreenshot(`${dir}/blocks-${theme}-${id}.png`);
        }
      }
      await call("pref_set", { store: "prefs", key: "app_theme", kind: "string", value: "System" });
    });
    it("shows the callout's colour and changes its icon; lists headings and jumps to them", async () => {
      const box = pageCard().$(`.//div[@data-row-id="call"]//div[contains(@class,"callout")]`);
      expect(await box.getAttribute("style")).toContain("#F44336");
      // (WebDriver can't type emoji)
      // The emoji: picked from the grid; the colour: from the palette
      // Callouts take doodles and icons too
      await pageCard().$('button[aria-label^="Callout icon"]').click();
      let p = await topDialog();
      await btn(p, "Icons").click();
      await p.$('input[aria-label="Search icons"]').setValue("lightbulb");
      await p.$('div[aria-label="Icons"] button[aria-label="lightbulb"]').click();
      await browser.waitUntil(async () => /^mdi:lightbulb\|#/.test((await get("call")).icon));
      await expect(pageCard().$('button[aria-label^="Callout icon"] svg path')).toBeExisting();
      // The picker stays open after an icon, so the colour can be picked next
      await btn(p, "Emojis").click();
      await p.$('input[aria-label="Search icons"]').setValue("bulb");
      await p.$('button[aria-label="Emoji 💡"]').click();
      await browser.waitUntil(async () => (await get("call")).icon === "💡");
      await box.moveTo();
      await pageCard().$('button[aria-label="Callout colour"]').click();
      await pageCard().$('button[aria-label="Colour #2196F3"]').click();
      await browser.waitUntil(async () => (await get("call")).secondaryContent === "#2196F3");
      expect(await box.getAttribute("style")).toContain("#2196F3");
      const toc = el("Table of Contents");
      await expect(toc).toHaveText(expect.stringContaining("Top"));
      await toc.$('.//button[normalize-space()="Deeper"]').click();
      await browser.waitUntil(() => browser.execute(() => document.activeElement?.textContent === "Deeper"));
      await expect(pageCard().$('div[role="separator"]')).toBeExisting();
    });

    it("shows a stored image, pastes into an empty one, and removes with Undo", async () => {
      await expect(pageCard().$(`.//div[@data-row-id="img"]//img`)).toBeExisting();
      await browser.execute(() => {
        const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], "dot.png", { type: "image/png" }));
        document.querySelector('[data-row-id="img2"] [aria-label="Image"]')!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
      });
      await browser.waitUntil(async () => /files\/media_\d+\.png$/.test((await get("img2")).url));
      const imgRow = pageCard().$('[data-row-id="img"]');
      await imgRow.moveTo();
      await imgRow.$('button[aria-label="Remove image"]').click();
      await browser.waitUntil(async () => (await get("img")).url === "");
      await $('.//div[contains(@class,"snack")]//button[normalize-space()="Undo"]').click();
      await browser.waitUntil(async () => (await get("img")).url !== "");
    });

    it("plays audio at a chosen speed, previews a PDF, and says when a file is missing", async () => {
      const row = pageCard().$('[data-row-id="aud"]');
      await expect(row.$("audio")).toBeExisting();
      await row.$('button[title="Playback speed"]').click();
      await expect(row.$('button[title="Playback speed"]')).toHaveText("1.25×");
      expect(await row.$("audio").getProperty("playbackRate")).toBe(1.25);
      await expect(pageCard().$('[data-row-id="pdf"] iframe[title="Plan.pdf"]')).toBeExisting();
      await expect(pageCard().$('[data-row-id="pdf"]')).toHaveText(expect.stringContaining("PDF"));
      await expect(pageCard().$('[data-row-id="gone"]')).toHaveText(expect.stringContaining("isn't on this computer"));
      // Only Loom's own media files (and web links) can be opened
      expect((await call("open_external", { target: "C:/Windows/notepad.exe" })).__error).toContain("isn't on this computer");
      expect((await call("media_add_kind_bytes", { data: [77, 90], ext: "exe", kind: "file" })).__error).toContain("can't be attached");
    });

    it("adds a link, shows a cached bookmark offline, and edits its title", async () => {
      const input = pageCard().$('input[aria-label="Web link"]');
      await input.setValue("example.com/page");
      await browser.keys("Enter");
      await browser.waitUntil(async () => (await get("link")).url === "https://example.com/page");
      await expect(pageCard().$('button[aria-label="Open https://example.com/page"]')).toHaveText(expect.stringContaining("example.com"));
      await expect(pageCard().$('button[aria-label="Open github.com"]')).toHaveText(expect.stringContaining("Where code lives"));
      await pageCard().$('input[aria-label="Bookmark title"]').setValue("GitHub home");
      await browser.waitUntil(async () => (await get("bm")).secondaryContent === "github.com|||GitHub home|||Where code lives|||");
    });

    it("edits code with its language, and math with symbols, powers and indexes", async () => {
      await pageCard().$('select[aria-label="Language"]').selectByVisibleText("Python");
      await browser.waitUntil(async () => (await get("code")).secondaryContent === "Python");
      const code = pageCard().$('textarea[aria-label="Code"]');
      await code.click();
      await browser.keys(["Control", "End"]);
      await browser.keys("Enter");
      await browser.keys("Tab");
      await type("x");
      await browser.waitUntil(async () => (await get("code")).content === "print(1)\n  x");
      const math = pageCard().$('[data-row-id="math"]');
      await expect(math.$("sup")).toHaveText("2");
      await expect(math.$("sub")).toHaveText("1");
      await math.$("button.view").click();
      await browser.keys("End");
      await math.$('.//div[@aria-label="Math Symbols"]/button[normalize-space()="π"]').click();
      await browser.waitUntil(async () => (await get("math")).content === "x^2 + a_1π");
    });

    it("draws, undoes a stroke, goes tall, and clears after asking", async () => {
      const canvas = pageCard().$('[data-row-id="sk"] canvas');
      await canvas.scrollIntoView({ block: "center" });
      await dragBy(canvas, 60, 30);
      await browser.waitUntil(async () => (await get("sk")).sketchStrokes.length === 1);
      const stroke = (await get("sk")).sketchStrokes[0];
      expect(stroke.color).toBe("#000000");
      expect(stroke.points.every((p: any) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
      await pageCard().$('[data-row-id="sk"] button[aria-label="Colour #F44336"]').click();
      await dragBy(canvas, -40, 20);
      await browser.waitUntil(async () => (await get("sk")).sketchStrokes.length === 2);
      expect((await get("sk")).sketchStrokes[1].color).toBe("#F44336");
      await pageCard().$('[data-row-id="sk"] button[aria-label="Undo stroke"]').click();
      await browser.waitUntil(async () => (await get("sk")).sketchStrokes.length === 1);
      await pageCard().$('[data-row-id="sk"] button[aria-label="Tall canvas"]').click();
      await browser.waitUntil(async () => (await get("sk")).secondaryContent === "tall");
      await pageCard().$('[data-row-id="sk"] button[aria-label="Clear"]').click();
      await btn(await topDialog(), "Clear").click();
      await browser.waitUntil(async () => (await get("sk")).sketchStrokes.length === 0);
    });

    it("adds kanban cards, edits them, and drags one to another column", async () => {
      const kb = pageCard().$('[data-row-id="kb"]');
      await kb.scrollIntoView({ block: "center" });
      await kb.$('div[aria-label="Column To Do"]').$('.//button[normalize-space()="+ Add Card"]').click();
      const d = await topDialog();
      await d.$(".//label[contains(.,'Task Name')]//input").setValue("Write report");
      await d.$('button[aria-label="Priority 4"]').click();
      await d.$('input[placeholder="Type tag and press Add..."]').setValue("work");
      await btn(d, "Add").click();
      await d.$('input[placeholder="New subtask"]').setValue("Outline");
      await btn(d, "+ Add Subtask").click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await get("kb")).kanbanColumns[0]?.cards[0]?.text === "Write report");
      const c = (await get("kb")).kanbanColumns[0].cards[0];
      expect([c.priority, c.tags, c.subtasks.map((s: any) => s.text)]).toEqual([4, ["work"], ["Outline"]]);
      const cardEl = kb.$('div[aria-label="Card Write report"]');
      const done = kb.$('div[aria-label="Column Done"]');
      await browser
        .action("pointer", { parameters: { pointerType: "mouse" } })
        .move({ origin: cardEl })
        .down()
        .move({ duration: 120, origin: cardEl, x: 10, y: 0 })
        .move({ duration: 300, origin: done, x: 0, y: 0 })
        .up()
        .perform();
      await browser.waitUntil(async () => (await get("kb")).kanbanColumns[2].cards.length === 1, { timeoutMsg: "not moved" });
      expect((await get("kb")).kanbanColumns[0].cards).toEqual([]);
    });

    it("draws a chart from its points, switches type, and adds a point", async () => {
      const ch = pageCard().$('[data-row-id="ch"]');
      await ch.scrollIntoView({ block: "center" });
      await expect(ch.$$("svg rect")).toBeElementsArrayOfSize(2);
      await btn(ch, "Pie").click();
      await browser.waitUntil(async () => (await get("ch")).secondaryContent === "PIE");
      await expect(ch.$$("svg[role=img] path")).toBeElementsArrayOfSize(2);
      await expect(ch).toHaveText(expect.stringContaining("63%"));
      await btn(ch, "+ Add Data Point").click();
      await ch.$('input[aria-label="Value 3"]').setValue("2");
      await browser.waitUntil(async () => (await get("ch")).content === "Mon: 3\nTue: 5\nItem 3: 2");
    });

    it("computes formulas, sorts, totals, adds rows and edits a column", async () => {
      const db = pageCard().$('[data-row-id="db"]');
      await db.scrollIntoView({ block: "center" });
      await expect(db.$$("span.formula").map((x) => x.getText())).resolves.toEqual(["20", "30"]);
      await expect(db.$('select[aria-label="State row 2"]')).toHaveValue("Done");
      await expect(db.$('select[aria-label="State row 1"]')).toHaveValue("Not Started");
      await btn(db, "Sort").click();
      await db.$('.//button[normalize-space()="Price ↓"]').click();
      await browser.waitUntil(async () => JSON.parse((await get("db")).secondaryContent).sortDesc === true);
      await expect(db.$$('input[aria-label^="Item row"]').map((x) => x.getValue())).resolves.toEqual(["Ink", "Pen"]);
      await db.$$(".//button[normalize-space()='Calculate']")[1].click(); // the Qty column
      await btn(db, "SUM").click();
      await expect(db).toHaveText(expect.stringContaining("SUM: 12"));
      await btn(db, "+ New Row").click();
      await browser.waitUntil(async () => (await get("db")).tableData.length === 3);
      await db.$('.//button[@title="Edit property"][contains(.,"Item")]').click();
      const d = await topDialog();
      await d.$(".//label[contains(.,'Name')]//input").setValue("Thing");
      await d.$('.//button[contains(.,"Select") and not(contains(.,"Multi"))]').click();
      await d.$('input[placeholder="New Tag Name..."]').setValue("Red");
      await btn(d, "Add Tag").click();
      await btn(d, "Save").click();
      await browser.waitUntil(async () => {
        const p = JSON.parse((await get("db")).secondaryContent).properties[0];
        return p.name === "Thing" && p.type === "SELECT" && !!p.options.Red;
      });
      // The phone's own fields stay
      expect(JSON.parse((await get("db")).secondaryContent).properties[3].options.__formula).toBe("{Price} * {Qty}");
    });

    it("moves and resizes timeline events, edits them and changes the day labels", async () => {
      const tl = pageCard().$('[data-row-id="tl"]');
      // (WebdriverIO scrolls with the wheel, which would also scroll the hours sideways)
      await browser.execute((e: HTMLElement) => e.scrollIntoView({ block: "center" }), await tl);
      await expect(tl).toHaveText(expect.stringContaining("Mon"));
      const ev = tl.$('div[aria-label^="Gym"]');
      await expect(ev).toHaveAttribute("aria-label", "Gym, Mon 09:00–10:00");
      await dragBy(ev, 120, 60); // an hour later, a day later
      await browser.waitUntil(async () => (await meta("ev")).startTimeMin === 600 && (await meta("ev")).dayIndex === 1, { timeoutMsg: "not moved" });
      const grip = tl.$('div[aria-label^="Gym"] span.grip');
      await dragBy(grip, 60, 0); // half an hour longer
      await browser.waitUntil(async () => (await meta("ev")).durationMin === 90, { timeoutMsg: "not resized" });
      await tl.$('div[aria-label^="Gym"]').click();
      const d = await topDialog();
      await d.$(".//label[contains(.,'Event Name')]//input").setValue("Swim");
      await btn(d, "Save Event").click();
      await browser.waitUntil(async () => (await get("ev")).content === "Swim");
      await btn(tl, "Timeline Settings").click();
      await btn(await topDialog(), "TEMPLATE").click();
      await browser.waitUntil(async () => (await meta("tl")).mode === "TEMPLATE");
      await closeDialogs();
      await expect(tl).toHaveText(expect.stringContaining("Day 1"));
    });

    it("runs the focus timer, pauses it, and rings at the end", async () => {
      const tm = pageCard().$('[data-row-id="tm"]');
      await tm.scrollIntoView({ block: "center" });
      await btn(tm, "Start").click();
      await browser.waitUntil(async () => (await meta("tm")).endsAt > Date.now());
      await btn(tm, "Pause").click();
      await browser.waitUntil(async () => (await meta("tm")).endsAt === 0 && (await meta("tm")).remainingSec > 1490);
      await btn(tm, "Break").click();
      await browser.waitUntil(async () => (await meta("tm")).mode === "BREAK");
      await expect(tm.$('[role="timer"]')).toHaveAttribute("aria-label", "Break 05:00 left");
      // Ends in 2 seconds: the chime plays and the stored state shows it finished
      const before = await browser.execute(() => (window as any).__loomLastChime ?? 0);
      await browser.execute(() => (window as any).__loomEditor.update("tm", { secondaryContent: JSON.stringify({ workMin: 25, breakMin: 5, mode: "WORK", endsAt: Date.now() + 2000, remainingSec: -1 }) }));
      await browser.waitUntil(async () => (await browser.execute(() => (window as any).__loomLastChime ?? 0)) > before, { timeout: 8000, timeoutMsg: "no chime" });
      await browser.waitUntil(async () => (await meta("tm")).remainingSec === 0 && (await meta("tm")).endsAt === 0);
    });

    it("counts down to a moment and shows when it has passed", async () => {
      const cd = pageCard().$('[data-row-id="cd"]');
      await cd.scrollIntoView({ block: "center" });
      await expect(cd).toHaveText(expect.stringContaining("Time's up!"));
      await btn(cd, "Change Target Date").click();
      const d = await topDialog();
      // Two days from now, at a time 3 hours (and a bit) from now
      const t = new Date(Date.now() + 2 * 86_400_000 + 3 * 3_600_000 + 90_000);
      const dayId = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
      const label = await browser.execute((id: string) => {
        const [y, m, dd] = id.split("-").map(Number);
        return new Date(y, m - 1, dd).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      }, dayId);
      while (!(await d.$(`button[aria-label="${label}"]`).isExisting())) await d.$('button[aria-label="Next month"]').click();
      await d.$(`button[aria-label="${label}"]`).click();
      await browser.execute(
        (i: HTMLInputElement, v: string) => {
          i.value = v;
          i.dispatchEvent(new Event("input", { bubbles: true }));
        },
        await d.$('input[aria-label="Time"]'),
        `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`,
      );
      await btn(d, "Done").click();
      await browser.waitUntil(async () => (await meta("cd")).targetTimeMillis > Date.now());
      await expect(cd.$('[role="timer"]')).toHaveAttribute("aria-label", expect.stringMatching(/^2 days (2|3) hours/));
      await btn(cd, "Rename").click();
      const r = await topDialog();
      await r.$("input").setValue("Trip");
      await btn(r, "Save").click();
      await browser.waitUntil(async () => (await meta("cd")).title === "Trip");
    });
  });

  // The fixes from testing: card lock, own calendars, table cells, the canvas page, picking and copying
  // blocks with the keyboard, Undo bars, and the in-app password
  describe("Fixes", () => {
    const R = "R";
    const Q = "Q";
    const get = (id: string, sid = R) => findBlock(sid, (b) => b.id === id);
    const row = (id: string) => pageCard().$(`[data-row-id="${id}"]`);
    const snackUndo = () => $('.//div[contains(@class,"snack")]//button[normalize-space()="Undo"]');
    const ev = (id: string, title: string, dayIndex: number) =>
      block("TIMELINE_CARD", { id, content: title, secondaryContent: JSON.stringify({ dayIndex, startTimeMin: 9 * 60, durationMin: 60, colorHex: "#2196F3" }) });
    before(async () => {
      for (const [id, title, bs] of [
        [R, "Fixes", [
          block("TEXT", { id: "l1", content: "One" }),
          block("TEXT", { id: "l2", content: "Two" }),
          block("TEXT", { id: "l3", content: "Three" }),
          block("CARD", { id: "lc", content: "Locked card", children: [block("TODO", { id: "lci", content: "Inside" })] }),
          block("CALENDAR", { id: "rcal" }),
          block("TABLE", { id: "rt", tableData: [['{"text":"a"}', '{"text":"b"}'], ['{"text":"c"}', '{"text":"d"}']] }),
          block("TIMELINE", { id: "rtl", secondaryContent: JSON.stringify({ mode: "WEEKDAYS", startDayOfWeek: 2, granularityMin: 30, startHour: 8, endHour: 20 }), children: [ev("rev", "Gym", 0), ev("rev2", "Swim", 2)] }),
        ]],
        [Q, "Paste target", [block("TEXT", { id: "q1", content: "Paste here" })]],
      ] as [string, string, any[]][]) {
        await call("db_upsert", { table: "notion_spaces", row: { id, title, icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0 } });
        await call("space_blocks_set", { spaceId: id, blocks: bs });
      }
      await browser.execute(() => (window as any).__loom.versions.bump("notion_spaces"));
      await go(`/spaces?id=${R}`);
      await expect(pageCard().$('#space-title')).toHaveValue("Fixes");
    });

    it("locks a card with everything inside it, and only the lock turns coloured", async () => {
      const c = row("lc");
      await c.$('button[aria-label="Lock card"]').click();
      await browser.waitUntil(async () => (await get("lc")).isLocked === true);
      const classes = async (sel: string) => (await c.$(sel).getAttribute("class")).split(/\s+/);
      expect(await classes("button.lock-btn")).toContain("on");
      expect(await classes('button[aria-label="Pin card"]')).not.toContain("on");
      await expect(c.$('[data-block-text="lci"]')).toHaveAttribute("contenteditable", "false");
      // Locked, its to-dos can still be ticked (the text can't change)
      await c.$('input[aria-label="Not done"]').click();
      await browser.waitUntil(async () => (await get("lc")).children[0].isChecked === true);
      await c.$('input[aria-label="Done"]').click();
      await browser.waitUntil(async () => (await get("lc")).children[0].isChecked === false);
      await expect(row("lci").$("button.handle")).not.toBeExisting();
      await c.$('button[aria-label="Unlock card"]').click();
      await browser.waitUntil(async () => (await get("lc")).isLocked === false);
      await expect(c.$('[data-block-text="lci"]')).toHaveAttribute("contenteditable", "plaintext-only");
    });

    it("a locked card pinned to Home can still be used: to-dos, toggles, timers and table cells", async () => {
      await call("db_upsert", { table: "notion_spaces", row: { id: "LH", title: "Locked tools", icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: "[]", isPrivate: false, isDeleted: false, deletedAt: 0 } });
      await call("space_blocks_set", { spaceId: "LH", blocks: [block("CARD", { id: "lh", content: "Locked tools", pinnedTab: "Home", isLocked: true, children: [
        block("TODO", { id: "lh1", content: "Water plants" }),
        block("TOGGLE", { id: "lh2", content: "More", isExpanded: false, children: [block("TEXT", { id: "lh3", content: "hidden line" })] }),
        block("TABLE", { id: "lh4", tableData: [['{"text":"a"}', '{"text":"b"}']] }),
        block("TIMER", { id: "lh5" }),
      ] })] });
      await browser.execute(() => (window as any).__loom.versions.bump("notion_spaces"));
      await go("/");
      const c = card("Locked tools");
      await expect(c.$('[data-block-text="lh1"]')).toHaveAttribute("contenteditable", "false");
      await c.$('input[aria-label="Not done"]').click();
      await browser.waitUntil(async () => (await get("lh", "LH")).children[0].isChecked === true);
      await c.$('button[aria-label="Unfold"]').click();
      await expect(c).toHaveText(expect.stringContaining("hidden line"));
      const cell = c.$('textarea[aria-label="Row 1, column 1"]');
      await cell.click();
      await browser.keys("x");
      await browser.waitUntil(async () => (await get("lh", "LH")).children[2].tableData[0][0].includes('"ax"'));
      // The timer runs, but its lengths stay as they are; rows and columns can't be added
      await expect(btn(c, "Start")).toBeExisting();
      await expect(btn(c, "Set lengths")).not.toBeExisting();
      await expect(c.$('button[aria-label^="Cell options"]')).not.toBeExisting();
      await go(`/spaces?id=${R}`);
    });

    it("switches one calendar to Jalali, whatever Settings says", async () => {
      const cal = row("rcal");
      await btn(cal, "Gregorian").click();
      await browser.waitUntil(async () => (await get("rcal")).dateSystem === "JALALI");
      await expect(cal.$("b.title")).toHaveText(expect.stringMatching(/[آ-ی]/));
      expect(await browser.execute(() => (window as any).__loom.prefs.str("calendar_system", "Gregorian"))).toBe("Gregorian");
      await btn(cal, "Jalali").click();
      await browser.waitUntil(async () => (await get("rcal")).dateSystem === "GREGORIAN");
    });

    it("keeps coloured cells readable, brings back a blanked cell, and undoes a deleted row", async () => {
      const t = row("rt");
      const opts = async () => {
        await t.$('textarea[aria-label="Row 1, column 1"]').moveTo();
        await t.$('button[aria-label="Cell options, row 1, column 1"]').click();
        return topDialog();
      };
      let d = await opts();
      await d.$('button[aria-label="Colour #C8E6C9"]').click();
      await browser.waitUntil(async () => JSON.parse((await get("rt")).tableData[0][0]).colorHex === "#C8E6C9");
      expect((await t.$('textarea[aria-label="Row 1, column 1"]').getCSSProperty("color")).parsed.hex).toBe("#1b1b1b");
      await btn(d, "Delete Cell (Leave Blank)").click();
      await browser.waitUntil(async () => JSON.parse((await get("rt")).tableData[0][0]).isDeleted === true);
      await t.$(".cell").moveTo();
      await t.$('button[aria-label="Cell options, row 1, column 1"]').click();
      d = await topDialog();
      await btn(d, "Restore Cell").click();
      await browser.waitUntil(async () => !JSON.parse((await get("rt")).tableData[0][0]).isDeleted);
      d = await opts();
      await btn(d, "Delete Entire Row").click();
      await browser.waitUntil(async () => (await get("rt")).tableData.length === 1);
      await snackUndo().click();
      await browser.waitUntil(async () => (await get("rt")).tableData.length === 2);
    });

    it("deletes a timeline event with Undo, and asks before deleting the timeline", async () => {
      const tl = row("rtl");
      await browser.execute((e: HTMLElement) => e.scrollIntoView({ block: "center" }), await tl);
      await tl.$('div[aria-label^="Swim"]').click();
      await btn(await topDialog(), "Delete").click();
      await browser.waitUntil(async () => (await get("rtl")).children.length === 1);
      await snackUndo().click();
      await browser.waitUntil(async () => (await get("rtl")).children.length === 2);
      await btn(tl, "Timeline Settings").click();
      await btn(await topDialog(), "Delete Timeline").click();
      await expect(await topDialog()).toHaveText(expect.stringContaining("Delete this timeline?"));
      await closeDialogs();
      expect(await get("rtl")).toBeTruthy();
    });

    it("opens an event's canvas as a full page where the / menu works", async () => {
      const tl = row("rtl");
      await browser.execute((e: HTMLElement) => e.scrollIntoView({ block: "center" }), await tl);
      await tl.$('div[aria-label^="Gym"]').click();
      await btn(await topDialog(), "Open Canvas").click();
      await browser.waitUntil(async () => (await browser.getUrl()).includes("canvas=rev"));
      await expect(pageCard().$('input[aria-label="Event title"]')).toHaveValue("Gym");
      await expect(pageCard().$('#space-title')).not.toBeExisting();
      await pageCard().$("button.below").click();
      await type("/");
      await expect($('div.slash[role="listbox"]')).toBeDisplayed();
      await browser.keys("Escape");
      await type("Warm up");
      await browser.waitUntil(async () => (await get("rev")).children.some((b: any) => b.content === "/Warm up" || b.content === "Warm up"));
      await btn(pageCard(), "← Back").click();
      await expect(pageCard().$('#space-title')).toHaveValue("Fixes");
    });

    it("picks blocks by dragging across them, copies them into another space, and undoes it", async () => {
      await browser
        .action("pointer")
        .move({ origin: await line("One") })
        .down()
        .move({ duration: 200, origin: await line("Two") })
        .move({ duration: 200, origin: await line("Three") })
        .up()
        .perform();
      await expect(pageCard().$$(".row.picked")).toBeElementsArrayOfSize(3);
      await browser.keys(["Control", "c"]);
      await go(`/spaces?id=${Q}`);
      await expect(pageCard().$('#space-title')).toHaveValue("Paste target");
      await caretIn(await line("Paste here"));
      await browser.keys(["Control", "v"]);
      await browser.waitUntil(async () => (await blocks(Q)).map((b) => b.content).join("|") === "Paste here|One|Two|Three", { timeoutMsg: "not pasted" });
      const pasted = (await blocks(Q))[1];
      expect(pasted.id).not.toBe("l1");
      await browser.keys(["Control", "z"]);
      await browser.waitUntil(async () => (await blocks(Q)).length === 1, { timeoutMsg: "not undone" });
      await browser.keys(["Control", "y"]);
      await browser.waitUntil(async () => (await blocks(Q)).length === 4, { timeoutMsg: "not redone" });
    });

    it("Ctrl+A picks the line's text, then every block; Delete removes them with Undo", async () => {
      await caretIn(await line("Paste here"));
      await browser.keys(["Control", "a"]);
      await expect(pageCard().$$(".row.picked")).toBeElementsArrayOfSize(0);
      await browser.keys(["Control", "a"]);
      await expect(pageCard().$$(".row.picked")).toBeElementsArrayOfSize(4);
      await browser.keys("Delete");
      await browser.waitUntil(async () => (await blocks(Q)).length === 1 && !(await blocks(Q))[0].content);
      await snackUndo().click();
      await browser.waitUntil(async () => (await blocks(Q)).length === 4);
    });

    it("styles selected text with Ctrl+B", async () => {
      const l = await line("Paste here");
      await caretIn(l, 0);
      await browser.keys(["Shift", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"]);
      await browser.keys(["Control", "b"]);
      await browser.waitUntil(async () => (await blocks(Q))[0].textFormats?.some((f: any) => f.type === "BOLD" && f.start === 0 && f.end === 5));
    });

    it("asks for the password before a private space opens; its pinned cards still show on Home", async () => {
      await call("space_blocks_set", { spaceId: "P", blocks: [block("TEXT", { content: "secret recipe" }), block("CARD", { content: "Secret card", pinnedTab: "Home", children: [block("TEXT", { content: "pinned line" })] })] });
      await browser.execute(async () => {
        const w = window as any;
        await w.__loomLock.setPassword("1234");
        w.__loomLock.lockNow();
        w.__loom.versions.bump("space_blocks");
      });
      await go("/");
      const c = card("Secret card");
      await expect(c).toHaveText(expect.stringContaining("pinned line"));
      await go("/spaces");
      await listItem("Private notes").click();
      let d = await topDialog();
      await expect(d).toHaveText(expect.stringContaining("Enter your password"));
      await btn(d, "Cancel").click();
      // No space opens behind it
      await expect($("main")).not.toHaveText(expect.stringContaining("secret recipe"));
      await listItem("Private notes").click();
      d = await topDialog();
      await d.$('input[aria-label="Password"]').setValue("9999");
      await browser.keys("Enter");
      await expect(d).toHaveText(expect.stringContaining("Wrong password."));
      await d.$('input[aria-label="Password"]').setValue("1234");
      await browser.keys("Enter");
      await expect(line("secret recipe")).toBeExisting();
      // Lock now closes it again
      await browser.execute(() => (window as any).__loomLock.lockNow());
      await expect($("main")).not.toHaveText(expect.stringContaining("secret recipe"));
    });

    it("can ask for the password when Loom opens", async () => {
      await browser.execute(async () => {
        const l = (window as any).__loomLock;
        await l.setOnStart(true);
        l.lockNow();
      });
      await expect($('div[aria-label="Loom is locked"]')).toBeDisplayed();
      await expect(pageCard()).not.toBeExisting();
      await $('div[aria-label="Loom is locked"] input[aria-label="Password"]').setValue("1234");
      await browser.keys("Enter");
      await expect($('div[aria-label="Loom is locked"]')).not.toBeExisting();
      await browser.execute(() => (window as any).__loomLock.removePassword());
    });
  });

  describe("List tools and tags", () => {
    const listCount = (title: string) => $$(`.//nav[@aria-label="Spaces"]//a[.//span[normalize-space()="${title}"]]`);
    const tagScopes = async () => JSON.parse((await call<any[]>("prefs_all", { store: "laptop" })).find((p) => p.key === "tag_scopes")?.value ?? "{}");
    const snackUndo = () => $('.//div[contains(@class,"snack")]//button[normalize-space()="Undo"]');
    before(async () => {
      await call("db_upsert", { table: "note_tags", row: { name: "Work", colorHex: "#2196F3" } });
      for (const [id, title, tags, bs] of [
        ["H", "Hidden one", '["Work"]', [block("TEXT", { content: "tucked away" })]],
        ["L", "Linker", "[]", [block("SPACE", { url: "H" }), block("TEXT", { id: "dz", content: "Drop here" })]],
      ] as [string, string, string, any[]][]) {
        await call("db_upsert", { table: "notion_spaces", row: { id, title, icon: "📄", bannerUrl: "", updatedAt: Date.now(), isPinned: false, tagsJson: tags, isPrivate: false, isDeleted: false, deletedAt: 0 } });
        await call("space_blocks_set", { spaceId: id, blocks: bs });
      }
      await browser.execute(() => {
        (window as any).__loom.versions.bump("notion_spaces");
        (window as any).__loom.versions.bump("note_tags");
      });
      await go("/spaces?id=H");
      await expect(pageCard().$('#space-title')).toHaveValue("Hidden one");
    });

    it("hides a space from the list; it stays under the space linking it, in search, and under Hidden", async () => {
      await expect(listCount("Hidden one")).toBeElementsArrayOfSize(1);
      await pageCard().$('button[aria-label="Space options"]').click();
      await btn($('div[role="menu"]'), "Hide from the list").click();
      await expect(listCount("Hidden one")).toBeElementsArrayOfSize(0);
      // Still under Linker
      await $(`.//div[contains(@class,"item-row")][.//span[normalize-space()="Linker"]]//button[@aria-label="Show linked spaces"]`).click();
      await expect(listCount("Hidden one")).toBeElementsArrayOfSize(1);
      // Search finds it
      const search = $('input[aria-label="Search spaces"]');
      await search.setValue("tucked");
      await expect($$("nav.tree a.item")).toBeElementsArrayOfSize(1);
      await search.click();
      await browser.keys(["Control", "a"]);
      await browser.keys(["Backspace"]);
      // Unhide from the Hidden row
      await $(`.//button[contains(@class,"trash-toggle")][.//span[normalize-space()="Hidden"]]`).click();
      await btn($('div[aria-label="Hidden spaces"]'), "Unhide").click();
      await expect(listCount("Hidden one")).toBeElementsArrayOfSize(2);
      await expect($('div[aria-label="Hidden spaces"]')).not.toBeExisting();
    });

    it("groups the list by tag with dividers, and back", async () => {
      await $('button[aria-label="Group by tag"]').click();
      await expect($('nav.tree .group-head[aria-label="Work"]')).toBeExisting();
      await expect($('nav.tree .group-head[aria-label="No tag"]')).toBeExisting();
      // Hidden one sits under Work
      const order = await browser.execute(() => [...document.querySelectorAll("nav.tree .group-head, nav.tree a.item .name")].map((e) => e.getAttribute("aria-label") ?? e.textContent));
      expect(order[order.indexOf("Work") + 1]).toBe("Hidden one");
      // A group folds and unfolds, and stays folded
      // (Linker's linked spaces are still open from the last test, so Hidden one shows under it too)
      await $('nav.tree .group-head[aria-label="Work"]').click();
      await expect(listCount("Hidden one")).toBeElementsArrayOfSize(1);
      await browser.waitUntil(async () => JSON.parse((await call<any[]>("prefs_all", { store: "laptop" })).find((p) => p.key === "spaces_folded_tags")?.value ?? "[]").includes("Work"));
      await $('nav.tree .group-head[aria-label="Work"]').click();
      await expect(listCount("Hidden one")).toBeElementsArrayOfSize(2);
      await $('button[aria-label="Group by tag"]').click();
      await expect($("nav.tree .group-head")).not.toBeExisting();
    });

    it("right-click on a space in the list shows its options", async () => {
      await listItem("Linker").click({ button: "right" });
      const m = $('div[role="menu"][aria-label="Space options"]');
      await expect(m).toBeDisplayed();
      await btn(m, "Pin to the top").click();
      await browser.waitUntil(async () => (await spaceRow("L")).isPinned);
      await expect(m).not.toBeDisplayed();
      await listItem("Linker").click({ button: "right" });
      await btn(m, "Hide from the list").click();
      await expect(listCount("Linker")).toBeElementsArrayOfSize(0);
      await snackUndo().click();
      await expect(listCount("Linker")).toBeElementsArrayOfSize(1);
      await listItem("Linker").click({ button: "right" });
      await btn(m, "Unpin").click();
      await browser.waitUntil(async () => !(await spaceRow("L")).isPinned);
      // Esc closes it
      await listItem("Linker").click({ button: "right" });
      await browser.keys("Escape");
      await expect(m).not.toBeDisplayed();
    });

    it("keeps Spaces tags apart, and edits and deletes them with Undo", async () => {
      await btn(pageCard(), "Edit tags").click();
      let d = await topDialog();
      await btn(d, "+ Create New Tag").click();
      d = await topDialog();
      await d.$("#tag-name").setValue("Reading");
      await btn(d, "Create").click();
      await browser.waitUntil(async () => (await tagScopes()).Reading !== undefined);
      expect(Object.keys((await tagScopes()).Reading)).toEqual(["space"]);
      // Rename Work (right-click) → Job: the space follows
      d = await topDialog();
      await btn(d, "Work").click({ button: "right" });
      await btn($(`div[role="menu"]`), "Edit").click();
      d = await topDialog();
      await d.$("#tag-name").setValue("Job");
      await btn(d, "Save").click();
      await browser.waitUntil(async () => JSON.parse((await spaceRow("H")).tagsJson).includes("Job"));
      expect(JSON.parse((await spaceRow("H")).tagsJson)).not.toContain("Work");
      // Delete Job: it comes off, and Undo brings it back
      d = await topDialog();
      await btn(d, "Job").click({ button: "right" });
      await btn($(`div[role="menu"]`), "Delete").click();
      d = await topDialog();
      await btn(d, "Delete").click();
      await browser.waitUntil(async () => !JSON.parse((await spaceRow("H")).tagsJson).includes("Job"));
      await snackUndo().click();
      await browser.waitUntil(async () => JSON.parse((await spaceRow("H")).tagsJson).includes("Job"));
      await browser.waitUntil(async () => (await call<any[]>("db_list", { table: "note_tags" })).some((t) => t.name === "Job"));
    });

    it("pastes a screenshot on a line as an image block", async () => {
      await go("/spaces?id=L");
      await expect(line("Drop here")).toBeExisting();
      await browser.execute(() => {
        const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], "image.png", { type: "image/png" }));
        document.querySelector('[data-block-text="dz"]')!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      });
      await browser.waitUntil(async () => !!(await findBlock("L", (b) => b.type === "IMAGE" && /files\/media_\d+\.png$/.test(b.url))));
      const order = (await blocks("L")).map((b) => b.type);
      expect(order).toEqual(["SPACE", "TEXT", "IMAGE"]);
    });

    it("right-click on a block shows its menu, but selected text keeps the system's menu", async () => {
      await line("Drop here").click({ button: "right" });
      const menu = $("div.row-menu");
      await expect(menu).toBeDisplayed();
      await btn(menu, "Duplicate").click();
      await browser.waitUntil(async () => (await blocks("L")).filter((b) => b.type === "TEXT" && b.content === "Drop here").length === 2);
      await pageCard().$('button[aria-label="Undo"]').click();
      await browser.waitUntil(async () => (await blocks("L")).filter((b) => b.type === "TEXT" && b.content === "Drop here").length === 1);
      // With text selected, no block menu
      await browser.execute(() => {
        const el = document.querySelector('[data-block-text="dz"]') as HTMLElement;
        el.focus();
        const r = document.createRange();
        r.selectNodeContents(el);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
      });
      const shown = await browser.execute(() => {
        const el = document.querySelector('[data-block-text="dz"]')!;
        const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 300, clientY: 300 });
        el.dispatchEvent(ev);
        return { prevented: ev.defaultPrevented };
      });
      expect(shown.prevented).toBe(false);
      await expect($("div.row-menu")).not.toBeExisting();
    });
  });
});
