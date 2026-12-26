<script lang="ts">
  // Spaces: the list on the left (search, tags, sort, pinned first, linked spaces nested under the space
  // that links them, the trash) and the open space on the right (cover, icon, title, tags, its blocks).
  // Edits save themselves; /spaces?id=… opens a space.
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { onDestroy, untrack } from "svelte";
  import { list, versions } from "$lib/data/live.svelte";
  import {
    cleanTrash, createSpace, deleteForever, duplicateSpace, filterSpaces, linkedChildren, loadBlocks, loadSpaces, restoreSpace, saveBlocks,
    saveSpace, tagsOf, trashSpace, type Block, type Space,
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

  // ---- All spaces and their blocks (for search and the nesting of linked spaces)
  let spaces = $state<Space[]>([]);
  let blocksOf = $state(new Map<string, Block[]>());
  let tagRows = $state<NoteTag[]>([]);
  const tags = $derived(scoped(tagRows, "space"));
  let loaded = $state(false);
  $effect(() => {
    versions.of("notion_spaces");
    versions.of("space_blocks");
    untrack(async () => {
      const all = await loadSpaces();
      const map = new Map<string, Block[]>();
      await Promise.all(all.map(async (s) => map.set(s.id, s.id === openId && editor ? editor.blocks : await loadBlocks(s.id))));
      spaces = all;
      blocksOf = map;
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
  const filtering = $derived(!!query.trim() || !!tagFilter);
  const shown = $derived(filterSpaces(live, blocksOf, query, tagFilter, sort));
  const children = $derived(linkedChildren(spaces, blocksOf));
  // Hidden spaces (a laptop setting) leave the list but still show under spaces that link them, and in search
  const hiddenIds = $derived(new Set(laptop.json<string[]>("hidden_spaces", [])));
  const hidden = $derived(live.filter((s) => hiddenIds.has(s.id)));
  function setHidden(s: Space, hide: boolean) {
    const next = [...hiddenIds].filter((id) => id !== s.id && spaces.some((x) => x.id === id));
    laptop.setJson("hidden_spaces", hide ? [...next, s.id] : next);
    if (hide) snackbar.undo(`“${s.title || "Untitled"}” hidden from the list`, () => setHidden(s, false));
  }
  let showHidden = $state(false);
  // Every space is listed on its own; spaces linked from another one are also shown under it
  const roots = $derived(query.trim() ? shown : shown.filter((s) => !hiddenIds.has(s.id)));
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
  // ---- Editing and deleting tags (right-click or hold a tag)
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
  const space = $derived(spaces.find((s) => s.id === openId) ?? null);
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let pending: { id: string; blocks: Block[] } | null = null;
  async function flush() {
    clearTimeout(saveTimer);
    const p = pending;
    pending = null;
    if (!p) return;
    await saveBlocks(p.id, p.blocks);
    const s = spaces.find((x) => x.id === p.id);
    if (s) await saveSpace({ ...s, updatedAt: Date.now() });
  }
  /** Private spaces ask for the password first; false when that's cancelled */
  async function mayOpen(id: string): Promise<boolean> {
    const s = spaces.find((x) => x.id === id) ?? (await loadSpaces()).find((x) => x.id === id);
    if (!s?.isPrivate) return true;
    return lock.require(`“${s.title || "Untitled"}” is a private space.`, id);
  }
  /** Where to land when nothing is asked for: the first space that doesn't need the password */
  const firstOpen = () => roots.find((s) => !s.isPrivate || lock.isOpen(s.id))?.id ?? null;
  async function open(id: string | null) {
    await flush();
    if (id && !(await mayOpen(id))) {
      // Cancelled: back to the space that was open, or the first one that isn't locked
      const back = openId && openId !== id && spaces.some((s) => s.id === openId) ? openId : firstOpen();
      goto(back ? `/spaces?id=${back}` : "/spaces", { replaceState: true });
      return;
    }
    openId = id;
    if (!id) return void (editor = null);
    const blocks = await loadBlocks(id);
    if (openId !== id) return;
    const e = new EditorState(blocks, (b) => {
      pending = { id, blocks: $state.snapshot(b) as Block[] };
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
    (window as any).__loomEditor = e; // the tests drive time-based blocks through it
  }
  // Keep the editor's list of spaces current (for links)
  $effect(() => {
    if (editor) editor.spaces = spaces;
  });
  // /spaces?id=… opens that space; otherwise the newest one
  $effect(() => {
    if (!loaded) return;
    const want = page.url.searchParams.get("id");
    untrack(() => {
      // A space just made may not be in the list yet: it opens all the same and shows once the list catches up
      const target = want ?? (openId && spaces.some((s) => s.id === openId) ? openId : firstOpen());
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
      const next = firstOpen();
      goto(next ? `/spaces?id=${next}` : "/spaces", { replaceState: true });
    });
  });
  // A timeline event's canvas, shown in place of the space
  const canvasCard = $derived(editor?.canvas ? editor.get(editor.canvas) : null);
  const canvasParent = $derived(editor?.canvas && canvasCard ? editor.parentOf(editor.canvas) : null);
  onDestroy(() => {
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
      return saveSpace({ ...s, isPrivate: false });
    }
    if (!lock.hasPassword) return void (needPassword = true);
    lock.allow(s.id); // stays open for you until Loom closes
    await saveSpace({ ...s, isPrivate: true });
    snackbar.show("Private: it asks for your password next time Loom opens");
  }
  async function duplicate(s: Space) {
    await flush();
    const c = await duplicateSpace(s, s.id === openId && editor ? editor.blocks : (blocksOf.get(s.id) ?? (await loadBlocks(s.id))));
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

<div class="spaces">
  <section class="card listing" aria-label="Spaces list">
    <header class="row">
      <h1 class="spacer">Spaces</h1>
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
          <button class={["chip", "tag", { selected: tagFilter === t }]} style:--tag={tagColor(t)} aria-pressed={tagFilter === t} title="Right-click or hold to edit or delete"
            {@attach rightClick(() => tagItems(t), `Tag ${t}`)}
            onclick={() => (tagFilter = tagFilter === t ? null : t)}>{t}</button>
        {/each}
      </div>
      <button class={["icon-btn", "group-btn", { on: grouped }]} aria-label="Group by tag" aria-pressed={grouped} title={grouped ? "Stop grouping by tag" : "Group by tag"}
        onclick={() => laptop.set("spaces_group_by_tag", "bool", !grouped)}><Icon name="label" size={20} /></button>
      <select class="field sort" aria-label="Sort spaces" bind:value={sort}>
        <option value="LATEST">Latest</option>
        <option value="OLDEST">Oldest</option>
        <option value="TITLE">A–Z</option>
      </select>
    </div>

    <nav class="tree" aria-label="Spaces">
      {#if loaded && !live.length}
        <p class="muted empty">No spaces yet. Make one with “+ New”.</p>
      {:else if loaded && !shown.length}
        <p class="muted empty">No spaces match.</p>
      {/if}
      {#snippet item(s: Space, depth: number, seen: Set<string>)}
        {@const kids = filtering ? [] : (children.get(s.id) ?? []).filter((k) => !seen.has(k))}
        <div class="item-row" style:padding-left="{depth * 16}px">
          {#if kids.length}
            <button class={["fold", { open: expanded[s.id] }]} aria-label={expanded[s.id] ? "Hide linked spaces" : "Show linked spaces"} aria-expanded={!!expanded[s.id]} onclick={() => (expanded[s.id] = !expanded[s.id])}>▶</button>
          {:else}<span class="fold-gap"></span>{/if}
          <a href="/spaces?id={s.id}" class={["item", { sel: s.id === openId }]} aria-current={s.id === openId ? "page" : undefined}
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
        {#each roots as s (s.id)}
          {@render item(s, 0, new Set([s.id]))}
        {/each}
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
              <span class="name spacer" dir="auto">{s.title || "Untitled"}</span>
              <button class="btn text tiny" onclick={() => restoreSpace(s)}>Restore</button>
              <button class="btn text tiny danger" onclick={() => (forever = s)}>Delete</button>
            </div>
          {/each}
          <button class="btn text tiny danger" onclick={() => (emptyOpen = true)}>Empty trash</button>
        {/if}
      </div>
    {/if}
  </section>

  {#if space && editor}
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
              <button onclick={() => { close(); mdText = ""; mdOpen = true; }}>Import Markdown…</button>
              <button class="danger" onclick={() => { close(); toTrash(space); }}>Move to Trash</button>
            {/snippet}
          </Menu>
        </div>
      </div>
      <input id="space-title" class="title" placeholder="Untitled" aria-label="Title" value={space.title} oninput={(e) => setTitle(e.currentTarget.value)} dir="auto"
        onkeydown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const first = editor!.blocks[0];
            if (first) editor!.focus(first.id, 0);
          }
        }} />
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
  {:else if loaded}
    <section class="card page empty-page">
      <p class="muted">{live.length ? "Pick a space on the left." : "Your spaces will show here."}</p>
      <button class="btn" onclick={() => newSpace()}>+ New space</button>
    </section>
  {/if}
</div>

{#if space}
  <GlyphPicker bind:open={iconOpen} value={space.icon} onpick={(i) => patchPage({ icon: i })} title="Space Icon" />
  <Dialog bind:open={tagsOpen} title="Edit Space Tags" confirmText={null} dismissText="Done">
    <p class="small muted">Click a tag to add or remove it. Right-click or hold a tag to edit or delete it.</p>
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
  .tag-row > :global(*) {
    flex: none;
    height: 34px;
    box-sizing: border-box;
  }
  .sort {
    width: auto;
    flex: none;
    height: 34px;
    min-height: 34px;
    box-sizing: border-box;
    padding: 0 8px;
  }
  .tag.selected {
    color: var(--tag);
    border-color: var(--tag);
    background: color-mix(in srgb, var(--tag) 18%, transparent);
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
  .empty-page {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
</style>
