<script lang="ts">
  // Diary: the entries on the left (search, tags, pinned first) and the open entry on the right.
  // One entry per day; today's is ready to write in when nothing else is open.
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import Dialog from "$lib/ui/Dialog.svelte";
  import { untrack } from "svelte";
  import EntryEditor from "$lib/diary/EntryEditor.svelte";
  import TagDialogs from "$lib/diary/TagDialogs.svelte";
  import { placeTags, scoped } from "$lib/data/tags";
  import { list, versions } from "$lib/data/live.svelte";
  import {
    deleteEntry, entryDateLabel, entryPreview, filterEntries, isSealed, moodFace, moodLabel, newEntry, restoreEntry, sortEntries,
    type DiaryNote,
  } from "$lib/data/journal";
  import { clock, isJalali } from "$lib/dates.svelte";
  import type { NoteTag } from "$lib/home/homeData.svelte";
  import Icon from "$lib/ui/Icon.svelte";
  import Menu from "$lib/ui/Menu.svelte";
  import { sideScroll } from "$lib/ui/sideScroll";
  import { snackbar } from "$lib/ui/snackbar.svelte";
  import { lock } from "$lib/security/lock.svelte";
  import { rightClick } from "$lib/ui/rightClick.svelte";

  let notes = $state.raw<DiaryNote[]>([]);
  let tagRows = $state<NoteTag[]>([]);
  const tags = $derived(scoped(tagRows, "diary"));
  let loaded = $state(false);
  $effect(() => {
    versions.of("diary_notes");
    list<DiaryNote>("diary_notes").then((n) => {
      notes = sortEntries(n);
      loaded = true;
    });
  });
  $effect(() => {
    versions.of("note_tags");
    list<NoteTag>("note_tags").then((t) => {
      tagRows = t;
      placeTags(t);
    });
  });

  let needPassword = $state(false);
  let query = $state("");
  let tagFilter = $state<string | null>(null);
  const shown = $derived(filterEntries(notes, query, tagFilter));
  const pinned = $derived(shown.filter((n) => n.isPinned));
  const rest = $derived(shown.filter((n) => !n.isPinned));
  // Years of entries: the newest are drawn, older ones a page at a time
  const PAGE = 60;
  let limit = $state(PAGE);
  const restShown = $derived(rest.slice(0, limit));
  const tagColor = (name: string) => tags.find((t) => t.name === name && /^#[0-9a-f]{6}$/i.test(t.colorHex))?.colorHex ?? "var(--primary)";

  // ---- The open entry (re-created when another entry opens, so each has its own draft)
  let open = $state<DiaryNote | null>(null);
  let openKey = $state(0);
  function show(n: DiaryNote, ask = false) {
    open = n;
    openKey++;
    // A private entry clicked in the list asks for the password right away
    if (ask && n.isPrivate && n.id) lock.require("This diary entry is private.", n.id);
  }

  // Ctrl+N on this page
  $effect(() => {
    const onNew = () => { openDay(clock.today); requestAnimationFrame(() => document.querySelector<HTMLElement>('section[aria-label="Entry"] textarea')?.focus()); };
    window.addEventListener("loom:new", onNew);
    return () => window.removeEventListener("loom:new", onNew);
  });
  /** A new entry: tagged "Personal" when that tag exists, else with the first diary tag */
  const fresh = (dateId: string) => {
    const e = newEntry(dateId);
    return tags.length && !tags.some((t) => t.name === e.tag) ? { ...e, tag: tags[0].name } : e;
  };
  /** A day's entry, or a new one for that day. */
  function openDay(dateId: string) {
    show(notes.find((n) => n.dateId === dateId) ?? fresh(dateId));
  }
  // Today by default; /diary?date=… (from Calendar) opens that day once the list is in
  // (only when the address changes, not each time the list reloads after a save)
  $effect(() => {
    if (!loaded) return;
    const d = page.url.searchParams.get("date");
    untrack(() => openDay(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= clock.today ? d : clock.today));
  });
  // An entry that was still encrypted when it opened shows again once the password opened it
  $effect(() => {
    const o = open;
    if (!o?.id || !o.content?.startsWith("LOOMENC1:")) return;
    const fresh = notes.find((n) => n.id === o.id);
    if (fresh && !fresh.content.startsWith("LOOMENC1:")) untrack(() => show(fresh));
  });
  const isOpen = (n: DiaryNote) => !!open && (open.id ? open.id === n.id : open.dateId === n.dateId);

  async function remove(n: DiaryNote) {
    await deleteEntry(n);
    snackbar.undo("Entry deleted", () => restoreEntry(n));
    // Back to today (a fresh page if today's was the one deleted)
    show(notes.find((x) => x.dateId === clock.today && x.id !== n.id) ?? fresh(clock.today));
  }
  let tagDialogs: TagDialogs;
  const jalali = $derived(isJalali());

  // ---- Right-click (or hold) an entry or a tag
  async function patchEntry(n: DiaryNote, p: Partial<DiaryNote>) {
    const next = { ...n, ...p };
    await restoreEntry(next);
    if (isOpen(n)) show(next);
  }
  const entryItems = (n: DiaryNote) => [
    { label: "Open", run: () => show(n, true) },
    { label: n.isPinned ? "Unpin" : "Pin", run: () => patchEntry(n, { isPinned: !n.isPinned }) },
    { label: n.isFavorite ? "Remove favourite" : "Favourite", run: () => patchEntry(n, { isFavorite: !n.isFavorite }) },
    !n.isPrivate && { label: "Make private", run: () => {
      if (!lock.hasPassword) return void (needPassword = true);
      lock.allow(n.id);
      patchEntry(n, { isPrivate: true });
    } },
    { label: "Delete", danger: true, run: () => remove(n) },
  ];
  const tagItems = (t: NoteTag) => [
    { label: "Edit", run: () => tagDialogs.openEdit(t, (to) => { if (tagFilter === t.name) tagFilter = to; }) },
    { label: "Delete", danger: true, run: () => tagDialogs.confirmDelete(t, () => { if (tagFilter === t.name) tagFilter = null; }) },
  ];
</script>

<div class="diary">
  <section class="card listing" aria-label="Entries">
    <header class="row">
      <h1 class="spacer">Diary</h1>
      <button class="btn" onclick={() => openDay(clock.today)}><Icon name="add" size={20} />Today</button>
    </header>
    <input class="field search" type="search" placeholder="Search entries..." aria-label="Search entries" bind:value={query} dir="auto" />
    <div class="tags">
      <div class="tag-row" {@attach sideScroll}>
      {#each tags as t (t.name)}
        <button
          class={["chip", "tag", { selected: tagFilter === t.name }]}
          style:--tag={tagColor(t.name)}
          aria-pressed={tagFilter === t.name}
          title="Right-click or hold to edit or delete"
          {@attach rightClick(() => tagItems(t), `Tag ${t.name}`)}
          onclick={() => (tagFilter = tagFilter === t.name ? null : t.name)}>{t.name}</button>
      {/each}
      </div>
      {#if tags.length}
        <Menu label="Tag options">
          {#snippet items(close)}
            <button onclick={() => { close(); tagDialogs.openNew(); }}>New tag…</button>
            {#each tags as t (t.name)}
              <button class="danger" onclick={() => { close(); tagDialogs.confirmDelete(t, () => { if (tagFilter === t.name) tagFilter = null; }); }}>Delete “{t.name}”</button>
            {/each}
          {/snippet}
        </Menu>
      {/if}
    </div>

    <div class="entries">
      {#if loaded && !notes.length}
        <p class="muted empty">No entries yet. Write about today to start.</p>
      {:else if loaded && !shown.length}
        <p class="muted empty">No entries match.</p>
      {/if}
      {#each [["Pinned", pinned], ["Entries", restShown]] as [label, group]}
        {#if (group as DiaryNote[]).length}
          <p class="group">{label}</p>
          {#each group as DiaryNote[] as n (n.id)}
            {@const preview = n.isPrivate || isSealed(n) ? "" : entryPreview(n)}
            <button
              class={["entry", { sel: isOpen(n) }]}
              style:--tag={tagColor(n.tag)}
              aria-current={isOpen(n)}
              aria-label="{entryDateLabel(n.dateId, jalali)}{moodLabel(n.mood) && !(n.isPrivate || isSealed(n)) ? `, mood ${moodLabel(n.mood)}` : ''}{n.isPrivate ? ', private' : ''}"
              {@attach rightClick(() => entryItems(n), "Entry options")}
              onclick={() => show(n, true)}>
              <span class="top">
                {#if n.isPinned}<Icon name="pin" size={14} />{/if}
                {#if n.isFavorite && !(n.isPrivate || isSealed(n))}<span class="heart"><Icon name="favorite" size={14} /></span>{/if}
                <b class="spacer date" dir={jalali ? "rtl" : "auto"}>{entryDateLabel(n.dateId, jalali)}</b>
                <!-- A private entry shows nothing about itself (no mood, favourite or tag) -->
                {#if moodFace(n.mood) && !(n.isPrivate || isSealed(n))}<span aria-hidden="true">{moodFace(n.mood)}</span>{/if}
              </span>
              {#if n.isPrivate || isSealed(n)}
                <span class="small muted locked"><Icon name="lock" size={13} /> Private entry</span>
              {:else}
                {#if n.title.trim()}<span class="title" dir="auto">{n.title}</span>{/if}
                {#if preview.trim()}<span class="small muted preview" dir="auto">{preview}</span>{/if}
              {/if}
              {#if !(n.isPrivate || isSealed(n))}<span class="chip-tag">{n.tag}</span>{/if}
            </button>
          {/each}
        {/if}
      {/each}
      {#if rest.length > limit}
        <button class="btn text older" onclick={() => (limit += PAGE)}>Show older entries ({rest.length - limit})</button>
      {/if}
    </div>
  </section>

  {#if open}
    {#key openKey}
      <EntryEditor
        entry={open}
        {tags}
        onsaved={(row) => {
          if (open && !open.id) open = { ...open, id: row.id };
        }}
        onopenday={openDay}
        ondelete={remove} />
    {/key}
  {/if}
</div>

<TagDialogs scope="diary" bind:this={tagDialogs} />

<Dialog bind:open={needPassword} title="Set a password first" confirmText="Open Settings" onconfirm={() => { needPassword = false; goto("/settings#privacy"); }}>
  <p>Private entries ask for a password before they open. Set one in Settings ▸ Privacy, then lock this entry.</p>
</Dialog>

<style>
  .diary {
    box-sizing: border-box;
    height: 100%;
    min-height: 600px;
    padding: 24px 32px;
    display: grid;
    grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
    gap: 16px;
  }
  .diary > :global(section) {
    min-height: 0;
  }
  @media (max-width: 900px) {
    .diary {
      height: auto;
      grid-template-columns: minmax(0, 1fr);
    }
    .listing {
      max-height: 60vh;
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
  /* One line of tags that scrolls sideways; the ⋮ stays at the end */
  .tags {
    display: flex;
    gap: 4px;
    align-items: center;
    min-width: 0;
  }
  .tag-row {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: thin;
    padding-bottom: 2px;
  }
  .tag-row > :global(*) {
    flex: none;
  }
  /* The tag's colour tints the chip; the text stays readable in both themes */
  .tag.selected {
    color: var(--on-surface);
    border-color: var(--tag);
    background: color-mix(in srgb, var(--tag) 22%, transparent);
  }
  .entries {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0 -4px;
    padding: 0 4px 8px;
  }
  .group {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--primary);
    margin: 8px 0 0;
  }
  .older {
    margin: 8px auto;
    display: block;
  }
  .empty {
    text-align: center;
    margin-top: 32px;
  }
  .entry {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
    padding: 10px 12px;
    border: 2px solid transparent;
    border-radius: 16px;
    background: color-mix(in srgb, var(--tag) 14%, transparent);
    text-align: start;
    color: var(--on-surface);
  }
  .entry:hover {
    background: color-mix(in srgb, var(--tag) 22%, transparent);
  }
  .entry.sel {
    border-color: var(--primary);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--primary);
  }
  .heart {
    display: flex;
    color: var(--error);
  }
  .date {
    color: var(--on-surface);
  }
  .title {
    font-weight: 600;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .preview {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: pre-line;
  }
  .locked {
    display: flex;
    align-items: center;
    gap: 4px;
    font-style: italic;
  }
  .chip-tag {
    align-self: flex-start;
    margin-top: 2px;
    padding: 1px 8px;
    border-radius: 6px;
    font-size: 0.72rem;
    color: var(--on-surface);
    border-left: 3px solid var(--tag);
    background: color-mix(in srgb, var(--tag) 18%, transparent);
  }
</style>
