<script lang="ts">
  import { phone } from "$lib/web/phone.svelte";
  import { save as saveFile } from "@tauri-apps/plugin-dialog";
  import { invoke } from "@tauri-apps/api/core";
  import { vault } from "$lib/security/vault";
  // Spaces: the list on the left (search, tags, sort, pinned first, linked spaces nested under the space
  // that links them, the trash) and the open space on the right (cover, icon, title, tags, its blocks).
  // Edits save themselves; /spaces?id=… opens a space.
  import { goto } from "$lib/nav";
  import { page } from "$app/state";
  import { onDestroy, untrack } from "svelte";
  import { list, versions } from "$lib/data/live.svelte";
  import {
    cleanTrash, createSpace, deleteForever, duplicateSpace, filterSpaces, flatten, linkedChildren, newBlock, removeBlock, loadBlocks, loadSpaces, restoreSpace, saveBlocks,
    saveSpace, spacesApi, tagsOf, trashSpace, type Block, type Space,
  } from "$lib/data/spaces";
  import TagDialogs from "$lib/diary/TagDialogs.svelte";
  import { colorOf, placeTags, scoped } from "$lib/data/tags";
  import type { NoteTag } from "$lib/home/homeData.svelte";
  import { templates } from "$lib/prefs.svelte";
  import SpaceEditor from "$lib/spaces/SpaceEditor.svelte";
  import { Editor as EditorState } from "$lib/spaces/editorState.svelte";
  import GlyphPicker from "$lib/ui/GlyphPicker.svelte";
  import LayoutsDialog from "$lib/spaces/LayoutsDialog.svelte";
  import { fromMarkdown, toMarkdown } from "$lib/spaces/markdown";
  import SpaceCover from "$lib/spaces/SpaceCover.svelte";
  import SpaceIcon from "$lib/spaces/SpaceIcon.svelte";
  import Dialog from "$lib/ui/Dialog.svelte";
  import Icon from "$lib/ui/Icon.svelte";
  import Menu from "$lib/ui/Menu.svelte";
  import { sideScroll } from "$lib/ui/sideScroll";
  import { snackbar } from "$lib/ui/snackbar.svelte";
  import { saveLayout } from "$lib/spaces/layouts";
  import { lock } from "$lib/security/lock.svelte";
  import { laptop } from "$lib/prefs.svelte";
  import { rightClick, type MenuItem } from "$lib/ui/rightClick.svelte";
  import { onFlush } from "$lib/flush";
  import { autosize } from "$lib/ui/autosize";

  // ---- All spaces, and what links where (the Rust side keeps an index, so no space's blocks are
  // loaded here but the open one's)
  let spaces = $state<Space[]>([]);
  let linksOf = $state(new Map<string, string[]>());
  /** Spaces whose text holds the search words */
  let textHits = $state(new Set<string>());
  let tagRows = $state<NoteTag[]>([]);
  const tags = $derived(scoped(tagRows, "space"));
  let loaded = $state(false);
  $effect(() => {
    versions.of("notion_spaces");
    versions.of("space_blocks");
    untrack(async () => {
      const [all, index] = await Promise.all([loadSpaces(), spacesApi.index()]);
      spaces = all;
      linksOf = new Map(index.map((x) => [x.id, x.links]));
      if (!loaded) {
        loaded = true;
        cleanTrash(all);
      }
    });
  });
  $effect(() => {
    versions.of("note_tags");
    list<NoteTag>("note_tags").then((t) => {
      tagRows = t;
      placeTags(t);
    });
  });
  templates.load();

  const live = $derived(spaces.filter((s) => !s.isDeleted));
  const trash = $derived(spaces.filter((s) => s.isDeleted).sort((a, b) => b.deletedAt - a.deletedAt));
  let query = $state("");
  let tagFilter = $state<string | null>(null);
  let sort = $state<"LATEST" | "OLDEST" | "TITLE">("LATEST");
  const SORTS: ["LATEST" | "OLDEST" | "TITLE", string][] = [["LATEST", "Latest"], ["OLDEST", "Oldest"], ["TITLE", "A–Z"]];
  const filtering = $derived(!!query.trim() || !!tagFilter);
  // Searching inside spaces: asked of the Rust side as the words change (and after each save)
  $effect(() => {
    const q = query.trim();
    versions.of("space_blocks");
    if (!q) return void (textHits = new Set());
    const t = setTimeout(async () => {
      const ids = await spacesApi.search(q);
      if (query.trim() === q) textHits = new Set(ids);
    }, 120);
    return () => clearTimeout(t);
  });
  const shown = $derived(filterSpaces(live, textHits, query, tagFilter, sort));
  const children = $derived(linkedChildren(spaces, linksOf));
  // Hidden spaces (a laptop setting) leave the list but still show under spaces that link them, and in search
  const hiddenIds = $derived(new Set(laptop.json<string[]>("hidden_spaces", [])));
  const hidden = $derived(live.filter((s) => hiddenIds.has(s.id)));
  function setHidden(s: Space, hide: boolean) {
    const next = [...hiddenIds].filter((id) => id !== s.id && spaces.some((x) => x.id === id));
    laptop.setJson("hidden_spaces", hide ? [...next, s.id] : next);
    if (hide) snackbar.undo(`“${s.title || "Untitled"}” hidden from the list`, () => setHidden(s, false));
  }
  let showHidden = $state(false);

  // Ctrl+N on this page
  $effect(() => {
    const onNew = () => newSpace();
    window.addEventListener("loom:new", onNew);
    return () => window.removeEventListener("loom:new", onNew);
  });
  // The spaces list can be hidden to give the open space the whole width (remembered)
  const listHidden = $derived(laptop.bool("spaces_list_hidden"));
  const setListHidden = (hide: boolean) => laptop.set("spaces_list_hidden", "bool", hide);

  // Every space is listed on its own; spaces linked from another one are also shown under it
  // Sub-pages (laptop, on by default here): a space linked from another is listed only under it.
  // Spaces that only link to each other in a ring stay at the top, so nothing goes missing.
  const subPages = $derived(laptop.bool("spaces_subpages", true));
  const parentsOf = $derived.by(() => {
    const m = new Map<string, string[]>();
    for (const [p, kids] of children) for (const k of kids) m.set(k, [...(m.get(k) ?? []), p]);
    return m;
  });
  const underParent = $derived.by(() => {
    if (!subPages) return new Set<string>();
    const kidIds = new Set(parentsOf.keys());
    const top = live.filter((x) => !kidIds.has(x.id)).map((x) => x.id);
    const reached = new Set(top);
    const queue = [...top];
    while (queue.length) for (const k of children.get(queue.shift()!) ?? []) if (!reached.has(k)) (reached.add(k), queue.push(k));
    // Not reachable from the top (a ring): the first of each stays at the top
    for (const x of live) if (!reached.has(x.id)) {
      reached.add(x.id);
      const q2 = [x.id];
      while (q2.length) for (const k of children.get(q2.shift()!) ?? []) if (!reached.has(k)) (reached.add(k), q2.push(k));
      kidIds.delete(x.id);
    }
    return kidIds;
  });
  const roots = $derived(query.trim() ? shown : shown.filter((s) => !hiddenIds.has(s.id) && !underParent.has(s.id)));
  // Breadcrumbs: the open space's first parent, its parent… (no loops)
  const crumbs = $derived.by(() => {
    const out: Space[] = [];
    let id = openId;
    const seen = new Set<string>([id ?? ""]);
    for (let i = 0; i < 8 && id; i++) {
      const p = (parentsOf.get(id) ?? []).find((x) => !seen.has(x));
      const sp = p ? live.find((x) => x.id === p) : undefined;
      if (!sp) break;
      out.unshift(sp);
      seen.add(sp.id);
      id = sp.id;
    }
    return out;
  });
  // ---- Move to… another parent (or the top): the link blocks move with it
  let moveFor = $state<Space | null>(null);
  let moveTo = $state("");
  /** Moves a space under another (a link block at the end of it) or to the top (""), taking its links out of
   * the spaces it was under. Gives back Undo. */
  async function moveSpace(s: Space, to: string): Promise<() => Promise<void>> {
    const before = new Map<string, Block[]>();
    const blocksOf = async (p: string) => (p === openId && editor ? editor.blocks : await loadBlocks(p));
    const put = async (p: string, b: Block[]) => (p === openId && editor ? editor.set(b) : saveBlocks(p, b));
    const drop = (blocks: Block[]) => flatten(blocks).filter((x) => x.block.type === "SPACE" && x.block.url === s.id).reduce((t, x) => removeBlock(t, x.block.id), blocks);
    for (const p of parentsOf.get(s.id) ?? []) {
      const b = await blocksOf(p);
      before.set(p, b);
      await put(p, drop(b));
    }
    if (to) {
      const b = before.get(to) ?? (await blocksOf(to));
      if (!before.has(to)) before.set(to, b);
      await put(to, [...drop(b), newBlock("SPACE", { url: s.id, content: s.title })]);
    }
    versions.bump("space_blocks");
    return async () => {
      for (const [p, b] of before) await put(p, b);
      versions.bump("space_blocks");
    };
  }
  async function runMove() {
    const s = moveFor!;
    moveFor = null;
    await moveSpace(s, moveTo);
    snackbar.show(moveTo ? `Moved under “${live.find((x) => x.id === moveTo)?.title || "Untitled"}”` : "Moved to the top level");
  }

  // ---- Drag a space onto another in the list to make it a sub-space (a link to it goes at the end of the other);
  // onto the empty part of the list to bring it back to the top. Pointer-based (the window takes native drags for files).
  let drag = $state<{ s: Space; x: number; y: number; over: string | null; moving: boolean } | null>(null);
  let dragJustEnded = false;
  /** The space and everything under it (it can't go inside its own sub-space) */
  function familyOf(id: string): Set<string> {
    const out = new Set([id]);
    const q = [id];
    while (q.length) for (const k of children.get(q.shift()!) ?? []) if (!out.has(k)) (out.add(k), q.push(k));
    return out;
  }
  function dragStart(e: PointerEvent, s: Space) {
    if (e.button !== 0 || filtering || e.pointerType === "touch") return;
    const x0 = e.clientX, y0 = e.clientY;
    const family = familyOf(s.id);
    const move = (ev: PointerEvent) => {
      if (!drag && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const row = el?.closest<HTMLElement>("[data-space-row]")?.dataset.spaceRow ?? null;
      const inList = !!el?.closest("[data-space-list]");
      const over = row ? (family.has(row) ? null : row) : inList ? "" : null;
      drag = { s, x: ev.clientX, y: ev.clientY, over, moving: true };
    };
    const up = async () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      const d = drag;
      drag = null;
      if (!d) return;
      dragJustEnded = true;
      setTimeout(() => (dragJustEnded = false), 0);
      if (d.over === null) return;
      const was = parentsOf.get(s.id) ?? [];
      if (d.over === "" && !was.length) return;
      if (d.over && was.length === 1 && was[0] === d.over) return;
      const undo = await moveSpace(s, d.over);
      const name = d.over ? live.find((x) => x.id === d.over)?.title || "Untitled" : "";
      if (d.over) expanded[d.over] = true;
      snackbar.undo(d.over ? `“${s.title || "Untitled"}” is now under “${name}”` : `“${s.title || "Untitled"}” moved to the top level`, undo);
    };
    const cancel = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      drag = null;
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
  }
  // Grouped by tag (a laptop setting): a space with two tags shows under both; "No tag" last
  const grouped = $derived(laptop.bool("spaces_group_by_tag"));
  const groups = $derived.by(() => {
    if (!grouped || filtering) return null;
    const out = usedTags.toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
      .map((t) => ({ tag: t as string | null, items: roots.filter((s) => tagsOf(s).includes(t)) }))
      .filter((g) => g.items.length);
    const none = roots.filter((s) => !tagsOf(s).length);
    if (none.length) out.push({ tag: null, items: none });
    return out;
  });
  // ---- Editing and deleting tags (hold a tag)
  const tagItems = (n: string): MenuItem[] => [
    { label: "Edit", run: () => editTagNamed(n) },
    { label: "Delete", danger: true, run: () => deleteTagNamed(n) },
  ];
  const tagByName = (n: string) => tags.find((t) => t.name === n) ?? { name: n, colorHex: "" };
  function editTagNamed(n: string) {
    tagDialogs.openEdit(tagByName(n), (to) => {
      if (tagFilter === n) tagFilter = to;
    });
  }
  function deleteTagNamed(n: string) {
    tagDialogs.confirmDelete(tagByName(n), () => {
      if (tagFilter === n) tagFilter = null;
    });
  }
  const usedTags = $derived([...new Set(live.flatMap(tagsOf))]);
  const tagColor = (name: string) => colorOf(tags, name);
  let expanded = $state<Record<string, boolean>>({});
  let showTrash = $state(false);

  // ---- The open space
  let openId = $state<string | null>(null);
  let editor = $state<EditorState | null>(null);
  /** Each space's editor while Spaces is open (keeps Undo when switching spaces) */
  const editors = new Map<string, EditorState>();
  const space = $derived(spaces.find((s) => s.id === openId) ?? null);
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let pending: { id: string; blocks: Block[]; quiet: boolean } | null = null;
  async function flush() {
    clearTimeout(saveTimer);
    const p = pending;
    pending = null;
    if (!p) return;
    await saveBlocks(p.id, p.blocks);
    const s = spaces.find((x) => x.id === p.id);
    if (s && !p.quiet) await saveSpace({ ...s, updatedAt: Date.now() });
  }
  /** Private spaces ask for the password first; false when that's cancelled */
  async function mayOpen(id: string): Promise<boolean> {
    const s = spaces.find((x) => x.id === id) ?? (await loadSpaces()).find((x) => x.id === id);
    if (!s?.isPrivate) return true;
    return lock.require(`“${s.title || "Untitled"}” is a private space.`, id);
  }
  async function open(id: string | null) {
    await flush();
    if (id && !(await mayOpen(id))) {
      // Cancelled: back to the space that was open, or the first one that isn't locked
      const back = openId && openId !== id && spaces.some((s) => s.id === openId) ? openId : null;
      goto(back ? `/spaces?id=${back}` : "/spaces", { replaceState: true });
      return;
    }
    openId = id;
    if (!id) return void (editor = null);
    const blocks = await loadBlocks(id);
    if (openId !== id) return;
    // Back to a space opened before: the same editor, so its Undo history is still there (unless the
    // space changed meanwhile, e.g. on Home or from the phone)
    const kept = editors.get(id);
    if (kept && JSON.stringify(kept.blocks) === JSON.stringify(blocks)) {
      kept.selected = [];
      kept.slashFor = null;
      kept.focusAt = null;
      editor = kept;
      (window as any).__loomEditor = kept;
      return;
    }
    const e = new EditorState(blocks, (b, quiet = false) => {
      // trees are never changed in place, so no copy is needed; one real edit makes it "edited"
      pending = { id, blocks: b, quiet: quiet && (pending?.id !== id || pending.quiet) };
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flush, 400);
    });
    e.spaceId = id;
    e.openSpace = (sid) => goto(`/spaces?id=${sid}`);
    e.openCanvas = (cid) => goto(cid ? `/spaces?id=${id}&canvas=${cid}` : `/spaces?id=${id}`);
    // The title, icon, cover and tags are part of the page's Undo too
    e.pageState = {
      get: () => {
        const s = spaces.find((x) => x.id === id);
        return s ? { title: s.title, icon: s.icon, bannerUrl: s.bannerUrl, tagsJson: s.tagsJson } : null;
      },
      set: (v) => {
        const s = spaces.find((x) => x.id === id);
        if (s && v) {
          Object.assign(s, v);
          saveSpace({ ...s, ...(v as Partial<Space>) });
        }
      },
    };
    e.createLinkedSpace = async () => {
      const s = await createSpace({ title: "" });
      return s;
    };
    editor = e;
    editors.set(id, e);
    (window as any).__loomEditor = e; // the tests drive time-based blocks through it
  }
  // Keep the editor's list of spaces current (for links)
  $effect(() => {
    if (editor) editor.spaces = spaces;
  });
  // A space in the trash opens read-only (to look before restoring it)
  $effect(() => {
    if (editor && space) editor.readOnly = editor.frozen = space.isDeleted;
  });
  // /spaces?id=… opens that space; otherwise the page starts empty (pick one from the list)
  $effect(() => {
    if (!loaded) return;
    const want = page.url.searchParams.get("id");
    untrack(() => {
      // A space just made may not be in the list yet: it opens all the same and shows once the list catches up
      const target = want;
      if (target !== openId || !editor) open(target).then(() => editor && (editor.canvas = page.url.searchParams.get("canvas")));
      else if (editor) editor.canvas = page.url.searchParams.get("canvas");
    });
  });
  // "Lock now" (or the password just set) closes a private space that's open
  $effect(() => {
    if (!space?.isPrivate || lock.isOpen(space.id)) return;
    untrack(async () => {
      await flush();
      openId = null;
      editor = null;
      goto("/spaces", { replaceState: true });
    });
  });
  // A timeline event's canvas, shown in place of the space
  const canvasCard = $derived(editor?.canvas ? editor.get(editor.canvas) : null);
  const canvasParent = $derived(editor?.canvas && canvasCard ? editor.parentOf(editor.canvas) : null);
  // Closing the window or installing an update saves the last edits (they wait 0.4 s otherwise)
  const unflush = onFlush(flush);
  onDestroy(() => {
    unflush();
    flush();
  });

  async function patchSpace(p: Partial<Space>, quiet = false) {
    if (!space) return;
    await saveSpace({ ...space, ...p, ...(quiet ? {} : { updatedAt: Date.now() }) });
  }
  /** A change to the title, icon, cover or tags: one step in the page's Undo */
  function patchPage(p: Partial<Space>, group = "") {
    if (!space || !editor) return;
    editor.pageChanged(editor.pageState?.get(), group);
    patchSpace(p, true);
  }
  let titleTimer: ReturnType<typeof setTimeout> | undefined;
  function setTitle(t: string) {
    if (!space) return;
    editor?.pageChanged({ title: space.title, icon: space.icon, bannerUrl: space.bannerUrl, tagsJson: space.tagsJson }, "title");
    space.title = t;
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => patchSpace({ title: t }), 400);
  }

  // ---- Private: asks for the in-app password to open (set in Settings ▸ Privacy)
  let needPassword = $state(false);
  async function togglePrivate(s: Space | null = space) {
    if (!s) return;
    if (s.isPrivate) {
      // Only someone who can open it may make it not private
      if (!(await mayOpen(s.id))) return;
      await saveSpace({ ...s, isPrivate: false });
      // Encrypted: stored as plain text again
      if (vault.enabled) await saveBlocks(s.id, s.id === openId && editor ? editor.blocks : await loadBlocks(s.id));
      return;
    }
    if (!lock.hasPassword) return void (needPassword = true);
    lock.allow(s.id); // stays open for you until Loom closes
    await saveSpace({ ...s, isPrivate: true });
    // Encryption on and unlocked: sealed right away (otherwise at the next unlock)
    if (vault.enabled) await saveBlocks(s.id, s.id === openId && editor ? editor.blocks : await loadBlocks(s.id));
    snackbar.show("Private: it asks for your password next time Loom opens");
  }
  async function duplicate(s: Space) {
    await flush();
    const c = await duplicateSpace(s, s.id === openId && editor ? editor.blocks : (await loadBlocks(s.id)));
    snackbar.show("Duplicated");
    goto(`/spaces?id=${c.id}`);
  }

  // ---- Right-click (or hold) a space in the list: its options
  const spaceItems = (s: Space): MenuItem[] => [
    { label: "Open", run: () => goto(`/spaces?id=${s.id}`) },
    { label: s.isPinned ? "Unpin" : "Pin to the top", run: () => saveSpace({ ...s, isPinned: !s.isPinned }) },
    { label: hiddenIds.has(s.id) ? "Show in the list" : "Hide from the list", run: () => setHidden(s, !hiddenIds.has(s.id)) },
    { label: s.isPrivate ? "Make not private" : "Make private", run: () => togglePrivate(s) },
    { label: "Duplicate Space", run: () => duplicate(s) },
    { label: "Move to…", run: () => ((moveFor = s), (moveTo = parentsOf.get(s.id)?.[0] ?? "")) },
    { label: "Move to Trash", danger: true, run: () => toTrash(s) },
  ];
  // Folded tag groups (a laptop setting; "" = No tag)
  const folded = $derived(new Set(laptop.json<string[]>("spaces_folded_tags", [])));
  function toggleFold(tag: string) {
    const next = new Set(folded);
    if (next.has(tag)) next.delete(tag);
    else next.add(tag);
    laptop.setJson("spaces_folded_tags", [...next]);
  }

  // ---- New, duplicate, trash
  let focusTitle = false;
  async function newSpace(blocks?: Block[], p: Partial<Space> = {}) {
    const s = await createSpace(p, blocks);
    focusTitle = true;
    await goto(`/spaces?id=${s.id}`);
  }
  // A new space starts with its title ready to type
  $effect(() => {
    if (!space || !editor || !focusTitle) return;
    focusTitle = false;
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#space-title")?.focus());
  });
  let layoutsOpen = $state(false);
  async function toTrash(s: Space) {
    await flush();
    await trashSpace(s);
    snackbar.undo(`“${s.title || "Untitled"}” moved to the trash`, () => restoreSpace({ ...s, isDeleted: true }));
    if (s.id === openId) goto(`/spaces`);
  }
  let emptyOpen = $state(false);
  let forever = $state<Space | null>(null);

  // ---- Page menus and dialogs
  let iconOpen = $state(false);
  let tagsOpen = $state(false);
  let tagDialogs: TagDialogs;
  let layoutName = $state("");
  let saveLayoutOpen = $state(false);
  let mdOpen = $state(false);
  let mdText = $state("");
  async function copyMarkdown() {
    if (!space || !editor) return;
    await navigator.clipboard.writeText(toMarkdown(space.title, editor.blocks));
  }
  // The list draws 200 spaces at a time
  let listLimit = $state(200);
  // ---- Export (laptop only): a .md file, or print / PDF of just this page
  async function exportMarkdown() {
    if (!space || !editor) return;
    const safe = (space.title.trim() || "Untitled").replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80);
    const path = await saveFile({ defaultPath: `${safe}.md`, filters: [{ name: "Markdown", extensions: ["md"] }] });
    if (!path) return;
    try {
      await invoke("export_text", { path, text: toMarkdown(space.title, editor.blocks) });
      snackbar.show("Exported");
    } catch (e) {
      snackbar.show(String(e));
    }
  }
  function printSpace(pdf: boolean) {
    if (pdf) snackbar.show("Pick “Save as PDF” (or Microsoft Print to PDF) as the printer");
    if (editor) editor.showAll = true;
    document.documentElement.dataset.printSpace = "";
    const done = () => {
      delete document.documentElement.dataset.printSpace;
      if (editor) editor.showAll = false;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), pdf ? 600 : 50);
    snackbar.show("Copied as Markdown");
  }
  function importMarkdown() {
    if (!editor) return;
    editor.set([...editor.blocks, ...fromMarkdown(mdText)]);
    mdOpen = false;
    snackbar.show("Markdown added to the page");
  }
  function setTags(next: string[]) {
    patchPage({ tagsJson: JSON.stringify(next) });
  }
  const relTime = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
</script>

{#if drag}<div class="drag-ghost" style:left="{drag.x + 12}px" style:top="{drag.y + 8}px" aria-hidden="true"><SpaceIcon icon={drag.s.icon} size={16} />{drag.s.title || "Untitled"}{#if drag.over === ""}<span class="small muted"> · to the top</span>{/if}</div>{/if}
<div class={["spaces", { "list-hidden": listHidden && !phone.on, "space-dragging": !!drag, phone: phone.on, "space-open": !!(space && editor) }]}>
  {#if !listHidden}
  <section class="card listing" aria-label="Spaces list">
    <header class="row">
      <h1 class="spacer">Spaces</h1>
      {#if !phone.on}<button class="icon-btn" aria-label="Hide the spaces list" title="Hide the spaces list" onclick={() => setListHidden(true)}><Icon name="menuOpen" size={20} /></button>{/if}
      <Menu label="New space" text="+ New">
        {#snippet items(close)}
          <button onclick={() => { close(); newSpace(); }}>Blank space</button>
          <button onclick={() => { close(); layoutsOpen = true; }}>From a layout…</button>
        {/snippet}
      </Menu>
    </header>
    <input class="field" type="search" placeholder="Search spaces & contents..." aria-label="Search spaces" bind:value={query} dir="auto" />
    <div class="row filters">
      <div class="tag-row" {@attach sideScroll}>
        <button class={["chip", { selected: !tagFilter }]} onclick={() => (tagFilter = null)}>All</button>
        {#each usedTags as t (t)}
          <button class={["chip", "tag", { selected: tagFilter === t }]} style:--tag={tagColor(t)} aria-pressed={tagFilter === t} title="Hold to edit or delete"
            {@attach rightClick(() => tagItems(t), `Tag ${t}`)}
            onclick={() => (tagFilter = tagFilter === t ? null : t)}>{t}</button>
        {/each}
      </div>
      <button class={["icon-btn", "group-btn", { on: grouped }]} aria-label="Group by tag" aria-pressed={grouped} title={grouped ? "Stop grouping by tag" : "Group by tag"}
        onclick={() => laptop.set("spaces_group_by_tag", "bool", !grouped)}><Icon name="label" size={20} /></button>
      <button class={["icon-btn", "group-btn", { on: subPages }]} aria-label="Sub-pages under their parent" aria-pressed={subPages} title={subPages ? "Linked spaces show only under their parent (tap to list every space)" : "List linked spaces only under their parent"}
        onclick={() => laptop.set("spaces_subpages", "bool", !subPages)}>⤷</button>
      <Menu label="Sort spaces" btnClass="chip sort-pick">
        {#snippet face()}<span>{SORTS.find(([k]) => k === sort)?.[1]}</span><Icon name="expand" size={18} />{/snippet}
        {#snippet items(close)}
          {#each SORTS as [k, label]}
            <button type="button" role="menuitemradio" aria-checked={sort === k} onclick={() => { sort = k; close(); }}>
              <span class="tick">{#if sort === k}<Icon name="check" size={18} />{/if}</span>{label}
            </button>
          {/each}
        {/snippet}
      </Menu>
    </div>

    <nav class={["tree", { "drop-top": drag?.over === "" }]} aria-label="Spaces" data-space-list>
      {#if loaded && !live.length}
        <p class="muted empty">No spaces yet. Make one with “+ New”.</p>
      {:else if loaded && !shown.length}
        <p class="muted empty">No spaces match.</p>
      {/if}
      {#snippet item(s: Space, depth: number, seen: Set<string>)}
        {@const kids = filtering ? [] : (children.get(s.id) ?? []).filter((k) => !seen.has(k))}
        <div class={["item-row", { "drop-on": drag?.over === s.id, dragging: drag?.s.id === s.id }]} style:padding-left="{depth * 16}px" data-space-row={s.id}>
          {#if kids.length}
            <button class={["fold", { open: expanded[s.id] }]} aria-label={expanded[s.id] ? "Hide linked spaces" : "Show linked spaces"} aria-expanded={!!expanded[s.id]} onclick={() => (expanded[s.id] = !expanded[s.id])}>▶</button>
          {:else}<span class="fold-gap"></span>{/if}
          <a href="/spaces?id={s.id}" class={["item", { sel: s.id === openId }]} aria-current={s.id === openId ? "page" : undefined}
            title="Drag onto another space to put it under that one"
            draggable="false"
            onpointerdown={(e) => dragStart(e, s)}
            onclick={(e) => { if (dragJustEnded) e.preventDefault(); }}
            {@attach rightClick(() => spaceItems(s), "Space options")}>
            <SpaceIcon icon={s.icon} size={20} />
            <span class="name" dir="auto">{s.title || "Untitled"}</span>
            {#if s.isPrivate}<span class="mark" title="Private"><Icon name="lock" size={13} /></span>{/if}
            {#if s.isPinned}<span class="mark" title="Pinned"><Icon name="pin" size={13} /></span>{/if}
            {#if hiddenIds.has(s.id)}<span class="mark" title="Hidden from the list"><Icon name="hidden" size={13} /></span>{/if}
          </a>
        </div>
        {#if expanded[s.id]}
          {#each kids as k (k)}
            {@const kid = spaces.find((x) => x.id === k)}
            {#if kid}{@render item(kid, depth + 1, new Set([...seen, s.id]))}{/if}
          {/each}
        {/if}
      {/snippet}
      {#if groups}
        {#each groups as g (g.tag ?? "")}
          {@const shut = folded.has(g.tag ?? "")}
          <button type="button" class={["group-head", { shut }]} aria-label={g.tag ?? "No tag"} aria-expanded={!shut} title={shut ? "Show these spaces" : "Fold these spaces"}
            style:--tag={g.tag ? tagColor(g.tag) : "var(--outline)"} onclick={() => toggleFold(g.tag ?? "")}>
            <span class="caret">▶</span><span class="dot"></span><span class="small" dir="auto">{g.tag ?? "No tag"}</span>
            {#if shut}<span class="small muted">{g.items.length}</span>{/if}<span class="line"></span>
          </button>
          {#if !shut}
            {#each g.items as s (s.id)}
              {@render item(s, 0, new Set([s.id]))}
            {/each}
          {/if}
        {/each}
      {:else}
        {#each roots.slice(0, listLimit) as s (s.id)}
          {@render item(s, 0, new Set([s.id]))}
        {/each}
        {#if roots.length > listLimit}<button class="btn text tiny" onclick={() => (listLimit += 200)}>Show {Math.min(200, roots.length - listLimit)} more of {roots.length - listLimit}</button>{/if}
      {/if}
    </nav>

    {#if hidden.length}
      <button class="trash-toggle" aria-expanded={showHidden} onclick={() => (showHidden = !showHidden)}>
        <Icon name="hidden" size={18} /><span class="spacer">Hidden</span><span class="small muted">{hidden.length}</span>
      </button>
      {#if showHidden}
        <div class="trash" aria-label="Hidden spaces">
          <p class="small muted">Hidden spaces stay under the spaces that link to them, and search still finds them.</p>
          {#each hidden as s (s.id)}
            <div class="trash-row" {@attach rightClick(() => [
              { label: "Open", run: () => goto(`/spaces?id=${s.id}`) },
              { label: "Unhide", run: () => setHidden(s, false) },
            ], `${s.title || "Untitled"} options`)}>
              <SpaceIcon icon={s.icon} size={18} />
              <a class="name spacer" dir="auto" href="/spaces?id={s.id}">{s.title || "Untitled"}</a>
              <button class="btn text tiny" onclick={() => setHidden(s, false)}>Unhide</button>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
    <button class="trash-toggle" aria-expanded={showTrash} onclick={() => (showTrash = !showTrash)}>
      <Icon name="delete" size={18} /><span class="spacer">Trash</span><span class="small muted">{trash.length}</span>
    </button>
    {#if showTrash}
      <div class="trash" aria-label="Trash">
        {#if !trash.length}
          <p class="small muted">Trash is empty.</p>
        {:else}
          <p class="small muted">Spaces in the trash are deleted for good after 30 days.</p>
          {#each trash as s (s.id)}
            <div class="trash-row" {@attach rightClick(() => [
              { label: "Restore", run: () => restoreSpace(s) },
              { label: "Delete forever", danger: true, run: () => (forever = s) },
            ], `${s.title || "Untitled"} options`)}>
              <SpaceIcon icon={s.icon} size={18} />
              <a class="name spacer" dir="auto" href="/spaces?id={s.id}" title="Look inside (read-only)">{s.title || "Untitled"}</a>
              <button class="btn text tiny" onclick={() => restoreSpace(s)}>Restore</button>
              <button class="btn text tiny danger" onclick={() => (forever = s)}>Delete</button>
            </div>
          {/each}
          <button class="btn text tiny danger" onclick={() => (emptyOpen = true)}>Empty trash</button>
        {/if}
      </div>
    {/if}
  </section>
  {/if}

  {#if space && editor}
    {#if phone.on}<button class="back" onclick={() => goto("/spaces")}><Icon name="chevronLeft" size={22} />Spaces</button>{/if}
    <section class="card page" aria-label="Space" data-space-page>
      {#if canvasCard}
        <div class="canvas-bar">
          <button class="btn text tiny" onclick={() => editor!.openCanvas(null)}>← Back</button>
          <span class="crumbs small muted" dir="auto">{space.title || "Untitled"} ▸ {canvasParent?.content || "Timeline"} ▸ {canvasCard.content || "Event"}</span>
          <span class="spacer"></span>
          <button class="icon-btn" aria-label="Undo" title="Undo" disabled={!editor.canUndo} onclick={() => editor!.undo()}><Icon name="undo" size={20} /></button>
          <button class="icon-btn flip" aria-label="Redo" title="Redo" disabled={!editor.canRedo} onclick={() => editor!.redo()}><Icon name="undo" size={20} /></button>
        </div>
        <input class="title" placeholder="Event" aria-label="Event title" value={canvasCard.content} dir="auto" readonly={editor.isReadOnly(canvasCard.id)}
          oninput={(e) => editor!.update(canvasCard.id, { content: e.currentTarget.value }, `canvas-title:${canvasCard.id}`)} />
        <p class="small muted canvas-note">This event's canvas: only reachable from its timeline.</p>
      {:else}
      <!-- The list hidden: its button waits at the top left, over the cover -->
      {#if listHidden && !phone.on}<button class="show-list" aria-label="Show the spaces list" title="Show the spaces list" onclick={() => setListHidden(false)}><Icon name="menu" size={20} /></button>{/if}
      {#if space.isDeleted}
        <div class="trash-banner" role="status">
          <Icon name="delete" size={18} /><span class="spacer">This space is in the trash, so it's read-only.</span>
          <button class="btn tonal tiny" onclick={() => restoreSpace(space)}>Restore</button>
          <button class="btn text tiny danger" onclick={() => (forever = space)}>Delete forever</button>
        </div>
      {/if}
      {#if crumbs.length}
        <nav class="crumbs small" aria-label="Where this space is">
          {#each crumbs as c (c.id)}<a href="/spaces?id={c.id}" dir="auto">{c.title || "Untitled"}</a><span aria-hidden="true"> ▸ </span>{/each}
          <span dir="auto">{space.title || "Untitled"}</span>
        </nav>
      {/if}
      <SpaceCover banner={space.bannerUrl} onchange={(b) => patchPage({ bannerUrl: b })} />
      <div class="page-head">
        <button class="icon-pick" aria-label="Change icon" title="Change icon" onclick={() => (iconOpen = true)}><SpaceIcon icon={space.icon} size={44} /></button>
        <div class="tools">
          <button class="icon-btn" aria-label="Undo" title="Undo" disabled={!editor.canUndo} onclick={() => editor!.undo()}><Icon name="undo" size={20} /></button>
          <button class="icon-btn flip" aria-label="Redo" title="Redo" disabled={!editor.canRedo} onclick={() => editor!.redo()}><Icon name="undo" size={20} /></button>
          <button class={["icon-btn", { on: space.isPinned }]} aria-label={space.isPinned ? "Unpin" : "Pin"} aria-pressed={space.isPinned} title={space.isPinned ? "Unpin" : "Pin to the top"} onclick={() => patchSpace({ isPinned: !space.isPinned }, true)}><Icon name="pin" size={20} /></button>
          <button class={["icon-btn", { on: space.isPrivate }]} aria-label={space.isPrivate ? "Make not private" : "Make private"} aria-pressed={space.isPrivate} title={space.isPrivate ? "Private: hidden from search" : "Make private"} onclick={() => togglePrivate()}><Icon name="lock" size={20} /></button>
          <Menu label="Space options">
            {#snippet items(close)}
              <button onclick={() => { close(); duplicate(space); }}>Duplicate Space</button>
              <button onclick={() => { close(); layoutName = space.title; saveLayoutOpen = true; }}>Save as a layout…</button>
              <button onclick={() => { close(); setHidden(space, !hiddenIds.has(space.id)); }}>{hiddenIds.has(space.id) ? "Show in the list" : "Hide from the list"}</button>
              <button onclick={() => { close(); copyMarkdown(); }}>Copy as Markdown</button>
              <button onclick={() => { close(); exportMarkdown(); }}>Export as Markdown file…</button>
              <button onclick={() => { close(); printSpace(true); }}>Export as PDF…</button>
              <button onclick={() => { close(); printSpace(false); }}>Print…</button>
              <button onclick={() => { close(); mdText = ""; mdOpen = true; }}>Import Markdown…</button>
              <button class="danger" onclick={() => { close(); toTrash(space); }}>Move to Trash</button>
            {/snippet}
          </Menu>
        </div>
      </div>
      <!-- Long titles wrap onto more lines instead of being cut off -->
      <textarea id="space-title" class="title" rows="1" placeholder="Untitled" aria-label="Title" value={space.title} use:autosize={space.title} readonly={space.isDeleted}
        oninput={(e) => setTitle(e.currentTarget.value.replace(/\n/g, " "))} dir="auto"
        onkeydown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const first = editor!.blocks[0];
            if (first) editor!.focus(first.id, 0);
          }
        }}></textarea>
      <div class="meta">
        {#each tagsOf(space) as t (t)}
          <span class="chip tag selected" style:--tag={tagColor(t)}>{t}</span>
        {/each}
        <button class="btn text tiny" onclick={() => (tagsOpen = true)}>{tagsOf(space).length ? "Edit tags" : "+ Add tags"}</button>
        <span class="small muted">Last edited: {relTime(space.updatedAt)}</span>
      </div>
      {/if}
      <!-- Re-made for each space's editor, so every block talks to the right one -->
      {#key editor}
        <SpaceEditor {editor} />
      {/key}
    </section>
  {:else if loaded && !phone.on}
    <section class="card page empty-page" aria-label="No space open">
      <!-- The list hidden: the same corner button as on a space, and a plain one in the middle -->
      {#if listHidden}<button class="show-list" aria-label="Show the spaces list" title="Show the spaces list" onclick={() => setListHidden(false)}><Icon name="menu" size={20} /></button>{/if}
      <span class="empty-icon"><Icon name="spaces" size={44} /></span>
      <p class="muted">{live.length ? (listHidden ? "Open the spaces list to pick a space, or make a new one." : "Pick a space from the list, or make a new one.") : "Make your first space: a blank page, or start from a layout."}</p>
      <div class="row empty-actions">
        {#if listHidden && live.length}<button class="btn tonal" onclick={() => setListHidden(false)}><Icon name="menu" size={18} /> Show the spaces list</button>{/if}
        <button class="btn filled" onclick={() => newSpace()}>+ New space</button>
        <button class="btn" onclick={() => (layoutsOpen = true)}>From a layout…</button>
      </div>
    </section>
  {/if}
</div>

<Dialog open={moveFor !== null} onclose={() => (moveFor = null)} title="Move “{moveFor?.title || 'Untitled'}”" confirmText="Move" onconfirm={runMove}>
  <p class="small muted">It's listed under the space you pick (a link to it goes at the end there), and leaves its old place.</p>
  <select class="field" aria-label="New parent" bind:value={moveTo}>
    <option value="">Top level (no parent)</option>
    {#each live.filter((x) => x.id !== moveFor?.id) as x (x.id)}<option value={x.id}>{x.title || "Untitled"}</option>{/each}
  </select>
</Dialog>

{#if space}
  <GlyphPicker bind:open={iconOpen} value={space.icon} onpick={(i) => patchPage({ icon: i })} title="Space Icon" />
  <Dialog bind:open={tagsOpen} title="Edit Space Tags" confirmText={null} dismissText="Done">
    <p class="small muted">Tap a tag to add or remove it. Hold a tag to edit or delete it.</p>
    <div class="tag-pick">
      {#each tags as t (t.name)}
        {@const on = tagsOf(space).includes(t.name)}
        <button class={["chip", "tag", { selected: on }]} style:--tag={tagColor(t.name)} aria-pressed={on}
          {@attach rightClick(() => tagItems(t.name), `Tag ${t.name}`)}
          onclick={() => setTags(on ? tagsOf(space).filter((x) => x !== t.name) : [...tagsOf(space), t.name])}>{t.name}</button>
      {/each}
    </div>
    <button class="btn text" onclick={() => tagDialogs.openNew((name) => setTags([...tagsOf(space), name]))}>+ Create New Tag</button>
  </Dialog>
  <Dialog bind:open={saveLayoutOpen} title="Save Space Layout" confirmText="Save Template" confirmEnabled={!!layoutName.trim()} onconfirm={async () => { await saveLayout(layoutName, space.icon.includes("|") ? "📁" : space.icon, editor?.blocks ?? []); saveLayoutOpen = false; snackbar.show("Layout saved"); }}>
    <p class="small muted">Save this space's current layout to use as a template later.</p>
    <label class="field-label" for="layout-name">Template Name</label>
    <input id="layout-name" class="field" bind:value={layoutName} dir="auto" />
  </Dialog>
  <Dialog bind:open={mdOpen} title="Import Markdown" confirmText="Import" confirmEnabled={!!mdText.trim()} onconfirm={importMarkdown} width={560}>
    <textarea class="field md" rows="10" placeholder="Paste your markdown here..." aria-label="Markdown" bind:value={mdText}></textarea>
  </Dialog>
{/if}

<Dialog bind:open={needPassword} title="Set a password first" confirmText="Open Settings" onconfirm={() => { needPassword = false; goto("/settings#privacy"); }}>
  <p>Private spaces ask for a password before they open. Set one in Settings ▸ Privacy, then lock this space.</p>
</Dialog>

<LayoutsDialog bind:open={layoutsOpen} onpick={(blocks, l) => newSpace(blocks, { title: l.id === "empty" ? "" : l.name, icon: l.icon })} />
<TagDialogs scope="space" bind:this={tagDialogs} />

<Dialog open={forever !== null} onclose={() => (forever = null)} title="Delete Permanently?" confirmText="Delete Permanently" destructive onconfirm={async () => { const s = forever!; forever = null; await deleteForever(s); }}>
  <p>“{forever?.title || "Untitled"}” and everything in it will be gone for good.</p>
</Dialog>
<Dialog bind:open={emptyOpen} title="Empty trash?" confirmText="Empty trash" destructive onconfirm={async () => { emptyOpen = false; for (const s of trash) await deleteForever(s); }}>
  <p>{trash.length} space{trash.length === 1 ? "" : "s"} will be deleted for good.</p>
</Dialog>

<style>
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-bottom: 4px;
    color: var(--on-surface-variant);
  }
  .crumbs a {
    color: var(--primary);
    text-decoration: none;
  }
  .crumbs a:hover {
    text-decoration: underline;
  }
  /* Phone: the list fills the page; an open space takes the whole page, with Back above it */
  .spaces.phone {
    display: flex;
    flex-direction: column;
    height: auto;
    min-height: 0;
    gap: 8px;
  }
  .spaces.phone .listing {
    max-height: none;
  }
  .spaces.phone .tree {
    overflow: visible;
  }
  .spaces.phone.space-open .listing {
    display: none;
  }
  .spaces.phone .page {
    overflow: visible;
    padding: 0 6px 24px;
  }
  .back {
    align-self: flex-start;
    display: flex;
    align-items: center;
    gap: 2px;
    min-height: 40px;
    padding: 0 10px 0 2px;
    border: none;
    background: none;
    color: var(--primary);
    font: inherit;
    font-weight: 600;
    font-size: 1.05rem;
  }
  .spaces {
    box-sizing: border-box;
    height: 100%;
    min-height: 600px;
    padding: 24px 32px;
    display: grid;
    grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
    gap: 16px;
  }
  .spaces > :global(section) {
    min-height: 0;
  }
  .spaces.list-hidden {
    grid-template-columns: minmax(0, 1fr);
  }
  @media (max-width: 900px) {
    .spaces {
      height: auto;
      grid-template-columns: minmax(0, 1fr);
    }
    .listing {
      max-height: 55vh;
    }
  }
  .card {
    background: var(--surface-container);
    border-radius: 24px;
    padding: 16px;
  }
  .listing {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h1 {
    font-size: 1.5rem;
    font-weight: 700;
  }
  .filters {
    gap: 6px;
    align-items: center;
  }
  .tag-row {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 6px;
    align-items: center;
    overflow-x: auto;
    scrollbar-width: none; /* the mouse wheel scrolls it sideways */
  }
  /* Every chip and the two buttons beside them carry an outline */
  .tag-row > :global(*) {
    flex: none;
    height: 34px;
    box-sizing: border-box;
    border: 1px solid var(--outline-variant);
  }
  .filters :global(.sort-pick) {
    flex: none;
    height: 34px;
    gap: 2px;
    padding: 0 4px 0 10px;
    border: 1px solid var(--outline-variant);
    color: var(--on-surface);
  }
  .tick {
    display: inline-flex;
    width: 18px;
    color: var(--primary);
  }
  /* The tag's colour tints the chip; the text stays readable in both themes */
  .tag.selected {
    color: var(--on-surface);
    border-color: var(--tag) !important;
    background: color-mix(in srgb, var(--tag) 22%, transparent);
  }
  .tag-row > .chip.selected:not(.tag) {
    border-color: var(--primary);
  }
  .tree {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .empty {
    text-align: center;
    margin-top: 24px;
  }
  .item-row.drop-on .item {
    background: var(--secondary-container);
    box-shadow: inset 0 0 0 2px var(--primary);
  }
  .item-row.dragging {
    opacity: 0.5;
  }
  .space-dragging .tree {
    cursor: grabbing;
    user-select: none;
  }
  .tree.drop-top {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 50%, transparent);
    border-radius: 12px;
  }
  .drag-ghost {
    position: fixed;
    z-index: 100;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 10px;
    background: var(--surface-container-highest);
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
    pointer-events: none;
    font-size: 0.9rem;
  }
  .item-row {
    display: flex;
    align-items: center;
  }
  .fold,
  .fold-gap {
    width: 20px;
    flex: none;
  }
  .fold {
    height: 24px;
    border: none;
    background: transparent;
    font-size: 0.6rem;
    color: var(--on-surface-variant);
    transition: transform 120ms;
  }
  .fold.open {
    transform: rotate(90deg);
  }
  .item {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 12px;
    color: var(--on-surface);
    text-decoration: none;
  }
  .item:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .item.sel {
    background: color-mix(in srgb, var(--primary) 18%, transparent);
    font-weight: 600;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item .name {
    flex: 1;
  }
  .mark {
    display: flex;
    color: var(--on-surface-variant);
  }
  .group-btn {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 8px;
    border: 1px solid var(--outline-variant);
  }
  .group-btn.on {
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
  .group-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 6px 2px;
    color: var(--on-surface-variant);
  }
  .group-head {
    width: 100%;
    border: none;
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: 6px;
  }
  .group-head:hover {
    color: var(--on-surface);
  }
  .group-head .caret {
    font-size: 0.6rem;
    transform: rotate(90deg);
    transition: transform 0.15s;
  }
  .group-head.shut .caret {
    transform: none;
  }
  .group-head .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--tag);
    flex: none;
  }
  .group-head .line {
    flex: 1;
    height: 1px;
    background: color-mix(in srgb, var(--on-surface) 12%, transparent);
  }
  .trash-toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: none;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
    background: transparent;
    color: var(--on-surface-variant);
  }
  .trash {
    max-height: 30%;
    overflow-y: auto;
  }
  .trash-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
  }
  .tiny {
    min-height: 28px;
    font-size: 0.8rem;
    padding: 0 8px;
  }
  .page {
    overflow-y: auto;
    padding: 0 48px 24px;
    position: relative;
  }
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    margin-top: 16px;
  }
  .icon-pick {
    border: none;
    background: transparent;
    padding: 4px;
    border-radius: 12px;
  }
  .icon-pick:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .tools .icon-btn {
    color: var(--on-surface-variant);
  }
  .tools .icon-btn.on {
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 14%, transparent);
  }
  .tools .icon-btn:disabled {
    opacity: 0.35;
  }
  .flip :global(svg) {
    transform: scaleX(-1);
  }
  .title {
    width: 100%;
    border: none;
    background: transparent;
    resize: none;
    overflow: hidden;
    field-sizing: content;
    font: inherit;
    font-size: 2rem;
    font-weight: 800;
    color: var(--on-surface);
    outline: none;
    padding: 6px 0;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 12px;
  }
  .tag-pick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .md {
    font-family: var(--mono);
  }
  .canvas-bar {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 12px 0 6px;
    background: var(--surface-container);
  }
  .crumbs {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .canvas-note {
    margin: 0 0 12px;
  }
  .show-list {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 6;
    display: flex;
    padding: 6px;
    border: none;
    border-radius: 10px;
    color: var(--on-surface);
    background: color-mix(in srgb, var(--surface-container) 55%, transparent);
    backdrop-filter: blur(4px);
    opacity: 0.75;
  }
  .show-list:hover,
  .show-list:focus-visible {
    opacity: 1;
    background: color-mix(in srgb, var(--surface-container) 85%, transparent);
  }
  .trash-banner {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--error) 12%, transparent);
    color: var(--on-surface);
  }
  .empty-page {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    text-align: center;
  }
  .empty-icon {
    display: flex;
    color: color-mix(in srgb, var(--primary) 60%, transparent);
  }
  .empty-actions {
    gap: 8px;
    justify-content: center;
  }
</style>
