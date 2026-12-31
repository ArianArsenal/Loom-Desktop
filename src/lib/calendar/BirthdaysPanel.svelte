<script lang="ts">
  import UiIcon from "../ui/UiIcon.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  // Birthdays (the phone's sheet): everyone by how soon their birthday comes, add / edit / delete
  // with Undo. Each birthday keeps its own calendar (Gregorian or Jalali).
  import {
    dateLabel, daysLeftLabel, deleteBirthday, GREGORIAN, gregorianMonths, JALALI, maxDay, REMIND_OPTIONS, restoreBirthday, saveBirthday, sortedBirthdays,
    type Birthday,
  } from "../data/birthdays";
  import { whole } from "../data/workouts";
  import { clock, isJalali } from "../dates.svelte";
  import { fromGregorian, monthNames as jalaliMonths } from "../jalali";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import SidePanel from "../ui/SidePanel.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { invoke } from "@tauri-apps/api/core";
  import { isMine, parseBirthdays, setMyBirthday, type Found } from "../data/birthdays";

  let { open = $bindable(false), birthdays }: { open?: boolean; birthdays: Birthday[] } = $props();

  const people = $derived(sortedBirthdays(birthdays, clock.today));

  async function del(b: Birthday) {
    editOpen = false;
    await deleteBirthday(b);
    snackbar.undo(`${b.name} removed`, () => restoreBirthday(b));
  }

  // ---- Editor
  let editOpen = $state(false);
  let editing = $state<Birthday | null>(null);
  let f = $state({ name: "", calendar: GREGORIAN, month: 1, day: "", year: "", note: "", remind: 0, me: false });
  function openEditor(b: Birthday | null) {
    editing = b;
    f = {
      name: b?.name ?? "", calendar: b?.calendar ?? (isJalali() ? JALALI : GREGORIAN), month: b?.month ?? 1,
      day: b ? String(b.day) : "", year: b?.year != null ? String(b.year) : "", note: b?.note ?? "", remind: b?.remindDaysBefore ?? 0,
      me: !!b && isMine(b, birthdays),
    };
    editOpen = true;
  }
  const months = $derived(f.calendar === JALALI ? jalaliMonths : gregorianMonths);
  const max = $derived(maxDay(f.calendar, f.month));
  const day = $derived(whole(f.day, 1, max));
  const thisYear = $derived(f.calendar === JALALI ? fromGregorian(clock.today).year : Number(clock.today.slice(0, 4)));
  const yearOk = $derived(!f.year.trim() || whole(f.year, thisYear - 130, thisYear) !== null);
  const canSave = $derived(!!f.name.trim() && day !== null && yearOk);
  // ---- Import from contacts (.vcf) or a calendar (.ics)
  let importOpen = $state(false);
  let found = $state<(Found & { take: boolean; known: boolean })[]>([]);
  async function pickImport() {
    const path = await pickFile({ multiple: false, filters: [{ name: "Contacts or calendar", extensions: ["vcf", "ics"] }] });
    if (typeof path !== "string") return;
    try {
      const list = parseBirthdays(await invoke<string>("read_import_text", { path }));
      if (!list.length) return void snackbar.show("No birthdays found in that file");
      const have = new Set(birthdays.map((b) => `${b.name.trim().toLowerCase()}|${b.calendar}|${b.month}|${b.day}`));
      found = list.map((f) => ((known) => ({ ...f, known, take: !known }))(have.has(`${f.name.toLowerCase()}|${GREGORIAN}|${f.month}|${f.day}`)));
      importOpen = true;
    } catch (e) {
      snackbar.show(String(e));
    }
  }
  async function runImport() {
    const take = found.filter((f) => f.take);
    importOpen = false;
    for (const f of take) await saveBirthday({ id: 0, createdAt: Date.now(), name: f.name, calendar: GREGORIAN, month: f.month, day: f.day, year: f.year, note: "", remindDaysBefore: 1 });
    snackbar.show(`Added ${take.length} birthday${take.length === 1 ? "" : "s"}`);
  }

  async function save() {
    if (!canSave) return;
    const saved = await saveBirthday({
      id: editing?.id ?? 0, createdAt: editing?.createdAt ?? Date.now(),
      name: f.name, calendar: f.calendar, month: f.month, day: day!, year: f.year.trim() ? Number(f.year.trim()) : null, note: f.note, remindDaysBefore: f.remind,
    });
    // Ticked: this one is yours. Unticked on yours: nobody in the list is (-1 also stops the "(Me)" name match)
    if (f.me) await setMyBirthday(saved.id);
    else if (editing && isMine(editing, birthdays)) await setMyBirthday(-1);
    editOpen = false;
  }
</script>

<SidePanel bind:open title="Birthdays">
  {#snippet header()}
    <button class="btn text" onclick={pickImport} title="From a contacts (.vcf) or calendar (.ics) file">Import…</button>
    <button class="btn" onclick={() => openEditor(null)}>+ Add</button>
  {/snippet}
  {#if !people.length}
    <p class="muted">Add the birthdays you want to remember. They show on the calendar.</p>
  {:else}
    <p class="small muted">Click a birthday to edit it.</p>
    {#each people as u (u.birthday.id)}
      {@const b = u.birthday}
      <div class="row person" {@attach rightClick(() => [
        { label: "Edit", run: () => openEditor(b) },
        { label: "Delete", danger: true, run: () => del(b) },
      ], `${b.name} options`)}>
        <button class="entry" onclick={() => openEditor(b)}>
          <span class="emoji" aria-hidden="true"><UiIcon name={u.daysLeft === 0 ? "party-popper" : "cake-variant-outline"} size={22} /></span>
          <span class="spacer">
            <b dir="auto">{b.name}</b>{#if isMine(b, birthdays)}<span class="you">You</span>{/if}
            <span class="small muted block">{dateLabel(b)}{u.turns ? ` · turns ${u.turns}` : ""}</span>
            {#if b.note.trim()}<span class="small muted block note" dir="auto">{b.note}</span>{/if}
          </span>
          <span class={["left", { soon: u.daysLeft <= 7 }]}>{daysLeftLabel(u.daysLeft)}</span>
        </button>
        <button class="icon-btn" aria-label="Delete {b.name}" onclick={() => del(b)}><Icon name="delete" size={20} /></button>
      </div>
    {/each}
  {/if}
</SidePanel>

<Dialog bind:open={editOpen} title={editing ? "Edit birthday" : "Add birthday"} confirmEnabled={canSave} onconfirm={save}>
  {#snippet extra()}{#if editing}<button type="button" class="btn text danger" onclick={() => del(editing!)}>Delete</button>{/if}{/snippet}
  <label class="field-label" for="b-name">Name</label>
  <input id="b-name" class="field" bind:value={f.name} dir="auto" />
  <div class="chips">
    {#each [GREGORIAN, JALALI] as c}
      <button type="button" class={["chip", { selected: f.calendar === c }]} onclick={() => (f.calendar = c)}>{c === JALALI ? "Jalali (شمسی)" : "Gregorian"}</button>
    {/each}
  </div>
  <div class="two">
    <div>
      <label class="field-label" for="b-month">Month</label>
      <select id="b-month" class="field" bind:value={f.month}>
        {#each months as m, i}<option value={i + 1}>{m}</option>{/each}
      </select>
    </div>
    <div>
      <label class="field-label" for="b-day">Day</label>
      <input id="b-day" class="field" inputmode="numeric" bind:value={f.day} />
      <p class={f.day.trim() && day === null ? "error-text" : "small muted"}>1–{max}</p>
    </div>
  </div>
  <label class="field-label" for="b-year">Year (optional)</label>
  <input id="b-year" class="field" inputmode="numeric" bind:value={f.year} />
  <p class={yearOk ? "small muted" : "error-text"}>{f.calendar === JALALI ? "e.g. 1378" : "e.g. 1999"}</p>
  <label class="row me"><input type="checkbox" bind:checked={f.me} /> This is me <span class="small muted">(your birthday gets a special day in Calendar)</span></label>
  <label class="field-label" for="b-note">Note / gift ideas</label>
  <input id="b-note" class="field" bind:value={f.note} dir="auto" />
  <span class="field-label">Remind me</span>
  <div class="chips">
    {#each REMIND_OPTIONS as [d, label]}
      <button type="button" class={["chip", { selected: f.remind === d }]} onclick={() => (f.remind = d)}>{label}</button>
    {/each}
  </div>
  <p class="small muted">Reminders are sent by the Loom phone app{f.remind > 0 ? ", plus one on the day" : ""}.</p>
</Dialog>

<Dialog bind:open={importOpen} title="Import birthdays" width={480} confirmText="Add {found.filter((f) => f.take).length}" confirmEnabled={found.some((f) => f.take)} onconfirm={runImport}>
  <p class="small muted">Found {found.length}. Ones you already have are unticked. Each gets a reminder the day before.</p>
  <div class="found">
    {#each found as f, i (i)}
      <label class="row small">
        <input type="checkbox" bind:checked={found[i].take} />
        <span class="spacer" dir="auto">{f.name}</span>
        <span class="muted">{gregorianMonths[f.month - 1]} {f.day}{f.year ? `, ${f.year}` : ""}{f.known ? " · already in" : ""}</span>
      </label>
    {/each}
  </div>
</Dialog>

<style>
  .you {
    margin-inline-start: 6px;
    padding: 0 6px;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    background: var(--tertiary-container);
    color: var(--on-surface);
  }
  .row.me {
    gap: 6px;
    margin: 10px 0 4px;
  }
  .found {
    max-height: 50vh;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .person {
    min-height: 56px;
  }
  .entry {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .entry:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .emoji {
    font-size: 1.4rem;
  }
  .block {
    display: block;
  }
  .note {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .left {
    color: var(--on-surface-variant);
    font-size: 0.875rem;
  }
  .left.soon {
    color: var(--primary);
    font-weight: 700;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
