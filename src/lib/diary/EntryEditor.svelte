<script lang="ts">
  // One journal entry (the phone's NoteEditor): its day, then one compact row of mood, feelings and tag, the
  // day's facts, title, voice notes and text / checklist / photo blocks. Saves itself half a second after
  // each change, and when it closes.
  import UiIcon from "../ui/UiIcon.svelte";
  import { MOOD_ICONS } from "../ui/emojiIcons";
  import { lock } from "$lib/security/lock.svelte";
  import { autosize } from "$lib/ui/autosize";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { onDestroy, tick, untrack } from "svelte";
  import { backupApi } from "../api";
  import { clock } from "../dates.svelte";
  import { list, uuid, versions } from "../data/live.svelte";
  import {
    cleanText, daySummary, DEFAULT_TAG, entryDateLabel, entryOn, FEELINGS, hasContent, isSealed, LABELS, saveEntry,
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
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import PhotoBlock from "./PhotoBlock.svelte";
  import VoiceNotes from "./VoiceNotes.svelte";
  import { moveVoice } from "./voice";
  import { rightClick } from "../ui/rightClick.svelte";
  import TagDialogs from "./TagDialogs.svelte";
  import { hasPrivateTag, isPrivateTag, setExtraTags, tagsOfEntry } from "../data/journalTags";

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

  // The entry's other tags (the first one, note.tag, gives the colour and is what the phone sees)
  let extra = $state<string[]>(untrack(() => tagsOfEntry(entry).slice(1)));
  let savedExtra = untrack(() => JSON.stringify(extra));
  const allTags = $derived([note.tag, ...extra.filter((t) => t !== note.tag)]);

  const draft = (): DiaryNote => ({ ...note, blocksJson: JSON.stringify(blocks), feelingsJson: JSON.stringify(feelings) });
  let lastSaved = untrack(() => JSON.stringify(draft()));
  /** When it was last saved (shown as "Last edited"; follows the autosave) */
  let savedAt = $state(untrack(() => (entry.id ? entry.timestamp : 0)));
  let saving: Promise<void> = Promise.resolve();
  // Once deleted, nothing may save it back
  let deleted = false;
  /** Saves when something changed (a new entry only once it has content, or when `force`d: a voice note
   * was recorded on it); one save at a time. */
  function saveNow(force = false) {
    if (sealed || deleted) return saving;
    saving = saving.then(async () => {
      if (deleted) return;
      const d = draft();
      const text = JSON.stringify(d);
      const tagsText = JSON.stringify(extra);
      if (d.id !== 0 && text === lastSaved && tagsText === savedExtra) return;
      if (d.id === 0 && !hasContent(d) && !force) return;
      const row = await saveEntry(d);
      if (tagsText !== savedExtra || d.id === 0) {
        await setExtraTags(row.id, [...extra]);
        savedExtra = tagsText;
      }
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
    JSON.stringify(extra);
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
  /** The entry is being deleted: nothing saves it again (a recording under way is dropped); its last draft. */
  export async function retire(): Promise<DiaryNote> {
    deleted = true;
    voice?.discard();
    await saving;
    return draft();
  }
  /** A change made from outside (the list's right-click: pin, favourite, private), kept with the draft */
  export function patch(p: Partial<DiaryNote>) {
    Object.assign(note, p);
  }
  /** A tag was renamed or deleted elsewhere: this entry follows (or the next save would bring it back) */
  export function retag(from: string, to: string | null) {
    const next = [...new Set(allTags.flatMap((t) => (t === from ? (to ? [to] : []) : [t])))];
    note.tag = next[0] ?? DEFAULT_TAG;
    extra = next.slice(1);
  }
  /** After a tag was edited or deleted (which may change this entry's tags and privacy): take them from what's saved */
  export async function follow(from?: string, to: string | null = null) {
    if (!note.id) return void (from && retag(from, to));
    await saving;
    const row = (await list<DiaryNote>("diary_notes", { eq: { id: note.id } }))[0];
    if (!row) return;
    note.tag = row.tag;
    note.isPrivate = row.isPrivate;
    extra = tagsOfEntry(row).slice(1);
    savedExtra = JSON.stringify(extra);
    lastSaved = JSON.stringify(draft());
  }

  // ---- The day's facts
  let summary = $state<{ icon: string; text: string }[]>([]);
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
    } else {
      // Its voice notes go with it
      moveVoice(note.dateId, id);
      note.dateId = id;
    }
  }

  // ---- Blocks
  let focused = $state<string | null>(null);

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
  const emptyText = (b: NoteBlock | undefined) => !!b && b.type === "text" && !cleanText(b.content).trim();
  /** Two empty lines in a row (left where a photo was) become one */
  function tidy() {
    for (let k = blocks.length - 1; k > 0; k--) if (emptyText(blocks[k]) && emptyText(blocks[k - 1]) && blocks[k].id !== focused) blocks.splice(k, 1);
  }
  /** Puts the photo before the block now at `index` (blocks.length: at the end). */
  function movePhotoTo(b: NoteBlock, index: number) {
    const i = indexOf(b.id);
    if (i < 0 || index === i || index === i + 1) return;
    const [x] = blocks.splice(i, 1);
    blocks.splice(index > i ? index - 1 : index, 0, x);
    tidy();
  }
  /** Move up / down (right-click): past the next line with something on it */
  function movePhoto(b: NoteBlock, by: number) {
    const i = indexOf(b.id);
    let j = i + by;
    while (j > 0 && j < blocks.length - 1 && emptyText(blocks[j])) j += by;
    if (j < 0 || j >= blocks.length) return;
    movePhotoTo(b, by > 0 ? j + 1 : j);
  }

  // ---- Dragging a photo: a line shows where it lands
  let editorEl: HTMLElement | undefined = $state();
  let blocksEl: HTMLDivElement | undefined = $state();
  let drop = $state<{ index: number; top: number; left: number; width: number } | null>(null);
  function dropSpot(id: string, y: number) {
    if (!blocksEl) return null;
    const host = blocksEl.getBoundingClientRect();
    const els = [...blocksEl.querySelectorAll<HTMLElement>(":scope > [data-bid]")].filter((el) => el.dataset.bid !== id);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) return { index: indexOf(el.dataset.bid!), top: r.top - host.top - 2, left: r.left - host.left, width: r.width };
    }
    const r = els.at(-1)?.getBoundingClientRect();
    return { index: blocks.length, top: (r ? r.bottom : host.top) - host.top + 1, left: r ? r.left - host.left : 0, width: r ? r.width : host.width };
  }
  function dragPhoto(b: NoteBlock, phase: "move" | "end" | "cancel", y: number) {
    if (phase === "cancel") return void (drop = null);
    if (phase === "move") {
      drop = dropSpot(b.id, y);
      // Near the top or bottom edge the entry scrolls
      const r = editorEl?.getBoundingClientRect();
      if (r && editorEl) editorEl.scrollTop += y < r.top + 40 ? -14 : y > r.bottom - 40 ? 14 : 0;
      return;
    }
    const at = drop ?? dropSpot(b.id, y);
    drop = null;
    if (at) movePhotoTo(b, at.index);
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
  /** Picks or unpicks a tag. The first picked gives the colour. A private tag makes the entry private; taking the
   * last private tag off makes it not private (after the password). */
  async function toggleTag(name: string) {
    const had = allTags.includes(name);
    let next = had ? allTags.filter((t) => t !== name) : [...allTags, name];
    if (!next.length) next = [DEFAULT_TAG];
    const wasPriv = hasPrivateTag(allTags), nowPriv = hasPrivateTag(next);
    if (nowPriv && !wasPriv && !lock.hasPassword) return void (needPassword = true);
    if (wasPriv && !nowPriv && note.isPrivate && !(await lock.confirm("Taking this tag off makes the entry not private. Enter your password."))) return;
    note.tag = next[0];
    extra = next.slice(1);
    if (nowPriv !== wasPriv) {
      note.isPrivate = nowPriv;
      if (nowPriv && note.id) lock.allow(note.id);
    }
  }
  // An entry's tag that isn't in the tag list (e.g. "Personal" after importing a backup without it) still shows
  const missingTag = $derived(note.tag && !tags.some((t) => t.name === note.tag) ? note.tag : null);
  let tagDialogs: TagDialogs;
  const tagColor = (t: NoteTag) => (/^#[0-9a-f]{6}$/i.test(t.colorHex) ? t.colorHex : "var(--primary)");
  const currentColor = $derived(tags.find((t) => t.name === note.tag) ? tagColor(tags.find((t) => t.name === note.tag)!) : "var(--primary)");
  const toggleFeeling = (f: string) => (feelings = feelings.includes(f) ? feelings.filter((x) => x !== f) : [...feelings, f]);

  // ---- Voice notes: the mic in the bar records, the notes show under the title
  let voice: VoiceNotes | undefined = $state();
  let recording = $state(false);
  let seconds = $state(0);
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
</script>

<section class="card editor" aria-label="Entry" onpaste={onPaste} bind:this={editorEl}>
  {#if sealed}
    <header class="bar"><h2 class="spacer">{entryDateLabel(note.dateId)}</h2></header>
    <p class="muted locked"><UiIcon name="lock-outline" /> This private entry was locked on your phone with a key that never leaves it, so it can't be opened on this computer. Open it on your phone.</p>
  {:else if hidden}
    <header class="bar"><h2 class="spacer">{entryDateLabel(note.dateId)}</h2></header>
    <p class="muted locked"><UiIcon name="lock-outline" /> This entry is private.</p>
    <button class="btn" onclick={() => lock.require("This journal entry is private.", entry.id)}>Unlock</button>
  {:else}
    <header class="bar">
      <label class="day">
        <span class="sr">Day</span>
        <button type="button" class="dayname" onclick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).showPicker()} aria-label="Change day">{entryDateLabel(note.dateId)}</button>
        <input type="date" class="hidden-date" value={note.dateId} max={clock.today} aria-label="Entry day" onchange={(e) => changeDay(e.currentTarget.value)} />
      </label>
      <div class="spacer"></div>
      {#if !note.isPrivate}
        {#if recording}
          <button class="btn rec" aria-label="Stop recording" onclick={() => voice?.toggle()}><Icon name="stop" size={18} />{mmss(seconds)}</button>
        {:else}
          <button class="icon-btn" title="Record a voice note" aria-label="Record a voice note" onclick={() => voice?.toggle()}><Icon name="mic" size={20} /></button>
        {/if}
      {/if}
      <button class="icon-btn" title="Add photo" aria-label="Add photo" onclick={addPhoto}><Icon name="image" size={20} /></button>
      <button class={["icon-btn", { on: note.isPinned }]} title={note.isPinned ? "Unpin" : "Pin"} aria-label={note.isPinned ? "Unpin" : "Pin"} aria-pressed={note.isPinned} onclick={() => (note.isPinned = !note.isPinned)}><Icon name="pin" size={20} /></button>
      <button class={["icon-btn", { on: note.isPrivate }]} title={note.isPrivate ? "Make not private" : "Make private"} aria-label={note.isPrivate ? "Make not private" : "Make private"} aria-pressed={note.isPrivate} onclick={togglePrivate}><Icon name="lock" size={20} /></button>
      <button class={["icon-btn", "fav", { on: note.isFavorite }]} title={note.isFavorite ? "Remove favourite" : "Favourite"} aria-label={note.isFavorite ? "Remove favourite" : "Favourite"} aria-pressed={note.isFavorite} onclick={() => (note.isFavorite = !note.isFavorite)}><Icon name={note.isFavorite ? "favorite" : "favoriteBorder"} size={20} /></button>
      {#if note.id}<button class="icon-btn" title="Delete entry" aria-label="Delete entry" onclick={async () => ondelete(await retire())}><Icon name="delete" size={20} /></button>{/if}
    </header>

    <div class="top-row">
      <div class="moods" role="radiogroup" aria-label="Mood">
        {#each MOOD_ICONS as _, i}
          <button type="button" role="radio" aria-checked={note.mood === i + 1} aria-label="Mood {LABELS[i]}" title={LABELS[i]} class={{ on: note.mood === i + 1 }} onclick={() => (note.mood = note.mood === i + 1 ? 0 : i + 1)}><UiIcon name={MOOD_ICONS[i]} size={24} /></button>
        {/each}
      </div>
      <span class="vsep"></span>
      <Menu label="Feelings" btnClass={`chip pick ${feelings.length ? "selected" : ""}`}>
        {#snippet face()}<span class="pick-text">{feelings.length ? feelings.join(", ") : "Feelings"}</span><Icon name="expand" size={18} />{/snippet}
        {#snippet items()}
          {#each FEELINGS as f}
            <button type="button" role="menuitemcheckbox" aria-checked={feelings.includes(f)} onclick={() => toggleFeeling(f)}>
              <span class="tick">{#if feelings.includes(f)}<Icon name="check" size={18} />{/if}</span>{f}
            </button>
          {/each}
        {/snippet}
      </Menu>
      <Menu label="Tags: {allTags.join(', ')}" btnClass="chip pick tag-pick">
        {#snippet face()}<span class="dot" style:background={currentColor}></span><span class="pick-text">{note.tag}</span>{#if allTags.length > 1}<span class="more-tags">+{allTags.length - 1}</span>{/if}<Icon name="expand" size={18} />{/snippet}
        {#snippet items(close)}
          {#if missingTag}
            <button type="button" role="menuitemradio" aria-checked="true" title="This tag isn't in your tag list; pick another to change it"><span class="tick"><Icon name="check" size={18} /></span>{missingTag}</button>
          {/if}
          {#each tags as t (t.name)}
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={allTags.includes(t.name)}
              title="Pick several; the first gives the colour. Right-click or hold to edit or delete"
              onclick={() => toggleTag(t.name)}
              {@attach rightClick(() => [
                { label: "Edit", run: () => tagDialogs.openEdit(t, (to) => follow(t.name, to), (to) => follow(to, t.name)) },
                { label: "Delete", danger: true, run: () => tagDialogs.confirmDelete(t, () => follow(t.name, null), () => follow()) },
              ], `Tag ${t.name}`)}>
              <span class="tick">{#if allTags.includes(t.name)}<Icon name="check" size={18} />{/if}</span><span class="dot" style:background={tagColor(t)}></span>{t.name}{#if isPrivateTag(t.name)}<span class="tag-lock" title="Private tag"><Icon name="lock" size={14} /></span>{/if}
            </button>
          {/each}
          <button type="button" onclick={() => { close(); tagDialogs.openNew((name) => toggleTag(name)); }}><span class="tick"><Icon name="add" size={18} /></span>New tag…</button>
        {/snippet}
      </Menu>
    </div>
    {#if summary.length}
      <div class="facts" aria-label="The day">{#each summary as part}<span><UiIcon name={part.icon} size={15} /> {part.text}</span>{/each}</div>
    {/if}
    <hr />
    <input class="title" placeholder="Title (optional)" aria-label="Title" bind:value={note.title} dir="auto" />
    {#if edited}<p class="small muted edited">Last edited: {edited}</p>{/if}
    {#if !note.isPrivate}
      <VoiceNotes bind:this={voice} dateId={note.dateId} bind:recording bind:seconds onadded={() => saveNow(true)} />
    {/if}

    <div class="blocks" bind:this={blocksEl}>
      {#each blocks as b, i (b.id)}
        {#if b.type === "check"}
          <div class="check" data-bid={b.id}>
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
            ondrag={(phase, _x, y) => dragPhoto(b, phase, y)}
            ondelete={() => removePhoto(b)} />
        {:else}
          <!-- Its own box, so it narrows beside a photo on the left or right -->
          <div class="tw" data-bid={b.id}><textarea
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
            onkeydown={(e) => onKey(e, b)}></textarea></div>
        {/if}
      {/each}
      <button type="button" class="below" aria-label="Write at the end" tabindex="-1" onclick={typeAtEnd}></button>
      {#if drop}<span class="drop" aria-hidden="true" style:top="{drop.top}px" style:left="{drop.left}px" style:width="{drop.width}px"></span>{/if}
    </div>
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
  .more-tags {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--on-surface-variant);
  }
  .tag-lock {
    margin-inline-start: auto;
    color: var(--on-surface-variant);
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
  /* Rows keep their height in a short window: the entry scrolls instead of squashing them
     (squashed, the text spilled under the voice notes) */
  .editor > :global(*) {
    flex-shrink: 0;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    position: sticky;
    top: -12px;
    z-index: 3;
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
  .rec {
    gap: 6px;
    min-height: 34px;
    padding: 0 12px;
    color: var(--on-error, #fff);
    background: var(--danger, #E53935);
    font-variant-numeric: tabular-nums;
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
  /* Mood, feelings and tag on one row */
  .top-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 6px 0 2px;
  }
  .moods {
    display: flex;
    gap: 2px;
  }
  .moods button {
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 50%;
    background: transparent;
    font-size: 1.2rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    opacity: 0.6;
    transition: transform 100ms;
  }
  .moods button:hover {
    opacity: 0.9;
  }
  .moods button.on {
    opacity: 1;
    background: var(--primary-container, color-mix(in srgb, var(--primary) 25%, transparent));
    transform: scale(1.1);
  }
  .vsep {
    width: 1px;
    height: 22px;
    background: var(--outline-variant);
  }
  .top-row :global(.pick) {
    gap: 4px;
    padding: 0 6px 0 12px;
    max-width: 260px;
  }
  .pick-text {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .top-row :global(.tag-pick) {
    color: var(--on-surface);
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .tick {
    display: inline-flex;
    width: 18px;
    color: var(--primary);
  }
  /* The day's facts: one quiet line */
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin: 4px 0 0;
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
    margin: 0 0 8px;
  }
  /* Text and photos flow like a page: a photo on the left or right has the text beside it */
  .blocks {
    flex: 1 0 auto;
    display: flow-root;
    position: relative;
    min-height: 200px;
  }
  .tw {
    display: flow-root;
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
    display: block;
    resize: none;
    /* Grows with its text: never a scrollbar of its own */
    overflow: hidden;
    field-sizing: content;
    min-height: 1.6em;
    width: 100%;
    box-sizing: border-box;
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
    min-width: 0;
  }
  .line.done {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .below {
    clear: both;
    display: block;
    width: 100%;
    min-height: 120px;
    border: none;
    background: transparent;
    cursor: text;
  }
  /* Where a dragged photo lands */
  .drop {
    position: absolute;
    height: 4px;
    border-radius: 2px;
    background: var(--primary);
    pointer-events: none;
    z-index: 2;
  }
  .locked {
    margin: 24px 0;
  }
</style>
