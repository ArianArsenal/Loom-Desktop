<script lang="ts">
  // A calendar inside a space: a month (in the block's own calendar, Jalali or Gregorian; the first weekday
  // follows Settings) where days with
  // cards say how many. Click a day for its cards: tasks (title and details), checklists and images,
  // each editable and removable, and "+ Create Card".
  import UiIcon from "../../ui/UiIcon.svelte";
  import { open as pickFile } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "../../api";
  import { dayLabel, daysOf, visibleMonth } from "../../data/calendar";
  import { uuid } from "../../data/live.svelte";
  import { jalaliOf, type Block, type CalendarEvent } from "../../data/spaces";
  import DateSystemToggle from "../DateSystemToggle.svelte";
  import { clock, homeDateLabel, parseDateId, persianWeekdayLetters, weekStartDay } from "../../dates.svelte";
  import Dialog from "../../ui/Dialog.svelte";
  import MediaImage from "../../ui/MediaImage.svelte";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { rightClick } from "../../ui/rightClick.svelte";
  import { useEditor } from "../editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const jalali = $derived(jalaliOf(block));
  let offset = $state(0);
  // Switching calendars goes back to this month (the months don't line up)
  $effect(() => {
    void jalali;
    offset = 0;
  });
  const month = $derived(visibleMonth(clock.today, offset, jalali));
  const start = $derived(weekStartDay());
  const lead = $derived((parseDateId(month.from).getDay() - start + 7) % 7);
  const names = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const d = (start + i) % 7;
      return jalali ? persianWeekdayLetters[d] : new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: "narrow" });
    }),
  );
  const cells = $derived([...Array<string | null>(lead).fill(null), ...daysOf(month)]);

  let day = $state<string | null>(null);
  const events = $derived(day ? (block.calendarEvents[day] ?? []) : []);
  function setEvents(id: string, list: CalendarEvent[], group = "") {
    ed.update(
      block.id,
      (b) => {
        const all = { ...b.calendarEvents };
        if (list.length) all[id] = list;
        else delete all[id];
        return { ...b, calendarEvents: all };
      },
      group,
    );
  }
  const newEvent = (type: string, p: Partial<CalendarEvent> = {}): CalendarEvent => ({
    id: uuid(), title: "", type, details: "", checklist: type === "Checklist" ? [{ id: uuid(), text: "", isChecked: false }] : [], imageUrl: "", frequency: "Once", ...p,
  });
  const patch = (eid: string, p: Partial<CalendarEvent>, group = "") => setEvents(day!, events.map((e) => (e.id === eid ? { ...e, ...p } : e)), group);
  function removeEvent(ev: CalendarEvent) {
    const d = day!;
    const before = events;
    setEvents(d, events.filter((e) => e.id !== ev.id));
    snackbar.undo("Card removed", () => setEvents(d, before));
  }
  let addOpen = $state(false);
  async function addImage() {
    addOpen = false;
    const path = await pickFile({ multiple: false, filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "gif", "webp", "bmp"] }] });
    if (typeof path !== "string") return;
    try {
      setEvents(day!, [...events, newEvent("Image", { imageUrl: await backupApi.mediaAdd(path) })]);
    } catch (e) {
      snackbar.show(String(e));
    }
  }
</script>

<div class="cal-block">
  <div class="head">
    <button type="button" class="icon-btn mini" aria-label="Previous month" onclick={() => offset--}>‹</button>
    <b class="title" dir={jalali ? "rtl" : "auto"}>{month.title}</b>
    <button type="button" class="icon-btn mini" aria-label="Next month" onclick={() => offset++}>›</button>
    {#if offset !== 0}<button type="button" class="btn text small-btn" onclick={() => (offset = 0)}>Today</button>{/if}
    <span class="spacer"></span>
    <DateSystemToggle {block} />
  </div>
  <div class="grid names" aria-hidden="true">{#each names as n}<span>{n}</span>{/each}</div>
  <div class="grid days">
    {#each cells as id, i (id ?? `x${i}`)}
      {#if id}
        {@const n = block.calendarEvents[id]?.length ?? 0}
        <button
          type="button"
          class={["day", { has: n, today: id === clock.today }]}
          aria-label="{homeDateLabel(id, jalali)}{n ? `, ${n} card${n > 1 ? 's' : ''}` : ''}"
          onclick={() => (day = id)}>
          <span>{dayLabel(id, jalali)}</span>
          {#if n}<span class="count">{n} card{n > 1 ? "s" : ""}</span>{/if}
        </button>
      {:else}
        <span></span>
      {/if}
    {/each}
  </div>
</div>

<Dialog open={day !== null} onclose={() => ((day = null), (addOpen = false))} title={day ? homeDateLabel(day, jalali) : ""} confirmText={null} dismissText="Close" width={520}>
  {#if !events.length}<p class="muted">No cards for this day.</p>{/if}
  {#each events as ev (ev.id)}
    <div class="ev">
      <div class="ev-head" {@attach rightClick(() => locked ? [] : [{ label: "Remove card", danger: true, run: () => removeEvent(ev) }], `${ev.title || "Card"} options`)}>
        <span class="kind small">{ev.type}</span>
        {#if !locked}<button type="button" class="icon-btn mini" aria-label="Remove card" onclick={() => removeEvent(ev)}><UiIcon name="close" size={16} /></button>{/if}
      </div>
      <input class="field" placeholder="Title" aria-label="Card title" value={ev.title} readonly={locked} dir="auto" oninput={(e) => patch(ev.id, { title: e.currentTarget.value }, `ev:${ev.id}:t`)} />
      {#if ev.type === "Task" || ev.type === "Note"}
        <textarea class="field" rows="2" placeholder="Details" aria-label="Card details" value={ev.details} readonly={locked} dir="auto" oninput={(e) => patch(ev.id, { details: e.currentTarget.value }, `ev:${ev.id}:d`)}></textarea>
      {:else if ev.type === "Checklist"}
        {#each ev.checklist as item, k (item.id)}
          <div class="item">
            <input type="checkbox" aria-label="Done" checked={item.isChecked} disabled={locked} onchange={(e) => patch(ev.id, { checklist: ev.checklist.map((x) => (x.id === item.id ? { ...x, isChecked: e.currentTarget.checked } : x)) })} />
            <input class={["item-text", { done: item.isChecked }]} aria-label="Item {k + 1}" value={item.text} readonly={locked} dir="auto" oninput={(e) => patch(ev.id, { checklist: ev.checklist.map((x) => (x.id === item.id ? { ...x, text: e.currentTarget.value } : x)) }, `ev:${ev.id}:${item.id}`)} />
            {#if !locked}<button type="button" class="icon-btn mini" aria-label="Remove item" onclick={() => patch(ev.id, { checklist: ev.checklist.filter((x) => x.id !== item.id) })}><UiIcon name="close" size={16} /></button>{/if}
          </div>
        {/each}
        {#if !locked}<button type="button" class="btn text small-btn" onclick={() => patch(ev.id, { checklist: [...ev.checklist, { id: uuid(), text: "", isChecked: false }] })}>+ Add Item</button>{/if}
      {:else if ev.type === "Image" && ev.imageUrl}
        <div class="img"><MediaImage url={ev.imageUrl} alt={ev.title} fit="contain" /></div>
      {/if}
    </div>
  {/each}
  {#if !locked}
    <div class="add">
      <button type="button" class="btn tonal full" aria-expanded={addOpen} onclick={() => (addOpen = !addOpen)}>+ Create Card</button>
      {#if addOpen}
        <div class="kinds">
          <button type="button" class="btn text" onclick={() => ((addOpen = false), setEvents(day!, [...events, newEvent("Task")]))}>Task</button>
          <button type="button" class="btn text" onclick={() => ((addOpen = false), setEvents(day!, [...events, newEvent("Checklist")]))}>Checklist</button>
          <button type="button" class="btn text" onclick={addImage}>Image</button>
        </div>
      {/if}
    </div>
  {/if}
</Dialog>

<style>
  .cal-block {
    margin: 6px 0;
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 14px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .title {
    min-width: 9ch;
    text-align: center;
  }
  .icon-btn.mini {
    width: 28px;
    height: 28px;
  }
  .small-btn {
    min-height: 28px;
    font-size: 0.8rem;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 4px;
  }
  .names {
    margin: 6px 0 4px;
    text-align: center;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--on-surface-variant);
  }
  .day {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    border: none;
    border-radius: 10px;
    background: color-mix(in srgb, var(--on-surface) 4%, transparent);
    font-size: 0.85rem;
  }
  .day:hover {
    background: color-mix(in srgb, var(--primary) 14%, transparent);
  }
  .day.has {
    font-weight: 700;
    background: color-mix(in srgb, var(--primary) 18%, transparent);
  }
  .day.today {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 55%, transparent);
  }
  .count {
    font-size: 0.6rem;
    color: var(--primary);
  }
  .ev {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .ev-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .kind {
    font-weight: 700;
    color: var(--primary);
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .item input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
  .item-text {
    flex: 1;
    border: none;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
    background: transparent;
    padding: 4px 0;
    outline: none;
  }
  .item-text.done {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .img {
    height: 200px;
    border-radius: 10px;
    overflow: hidden;
    background: #000;
  }
  .full {
    width: 100%;
  }
  .kinds {
    display: flex;
    justify-content: space-around;
    margin-top: 4px;
  }
</style>
