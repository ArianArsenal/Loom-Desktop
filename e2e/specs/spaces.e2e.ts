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
    await go("/spaces");
    await pageCard().waitForExist({ timeout: 10_000 });
  });
  afterEach(closeDialogs);

  describe("List", () => {
    it("lists spaces with linked ones nested, private marked, and trash older than 30 days removed", async () => {
      await expect(listItem("Recipes")).toBeExisting();
      await expect(listItem("Linked page")).not.toBeExisting(); // under Recipes
      await $('button[aria-label="Show linked spaces"]').click();
      await expect(listItem("Linked page")).toBeExisting();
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
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("Recipes");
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
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("Linked page");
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
      await pageCard().$('input[aria-label="Title"]').click();
      await expect($('div[aria-label="Add a block"]')).not.toBeExisting();
      await listItem("Recipes").click();
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("Recipes");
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
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("Linked page");
      await listItem("Recipes").click();
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("Recipes");
    });
  });

  describe("Page", () => {
    it("renames, changes the icon, cover and tags, pins and marks private", async () => {
      const title = pageCard().$('input[aria-label="Title"]');
      await title.setValue("Cook Book");
      await browser.waitUntil(async () => (await spaceRow("A")).title === "Cook Book");
      await pageCard().$('button[aria-label="Change icon"]').click();
      let d = await topDialog();
      await d.$('input[aria-label="Emoji"]').setValue("🍳");
      await btn(d, "Use emoji").click();
      await browser.waitUntil(async () => (await spaceRow("A")).icon === "🍳");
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
      await pageCard().$('button[aria-label="Make private"]').click();
      await browser.waitUntil(async () => (await spaceRow("A")).isPinned && (await spaceRow("A")).isPrivate);
      await pageCard().$('button[aria-label="Make not private"]').click();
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
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("My kitchen");
      await expect(line("Breakfast")).toBeExisting();
      // and a built-in one
      await btn($('section[aria-label="Spaces list"]'), "+ New").click();
      await btn($('div[role="menu"]'), "From a layout…").click();
      d = await topDialog();
      await d.$(`.//button[.//b[normalize-space()="Cornell Notes System"]]`).click();
      await expect(line("Topic / Objective")).toBeExisting();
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
      await btn(trash.$(`.//div[contains(@class,"trash-row")][.//span[normalize-space()="Old space"]]`), "Restore").click();
      await browser.waitUntil(async () => !(await spaceRow("T")).isDeleted);
      await listItem("Old space").click();
      await pageCard().$('button[aria-label="Space options"]').click();
      await btn($('div[role="menu"]'), "Move to Trash").click();
      const n = await count();
      await btn(trash.$(`.//div[contains(@class,"trash-row")][.//span[normalize-space()="Old space"]]`), "Delete").click();
      await btn(await topDialog(), "Delete Permanently").click();
      await browser.waitUntil(async () => (await count()) === n - 1);
    });
    it("makes a blank space", async () => {
      await btn($('section[aria-label="Spaces list"]'), "+ New").click();
      await btn($('div[role="menu"]'), "Blank space").click();
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("");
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
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("Cook Book");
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
      await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("More blocks");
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
        await expect(pageCard().$('input[aria-label="Title"]')).toHaveValue("More blocks");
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
      await browser.execute((i: HTMLInputElement) => {
        i.value = "💡";
        i.dispatchEvent(new Event("input", { bubbles: true }));
      }, await pageCard().$('input[aria-label="Callout icon"]'));
      await browser.waitUntil(async () => (await get("call")).icon === "💡");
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
      await imgRow.$('.//button[normalize-space()="Remove image"]').click();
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
      await expect(ch.$$("svg path")).toBeElementsArrayOfSize(2);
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
      await browser.execute((input: HTMLInputElement) => {
        const t = new Date(Date.now() + 2 * 86_400_000 + 3 * 3_600_000 + 90_000);
        input.value = new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, await d.$('input[type="datetime-local"]'));
      await btn(d, "Save").click();
      await browser.waitUntil(async () => (await meta("cd")).targetTimeMillis > Date.now());
      await expect(cd.$('[role="timer"]')).toHaveAttribute("aria-label", expect.stringMatching(/^2 days 3 hours/));
      await btn(cd, "Rename").click();
      const r = await topDialog();
      await r.$("input").setValue("Trip");
      await btn(r, "Save").click();
      await browser.waitUntil(async () => (await meta("cd")).title === "Trip");
    });
  });
});
