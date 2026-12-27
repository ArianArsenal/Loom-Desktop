<script lang="ts">
  // One journal entry (the phone's NoteEditor): its day, mood, feelings, the day's facts, tag, title and
  // text / checklist / photo blocks. Saves itself half a second after each change, and when it closes.
  import { lock } from "$lib/security/lock.svelte";
  import { autosize } from "$lib/ui/autosize";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { onDestroy, tick, untrack } from "svelte";
  import { backupApi } from "../api";
  import { clock } from "../dates.svelte";
  import { list, uuid, versions } from "../data/live.svelte";
  import {
    cleanText, daySummary, DEFAULT_TAG, entryDateLabel, entryOn, FACES, FEELINGS, hasContent, isSealed, LABELS, saveEntry,
    summaryParts, type DiaryNote, type NoteBlock,
  } from "../data/journal";
  import { getRecord, type DailyRecord } from "../data/records";
  import type { Habit, HabitCheck } from "../data/habits";
  import type { Exercise } from "../data/workouts";
  import type { NoteTag } from "../home/homeData.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { goto } from "$app/navigation";
  import { onFlush } from "../flush";
  import Icon from "../ui/Icon.svelte";
  import { sideScroll } from "../ui/sideScroll";
  import { snackbar } from "../ui/snackbar.svelte";
  import PhotoBlock from "./PhotoBlock.svelte";
  import VoiceNotes from "./VoiceNotes.svelte";
  import { laptop } from "../prefs.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  import TagDialogs from "./TagDialogs.svelte";

  let {
    entry,
    tags,
    onsaved,
    onopenday,
    ondelete,
  }: {
    entry: DiaryNote;
    tags: NoteTag[];
    onsaved: (n: DiaryNote) => void;
    /** Another day's entry should open instead */
    onopenday: (dateId: string) => void;
    ondelete: (n: DiaryNote) => void;
  } = $props();

  const sealed = untrack(() => isSealed(entry));
  // A private entry waits for the in-app password (Settings ▸ Privacy) before it shows
  const wasPrivate = untrack(() => entry.isPrivate && !!entry.id);
  const hidden = $derived(wasPrivate && !lock.isOpen(entry.id));
  // The draft being edited; text blocks always end with an empty one to type into
  const startBlocks = untrack(() => {
    let b: NoteBlock[] = [];
    try {
      b = JSON.parse(entry.blocksJson || "[]");
    } catch {
      b = [];
    }
    b = b.map((x) => (x.type === "text" || x.type === "check" ? { ...x, content: cleanText(x.content) } : x));
    if (!b.length && entry.content.trim()) b = [{ id: uuid(), type: "text", content: entry.content }];
    if (!b.length) b = [{ id: uuid(), type: "text", content: "" }];
    return b;
  });
  let note = $state<DiaryNote>(untrack(() => ({ ...entry })));
  let blocks = $state<NoteBlock[]>(startBlocks);
  let feelings = $state<string[]>(untrack(() => {
    try {
      return JSON.parse(entry.feelingsJson || "[]");
    } catch {
      return [];
    }
  }));

  const draft = (): DiaryNote => ({ ...note, blocksJson: JSON.stringify(blocks), feelingsJson: JSON.stringify(feelings) });
  let lastSaved = untrack(() => JSON.stringify(draft()));
  /** When it was last saved (shown as "Last edited"; follows the autosave) */
  let savedAt = $state(untrack(() => (entry.id ? entry.timestamp : 0)));
  let saving: Promise<void> = Promise.resolve();
  // Once deleted, nothing may save it back
  let deleted = false;
  /** Saves when something changed (a new entry only once it has content); one save at a time. */
  function saveNow() {
    if (sealed || deleted) return saving;
    saving = saving.then(async () => {
      const d = draft();
      const text = JSON.stringify(d);
      if (text === lastSaved || (d.id === 0 && !hasContent(d))) return;
      const row = await saveEntry(d);
      lastSaved = JSON.stringify({ ...d, id: row.id });
      savedAt = row.timestamp;
      if (note.id === 0) note.id = row.id;
      onsaved(row);
    });
    return saving;
  }
  // Autosave half a second after the last change
  $effect(() => {
    JSON.stringify(note);
    JSON.stringify(blocks);
    JSON.stringify(feelings);
    const t = setTimeout(saveNow, 500);
    return () => clearTimeout(t);
  });
  // Closing the window or installing an update saves what's waiting
  const unflush = onFlush(() => saveNow());
  onDestroy(() => {
    unflush();
    saveNow();
  });
  export const flush = () => saveNow();

  // ---- The day's facts
  let summary = $state<string[]>([]);
  $effect(() => {
    const id = note.dateId;
    versions.of("daily_records");
    versions.of("exercises");
    versions.of("habit_checks");
    Promise.all([
      getRecord(id),
      list<Exercise>("exercises", { eq: { dateId: id } }),
      list<Habit>("habits"),
      list<HabitCheck>("habit_checks", { eq: { dateId: id } }),
    ]).then(([r, ex, h, c]) => (summary = summaryParts(daySummary(id, r as DailyRecord, ex, h, c))));
  });

  // ---- Changing the day (one entry per day)
  let otherDay = $state<string | null>(null);
  let otherOpen = $state(false);
  async function changeDay(id: string) {
    if (!id || id === note.dateId || id > clock.today) return;
    const other = await entryOn(id);
    if (other && other.id !== note.id) {
      otherDay = id;
      otherOpen = true;
    } else note.dateId = id;
  }

  // ---- Blocks
  let focused = $state<string | null>(null);

  // ---- Laptop only: photos side by side
  const grid = $derived(laptop.bool("diary_photo_grid"));
  const els: Record<string, HTMLTextAreaElement | HTMLInputElement> = {};
  async function focusBlock(id: string, at: number | "end" = "end") {
    await tick();
    const el = els[id];
    if (!el) return;
    el.focus();
    const pos = at === "end" ? el.value.length : at;
    el.setSelectionRange(pos, pos);
  }
  const indexOf = (id: string) => blocks.findIndex((b) => b.id === id);
  function setBlock(id: string, patch: Partial<NoteBlock>) {
    const i = indexOf(id);
    if (i >= 0) blocks[i] = { ...blocks[i], ...patch };
  }
  function onKey(e: KeyboardEvent, b: NoteBlock) {
    const el = e.currentTarget as HTMLTextAreaElement | HTMLInputElement;
    const i = indexOf(b.id);
    // Enter starts the next line as its own block, like the phone (Shift+Enter: a line break in this one);
    // an empty checklist item turns back into text
    if (e.key === "Enter" && !e.shiftKey && (b.type === "check" || b.type === "text")) {
      e.preventDefault();
      if (b.type === "check" && !b.content.trim()) {
        setBlock(b.id, { type: "text" });
        return;
      }
      const at = el.selectionStart ?? b.content.length;
      const next: NoteBlock = { id: uuid(), type: b.type, content: b.content.slice(at), ...(b.type === "check" ? { isChecked: false } : {}) };
      blocks[i] = { ...b, content: b.content.slice(0, at) };
      blocks.splice(i + 1, 0, next);
      focusBlock(next.id, 0);
      return;
    }
    // Backspace at the very start joins this block onto the text or item above
    if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0) {
      const prev = blocks[i - 1];
      if (prev && (prev.type === "text" || prev.type === "check")) {
        e.preventDefault();
        const join = prev.content.length;
        blocks[i - 1] = { ...prev, content: prev.content + b.content };
        blocks.splice(i, 1);
        focusBlock(prev.id, join);
      } else if (b.type === "check") {
        e.preventDefault();
        setBlock(b.id, { type: "text" });
      }
    }
  }
  /** The checklist button: the current line becomes a checklist item (or back), or a new item is added. */
  function toggleChecklist() {
    const i = focused ? indexOf(focused) : -1;
    const b = blocks[i];
    if (b && (b.type === "text" || b.type === "check")) {
      setBlock(b.id, { type: b.type === "text" ? "check" : "text" });
      focusBlock(b.id);
      return;
    }
    const item: NoteBlock = { id: uuid(), type: "check", content: "", isChecked: false };
    blocks.splice(i >= 0 ? i + 1 : blocks.length, 0, item);
    focusBlock(item.id);
  }
  /** Clicking below the last block: type at the end. */
  function typeAtEnd() {
    const lastBlock = blocks.at(-1);
    if (lastBlock?.type === "text") focusBlock(lastBlock.id);
    else {
      const t: NoteBlock = { id: uuid(), type: "text", content: "" };
      blocks.push(t);
      focusBlock(t.id);
    }
  }

  // ---- Photos: picked from a file or pasted, copied into Loom's media folder
  function insertPhoto(url: string) {
    const i = focused ? indexOf(focused) : blocks.length - 1;
    const img: NoteBlock = { id: uuid(), type: "image", content: url, width: 250, height: 250, isCropped: true, alignment: "Center" };
    const after: NoteBlock = { id: uuid(), type: "text", content: "" };
    blocks.splice(i + 1, 0, img, after);
    focusBlock(after.id);
  }
  async function addPhoto() {
    const path = await pickFile({ multiple: false, filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "gif", "webp", "bmp"] }] });
    if (typeof path !== "string") return;
    try {
      insertPhoto(await backupApi.mediaAdd(path));
    } catch (err) {
      snackbar.show(String(err));
    }
  }
  async function onPaste(e: ClipboardEvent) {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
    if (!file) return;
    e.preventDefault();
    const ext = file.type.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg");
    try {
      insertPhoto(await backupApi.mediaAddBytes(await file.arrayBuffer(), ext));
    } catch (err) {
      snackbar.show(String(err));
    }
  }
  function removePhoto(b: NoteBlock) {
    const i = indexOf(b.id);
    blocks.splice(i, 1);
    focused = null;
    snackbar.undo("Photo removed", () => blocks.splice(Math.min(i, blocks.length), 0, b));
  }
  function movePhoto(b: NoteBlock, by: number) {
    const i = indexOf(b.id);
    const j = i + by;
    if (j < 0 || j >= blocks.length) return;
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  }

  const edited = $derived(
    savedAt ? new Date(savedAt).toLocaleString(undefined, { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "",
  );
  // Private needs the in-app password, or the lock would protect nothing
  let needPassword = $state(false);
  function togglePrivate() {
    if (!note.isPrivate && !lock.hasPassword) return void (needPassword = true);
    note.isPrivate = !note.isPrivate;
    if (note.isPrivate && note.id) lock.allow(note.id); // stays open for you until Loom closes
  }
  // An entry's tag that isn't in the tag list (e.g. "Personal" after importing a backup without it) still shows
  const missingTag = $derived(note.tag && !tags.some((t) => t.name === note.tag) ? note.tag : null);
  let tagDialogs: TagDialogs;
  const tagColor = (t: NoteTag) => (/^#[0-9a-f]{6}$/i.test(t.colorHex) ? t.colorHex : "var(--primary)");
</script>

<section class="card editor" aria-label="Entry" onpaste={onPaste}>
  {#if sealed}
    <header class="bar"><h2 class="spacer">{entryDateLabel(note.dateId)}</h2></header>
    <p class="muted locked">🔒 This private entry was locked on your phone with a key that never leaves it, so it can't be opened on this computer. Open it on your phone.</p>
  {:else if hidden}
    <header class="bar"><h2 class="spacer">{entryDateLabel(note.dateId)}</h2></header>
    <p class="muted locked">🔒 This entry is private.</p>
    <button class="btn" onclick={() => lock.require("This diary entry is private.", entry.id)}>Unlock</button>
  {:else}
    <header class="bar">
      <label class="day">
        <span class="sr">Day</span>
        <button type="button" class="dayname" onclick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).showPicker()} aria-label="Change day">{entryDateLabel(note.dateId)}</button>
        <input type="date" class="hidden-date" value={note.dateId} max={clock.today} aria-label="Entry day" onchange={(e) => changeDay(e.currentTarget.value)} />
      </label>
      <div class="spacer"></div>
      <button class="icon-btn" title="Add photo" aria-label="Add photo" onclick={addPhoto}><Icon name="image" size={20} /></button>
      <button class="icon-btn" title="Checklist item" aria-label="Checklist item" onmousedown={(e) => e.preventDefault()} onclick={toggleChecklist}><Icon name="checklist" size={20} /></button>
      <button class={["icon-btn", { on: note.isPinned }]} title={note.isPinned ? "Unpin" : "Pin"} aria-label={note.isPinned ? "Unpin" : "Pin"} aria-pressed={note.isPinned} onclick={() => (note.isPinned = !note.isPinned)}><Icon name="pin" size={20} /></button>
      <button class={["icon-btn", { on: note.isPrivate }]} title={note.isPrivate ? "Make not private" : "Make private"} aria-label={note.isPrivate ? "Make not private" : "Make private"} aria-pressed={note.isPrivate} onclick={togglePrivate}><Icon name="lock" size={20} /></button>
      <button class={["icon-btn", "fav", { on: note.isFavorite }]} title={note.isFavorite ? "Remove favourite" : "Favourite"} aria-label={note.isFavorite ? "Remove favourite" : "Favourite"} aria-pressed={note.isFavorite} onclick={() => (note.isFavorite = !note.isFavorite)}><Icon name={note.isFavorite ? "favorite" : "favoriteBorder"} size={20} /></button>
      {#if note.id}<button class="icon-btn" title="Delete entry" aria-label="Delete entry" onclick={async () => {
            deleted = true;
            await saving;
            ondelete(draft());
          }}><Icon name="delete" size={20} /></button>{/if}
    </header>

    <div class="moods" role="radiogroup" aria-label="Mood">
      {#each FACES as face, i}
        <button type="button" role="radio" aria-checked={note.mood === i + 1} aria-label="Mood {LABELS[i]}" title={LABELS[i]} class={{ on: note.mood === i + 1 }} onclick={() => (note.mood = note.mood === i + 1 ? 0 : i + 1)}>{face}</button>
      {/each}
    </div>
    <div class="chips">
      {#each FEELINGS as f}
        <button type="button" class={["chip", { selected: feelings.includes(f) }]} aria-pressed={feelings.includes(f)} onclick={() => (feelings = feelings.includes(f) ? feelings.filter((x) => x !== f) : [...feelings, f])}>{f}</button>
      {/each}
    </div>
    {#if summary.length}
      <div class="facts" aria-label="The day">{#each summary as part}<span>{part}</span>{/each}</div>
    {/if}
    <div class="chips tags" {@attach sideScroll}>
      <button type="button" class="chip" onclick={() => tagDialogs.openNew((name) => (note.tag = name))}>+ New Tag</button>
      {#if missingTag}<button type="button" class="chip tag selected" aria-pressed="true" title="This tag isn't in your tag list; pick another to change it">{missingTag}</button>{/if}
      {#each tags as t (t.name)}
        <button
          type="button"
          class={["chip", "tag", { selected: note.tag === t.name }]}
          style:--tag={tagColor(t)}
          aria-pressed={note.tag === t.name}
          title="Right-click or hold to edit or delete"
          onclick={() => (note.tag = t.name)}
          {@attach rightClick(() => [
            { label: "Edit", run: () => tagDialogs.openEdit(t, (to) => { if (note.tag === t.name) note.tag = to; }) },
            { label: "Delete", danger: true, run: () => {
              const had = note.tag === t.name;
              tagDialogs.confirmDelete(t, () => { if (had) note.tag = DEFAULT_TAG; }, () => { if (had) note.tag = t.name; });
            } },
          ], `Tag ${t.name}`)}>{t.name}</button>
      {/each}
    </div>
    <hr />
    <input class="title" placeholder="Title (optional)" aria-label="Title" bind:value={note.title} dir="auto" />
    {#if edited}<p class="small muted edited">Last edited: {edited}</p>{/if}

    <div class="row fmt">
      <span class="spacer"></span>
      <label class="small muted"><input type="checkbox" checked={grid} onchange={(e) => laptop.set("diary_photo_grid", "bool", e.currentTarget.checked)} /> Photos side by side</label>
    </div>
    <div class={["blocks", { grid }]}>
      {#each blocks as b, i (b.id)}
        {#if b.type === "check"}
          <div class="check">
            <button type="button" class="box" role="checkbox" aria-checked={!!b.isChecked} aria-label={b.isChecked ? "Done" : "Not done"} onclick={() => setBlock(b.id, { isChecked: !b.isChecked })}>
              <Icon name={b.isChecked ? "checkCircle" : "circle"} size={22} />
            </button>
            <input
              class={["line", { done: b.isChecked }]}
              aria-label="Checklist item"
              value={b.content}
              dir="auto"
              bind:this={els[b.id]}
              onfocus={() => (focused = b.id)}
              oninput={(e) => setBlock(b.id, { content: e.currentTarget.value })}
              onkeydown={(e) => onKey(e, b)} />
          </div>
        {:else if b.type === "image"}
          <PhotoBlock
            block={b}
            selected={focused === b.id}
            first={i === 0}
            last={i === blocks.length - 1}
            onselect={() => (focused = focused === b.id ? null : b.id)}
            onchange={(nb) => setBlock(b.id, nb)}
            onmove={(by) => movePhoto(b, by)}
            ondelete={() => removePhoto(b)} />
        {:else}
          <textarea
            class="text"
            rows="1"
            use:autosize={b.content}
            aria-label={i === 0 ? "Write about your day" : "Text"}
            placeholder={i === 0 && blocks.length === 1 ? "How was your day?" : ""}
            value={b.content}
            dir="auto"
            bind:this={els[b.id]}
            onfocus={() => (focused = b.id)}
            oninput={(e) => setBlock(b.id, { content: e.currentTarget.value })}
            onkeydown={(e) => onKey(e, b)}></textarea>
        {/if}
      {/each}
      <button type="button" class="below" aria-label="Write at the end" tabindex="-1" onclick={typeAtEnd}></button>
    </div>
    {#if note.id && !note.isPrivate}<VoiceNotes dateId={note.dateId} />{/if}
  {/if}
</section>

<TagDialogs scope="diary" bind:this={tagDialogs} />
<Dialog bind:open={needPassword} title="Set a password first" confirmText="Open Settings" onconfirm={() => { needPassword = false; goto("/settings#privacy"); }}>
  <p>Private entries ask for a password before they open. Set one in Settings ▸ Privacy, then lock this entry.</p>
</Dialog>

<Dialog
  bind:open={otherOpen}
  title="That day has an entry"
  confirmText="Open it"
  onconfirm={async () => {
    otherOpen = false;
    await saveNow();
    if (otherDay) onopenday(otherDay);
  }}>
  <p>{otherDay ? entryDateLabel(otherDay) : ""} already has a journal entry. Open it instead?</p>
</Dialog>

<style>
  .fmt {
    gap: 2px;
    align-items: center;
    margin: 4px 0;
  }
  .blocks.grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
  }
  .blocks.grid > :global(:not(.photo)) {
    flex-basis: 100%;
  }
  .blocks.grid > :global(.photo) {
    flex: 0 1 calc(33.3% - 10px);
    min-width: 160px;
  }
  .blocks.grid > :global(.photo .frame) {
    width: 100% !important;
    height: 200px !important;
  }
  .editor {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    background: var(--surface-container);
    border-radius: 24px;
    padding: 12px 24px 24px;
  }
  /* Rows keep their height in a short window (the editor scrolls instead of squashing them) */
  .editor > :global(*:not(.blocks)) {
    flex-shrink: 0;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    position: sticky;
    top: -12px;
    z-index: 1;
    margin: -12px -8px 0;
    padding: 12px 8px 4px;
    background: var(--surface-container);
  }
  .bar h2 {
    font-size: 1.05rem;
    color: var(--primary);
  }
  .bar .icon-btn {
    color: var(--on-surface-variant);
  }
  .bar .icon-btn.on {
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
  .bar .icon-btn.fav.on {
    color: var(--error);
    background: color-mix(in srgb, var(--error) 14%, transparent);
  }
  .day {
    position: relative;
  }
  .dayname {
    border: none;
    background: transparent;
    padding: 6px 4px;
    border-radius: 8px;
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--primary);
    white-space: nowrap;
  }
  .dayname:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .hidden-date {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .moods {
    display: flex;
    justify-content: space-between;
    max-width: 420px;
    margin: 8px 0;
  }
  .moods button {
    width: 52px;
    height: 52px;
    border: none;
    border-radius: 50%;
    background: transparent;
    font-size: 1.6rem;
    opacity: 0.6;
    transition: transform 100ms;
  }
  .moods button.on {
    opacity: 1;
    background: var(--primary-container, color-mix(in srgb, var(--primary) 25%, transparent));
    transform: scale(1.15);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 4px 0;
  }
  .tags {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
    padding-bottom: 2px;
  }
  .tags > :global(*) {
    flex: none;
  }
  /* The tag's colour tints the chip; the text stays readable in both themes */
  .tag.selected {
    color: var(--on-surface);
    border-color: var(--tag);
    background: color-mix(in srgb, var(--tag) 22%, transparent);
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin: 8px 0;
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
    font-size: 0.8rem;
    color: var(--on-surface-variant);
  }
  hr {
    border: none;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    margin: 12px 0;
    width: 100%;
  }
  .title {
    border: none;
    background: transparent;
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--on-surface);
    outline: none;
    padding: 4px 0;
  }
  .edited {
    margin: 0 0 12px;
  }
  .blocks {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 200px;
  }
  .text,
  .line {
    border: none;
    background: transparent;
    color: var(--on-surface);
    font: inherit;
    font-size: 1rem;
    line-height: 1.55;
    outline: none;
    padding: 2px 0;
  }
  .text {
    resize: none;
    /* Grows with its text: never a scrollbar of its own */
    overflow: hidden;
    field-sizing: content;
    min-height: 1.6em;
    width: 100%;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .box {
    border: none;
    background: transparent;
    padding: 0;
    display: flex;
    color: var(--on-surface-variant);
  }
  .box[aria-checked="true"] {
    color: var(--primary);
  }
  .line {
    flex: 1;
  }
  .line.done {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .below {
    flex: 1;
    min-height: 120px;
    border: none;
    background: transparent;
    cursor: text;
  }
  .locked {
    margin: 24px 0;
  }
</style>
