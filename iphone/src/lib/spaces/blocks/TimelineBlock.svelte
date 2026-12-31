<script lang="ts">
  // Timeline: seven rows (weekdays, "Day 1–7", dates from a start day, or your own labels) against the
  // hours. Events are TIMELINE_CARD children with their day, start, length and colour, as on the phone.
  // Drag an event to move it, drag its right edge to resize (snapping to the chosen minutes); click it
  // to edit, and open its canvas (a full page of blocks inside it, shown in place of the space).
  import { jalaliOf, newBlock, type Block } from "../../data/spaces";
  import { dateIdOf, persianWeekdayLetters, shortDateLabel } from "../../dates.svelte";
  import DatePicker from "../../ui/DatePicker.svelte";
  import DateSystemToggle from "../DateSystemToggle.svelte";
  import Dialog from "../../ui/Dialog.svelte";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { rightClick } from "../../ui/rightClick.svelte";
  import { useEditor } from "../editorState.svelte";
  import { dayLabels, hhmm, lanes, timelineMeta, timelineSettings, type TimelineMeta, type TimelineSettings } from "../dataBlocks";

  let { block, depth = 0 }: { block: Block; depth?: number } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const s = $derived(timelineSettings(block));
  const jalali = $derived(jalaliOf(block));
  const labels = $derived(
    dayLabels(s, (d) =>
      jalali
        ? `${shortDateLabel(dateIdOf(d), true)} (${persianWeekdayLetters[d.getDay()]})`
        : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} (${d.toLocaleDateString("en-US", { weekday: "short" })})`,
    ),
  );
  let liveOpen = $state(false);
  const ROW = 60;
  const HOUR = 120;
  const step = $derived(Math.min(60, Math.max(1, s.granularityMin)));
  const hours = $derived(Array.from({ length: Math.max(1, s.endHour - s.startHour) }, (_, i) => s.startHour + i));
  const events = $derived(block.children.filter((c) => c.type === "TIMELINE_CARD"));
  const metas = $derived(Object.fromEntries(events.map((e) => [e.id, timelineMeta(e)])));
  const laneOf = $derived(lanes(metas));
  const saveSettings = (next: Partial<TimelineSettings>) => ed.update(block.id, { secondaryContent: JSON.stringify({ ...s, ...next }) });
  const saveMeta = (id: string, m: TimelineMeta, patch: Partial<Block> = {}) => ed.update(id, { secondaryContent: JSON.stringify(m), ...patch });
  const x = (min: number) => ((min - s.startHour * 60) / 60) * HOUR;
  const textOn = (hex: string) => {
    const n = parseInt(hex.slice(1, 7), 16);
    const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return l > 0.6 ? "#000" : "#fff";
  };
  function addEvent() {
    const nb: Block = { ...newBlock("TIMELINE_CARD"), content: "New Event", secondaryContent: JSON.stringify({ dayIndex: 0, startTimeMin: s.startHour * 60, durationMin: 60, colorHex: "#4CAF50" }) };
    ed.update(block.id, (b) => ({ ...b, children: [...b.children, nb] }));
    openEdit(nb.id);
  }

  // ---- Moving and resizing (pointer drag)
  let live = $state<{ id: string; dx: number; dy: number; resize: boolean } | null>(null);
  function drag(e: PointerEvent, id: string, resize: boolean) {
    if (locked || e.button !== 0) return;
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    const t0 = Date.now();
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      moved = true;
      live = { id, dx: ev.clientX - sx, dy: ev.clientY - sy, resize };
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      const l = live;
      live = null;
      // (a long press opens the event's menu instead)
      if (!moved || !l) return resize || Date.now() - t0 > 450 ? undefined : openEdit(id);
      const m = metas[id];
      const minutes = Math.round(((l.dx / HOUR) * 60) / step) * step;
      if (resize) {
        const d = Math.min(s.endHour * 60 - m.startTimeMin, Math.max(step, Math.max(step, m.durationMin) + minutes));
        if (d !== m.durationMin) saveMeta(id, { ...m, durationMin: d });
      } else {
        const day = Math.min(6, Math.max(0, m.dayIndex + Math.round(l.dy / ROW)));
        const start = Math.min(s.endHour * 60 - Math.max(step, m.durationMin), Math.max(s.startHour * 60, m.startTimeMin + minutes));
        if (day !== m.dayIndex || start !== m.startTimeMin) saveMeta(id, { ...m, dayIndex: day, startTimeMin: start });
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }

  // ---- Editing an event
  let editId = $state<string | null>(null);
  let form = $state({ title: "", day: 0, start: "09:00", end: "10:00", color: "#4CAF50" });
  function openEdit(id: string) {
    const ev = events.find((e) => e.id === id) ?? block.children.find((e) => e.id === id);
    if (!ev) return;
    const m = timelineMeta(ev);
    form = { title: ev.content, day: m.dayIndex, start: hhmm(m.startTimeMin), end: hhmm(m.startTimeMin + Math.max(step, m.durationMin)), color: m.colorHex };
    editId = id;
  }
  const mins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const formOk = $derived(mins(form.start) >= s.startHour * 60 && mins(form.end) <= s.endHour * 60 + (s.endHour === 24 ? 0 : 0) && mins(form.end) > mins(form.start));
  function saveEvent() {
    const m = metas[editId!] ?? timelineMeta(block.children.find((e) => e.id === editId)!);
    saveMeta(editId!, { ...m, dayIndex: form.day, startTimeMin: mins(form.start), durationMin: mins(form.end) - mins(form.start), colorHex: form.color.toUpperCase() }, { content: form.title });
    editId = null;
  }
  function deleteEvent(id = editId!) {
    const name = block.children.find((c) => c.id === id)?.content || "Event";
    editId = null;
    snackbar.undo(`“${name}” deleted`, ed.removeWithUndo(id));
  }
  let askDelete = $state(false);
  let settingsOpen = $state(false);
  const COLORS = ["#4CAF50", "#2196F3", "#FF9800", "#E91E63", "#9C27B0", "#00BCD4", "#FFC107", "#795548", "#607D8B"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
</script>

<div class="timeline">
  <div class="head">
    <input class="title" aria-label="Timeline title" placeholder="Weekly Schedule" value={block.content} readonly={locked} dir="auto" oninput={(e) => ed.update(block.id, { content: e.currentTarget.value }, `tl:${block.id}`)} />
    {#if !locked}
      <button type="button" class="btn tonal small-btn" onclick={addEvent}>+ Add Event</button>
      <button type="button" class="btn text small-btn" onclick={() => (settingsOpen = true)}>Timeline Settings</button>
    {/if}
    {#if s.mode === "LIVE"}<DateSystemToggle {block} />{/if}
  </div>
  <div class="grid-wrap">
    <div class="days">
      <div class="corner"></div>
      {#each labels as l, i}<div class="day" class:alt={i % 2 === 1} style:height="{ROW}px">{l}</div>{/each}
    </div>
    <div class="scroll">
      <div class="hours" style:width="{hours.length * HOUR}px">
        {#each hours as h}
          <div class="hour" style:width="{HOUR}px">
            <span>{h}:00</span>
            {#each Array(60 / step) as _, t}<i style:left="{(HOUR / (60 / step)) * t}px" class:big={t === 0}></i>{/each}
          </div>
        {/each}
      </div>
      <div class="lanes" style:width="{hours.length * HOUR}px" style:height="{ROW * 7}px">
        {#each labels as _, i}<div class="lane" class:alt={i % 2 === 1} style:top="{i * ROW}px" style:height="{ROW}px"></div>{/each}
        {#each hours as _, i}<div class="vline" style:left="{i * HOUR}px"></div>{/each}
        {#each events as ev (ev.id)}
          {@const m = metas[ev.id]}
          {@const [lane, count] = laneOf[ev.id] ?? [0, 1]}
          {@const lh = (ROW - 14) / count}
          {@const moving = live?.id === ev.id}
          {@const dur = Math.max(step, m.durationMin)}
          {@const visibleStart = Math.max(m.startTimeMin, s.startHour * 60)}
          {#if m.startTimeMin + dur > s.startHour * 60 && m.startTimeMin < s.endHour * 60}
            <div
              class={["event", { moving }]}
              role="button"
              tabindex="0"
              aria-label="{ev.content || 'Event'}, {labels[m.dayIndex]} {hhmm(m.startTimeMin)}–{hhmm(m.startTimeMin + dur)}"
              style:left="{x(visibleStart) + (moving && !live?.resize ? live!.dx : 0)}px"
              style:top="{ROW * m.dayIndex + 8 + lh * lane + (moving && !live?.resize ? live!.dy : 0)}px"
              style:width="{Math.max((step / 60) * HOUR, ((m.startTimeMin + dur - visibleStart) / 60) * HOUR + (moving && live?.resize ? live.dx : 0)) - 2}px"
              style:height="{lh - 2}px"
              style:background={m.colorHex}
              style:color={textOn(m.colorHex)}
              onpointerdown={(e) => drag(e, ev.id, false)}
              onkeydown={(e) => e.key === "Enter" && openEdit(ev.id)}
              {@attach rightClick(() => locked ? [] : [
                { label: "Edit", run: () => openEdit(ev.id) },
                { label: "Open its canvas", run: () => ed.openCanvas(ev.id) },
                { label: "Delete", danger: true, run: () => deleteEvent(ev.id) },
              ], `${ev.content || "Event"} options`)}>
              <span class="ev-t">{ev.content || "Event"}</span>
              {#if !locked}<span class="grip" role="presentation" onpointerdown={(e) => drag(e, ev.id, true)}></span>{/if}
            </div>
          {/if}
        {/each}
      </div>
    </div>
  </div>
</div>

{#if editId}
  <Dialog open title="Edit Event" onclose={() => (editId = null)} onconfirm={saveEvent} confirmText="Save Event" confirmEnabled={formOk} width={480}>
    <label class="lab">Event Name<input class="field" bind:value={form.title} dir="auto" /></label>
    <p class="small">Day of Week:</p>
    <div class="row wrap">
      {#each labels as l, i}<button type="button" class={["pick", { on: form.day === i }]} onclick={() => (form.day = i)}>{l || `Row ${i + 1}`}</button>{/each}
    </div>
    <div class="row">
      <label class="lab spacer">Start Time<input class="field" type="time" step={step * 60} bind:value={form.start} /></label>
      <label class="lab spacer">End Time<input class="field" type="time" step={step * 60} bind:value={form.end} /></label>
    </div>
    {#if !formOk}<p class="small err">Time must be between {s.startHour}:00 and {s.endHour}:00, and end after it starts.</p>{/if}
    <p class="small">Card Color:</p>
    <div class="row wrap">
      {#each COLORS as c}<button type="button" class={["sw", { on: form.color.toUpperCase() === c }]} style:background={c} aria-label="Colour {c}" onclick={() => (form.color = c)}></button>{/each}
      <input type="color" aria-label="Custom colour" bind:value={form.color} />
    </div>
    {#snippet extra()}
      <button type="button" class="btn text danger" onclick={() => deleteEvent()}>Delete</button>
      <button type="button" class="btn text" onclick={() => { const id = editId!; editId = null; ed.openCanvas(id); }}>Open Canvas</button>
    {/snippet}
  </Dialog>
{/if}



<Dialog bind:open={settingsOpen} title="Timeline Settings" confirmText={null} dismissText="Done" width={520}>
  <p class="small">Timeline Mode:</p>
  <div class="row wrap">
    {#each ["WEEKDAYS", "TEMPLATE", "LIVE", "CUSTOM"] as const as mode}<button type="button" class={["pick", { on: s.mode === mode }]} onclick={() => saveSettings({ mode })}>{mode}</button>{/each}
  </div>
  <p class="small">Visible Hours:</p>
  <div class="row">
    <label class="lab spacer">Start Hour
      <select class="field" value={s.startHour} onchange={(e) => saveSettings({ startHour: Math.min(+e.currentTarget.value, s.endHour - 1) })}>
        {#each Array(24) as _, h}<option value={h}>{h}:00</option>{/each}
      </select>
    </label>
    <label class="lab spacer">End Hour
      <select class="field" value={s.endHour} onchange={(e) => saveSettings({ endHour: Math.max(+e.currentTarget.value, s.startHour + 1) })}>
        {#each Array(24) as _, h}<option value={h + 1}>{h + 1}:00</option>{/each}
      </select>
    </label>
  </div>
  <p class="small">Snap Granularity:</p>
  <div class="row wrap">
    {#each [5, 10, 15, 30, 60] as g}<button type="button" class={["pick", { on: s.granularityMin === g }]} onclick={() => saveSettings({ granularityMin: g })}>{g}m</button>{/each}
  </div>
  {#if s.mode === "WEEKDAYS"}
    <p class="small">Start Day:</p>
    <div class="row wrap">
      {#each WEEKDAYS as d, i}<button type="button" class={["pick", { on: s.startDayOfWeek === i + 1 }]} onclick={() => saveSettings({ startDayOfWeek: i + 1 })}>{d}</button>{/each}
    </div>
  {:else if s.mode === "CUSTOM"}
    <p class="small">Custom Day Labels:</p>
    {#each Array(7) as _, i}
      <input class="field lab" aria-label="Row {i + 1}" placeholder="Row {i + 1}" value={s.customDays[i] ?? ""} dir="auto" onchange={(e) => {
        const days = [...s.customDays, ...Array(7).fill("")].slice(0, 7);
        days[i] = e.currentTarget.value;
        saveSettings({ customDays: days });
      }} />
    {/each}
  {:else if s.mode === "LIVE"}
    <p class="small">Start Date:</p>
    <div class="row wrap">
      <button type="button" class="pick" onclick={() => (liveOpen = true)}>{shortDateLabel(dateIdOf(new Date(s.liveStartDateMillis)), jalali)}</button>
      <DateSystemToggle {block} />
    </div>
  {/if}
  {#snippet extra()}
    <button type="button" class="btn text danger" onclick={() => ((settingsOpen = false), (askDelete = true))}>Delete Timeline</button>
  {/snippet}
</Dialog>

<DatePicker bind:open={liveOpen} title="Start Date" {jalali} value={dateIdOf(new Date(s.liveStartDateMillis))} onpick={(d) => saveSettings({ liveStartDateMillis: new Date(d + "T00:00").getTime() })} />

<Dialog bind:open={askDelete} title="Delete this timeline?" confirmText="Delete" destructive onconfirm={() => { askDelete = false; snackbar.undo("Timeline deleted", ed.removeWithUndo(block.id)); }}>
  <p>The timeline and all its events (with their canvases) will be deleted.</p>
</Dialog>

<style>
  .timeline {
    margin: 8px 0;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 12px;
    overflow: hidden;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 12px;
  }
  .title {
    flex: 1;
    border: none;
    background: transparent;
    font-weight: 700;
    font-size: 1.05rem;
    color: var(--on-surface);
    outline: none;
  }
  /* An empty title still reads clearly in the dark theme */
  .title::placeholder {
    color: var(--on-surface-variant);
    opacity: 1;
  }
  .small-btn {
    min-height: 30px;
    font-size: 0.8rem;
  }
  .grid-wrap {
    display: flex;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .days {
    flex: 0 0 90px;
    border-right: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .corner {
    height: 30px;
  }
  .day {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--on-surface-variant);
    text-align: center;
    padding: 0 4px;
  }
  .alt {
    background: color-mix(in srgb, var(--on-surface) 3%, transparent);
  }
  .scroll {
    flex: 1;
    overflow-x: auto;
  }
  .hours {
    display: flex;
    height: 30px;
  }
  .hour {
    position: relative;
    flex: none;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .hour span {
    position: absolute;
    left: 4px;
    top: 3px;
    font-size: 0.7rem;
    color: var(--on-surface-variant);
  }
  .hour i {
    position: absolute;
    bottom: 0;
    width: 1px;
    height: 6px;
    background: color-mix(in srgb, var(--on-surface) 25%, transparent);
  }
  .hour i.big {
    height: 12px;
  }
  .lanes {
    position: relative;
  }
  .lane {
    position: absolute;
    left: 0;
    right: 0;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .vline {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .event {
    position: absolute;
    display: flex;
    align-items: center;
    border-radius: 8px;
    padding: 0 6px;
    overflow: hidden;
    cursor: grab;
    user-select: none;
    touch-action: none;
    font-size: 0.75rem;
    font-weight: 600;
  }
  .event.moving {
    opacity: 0.85;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.3);
    z-index: 5;
  }
  .ev-t {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .grip {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 10px;
    cursor: ew-resize;
  }
  .grip::after {
    content: "";
    position: absolute;
    right: 3px;
    top: 50%;
    width: 3px;
    height: 14px;
    margin-top: -7px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.6);
  }
  .lab {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
    font-size: 0.85rem;
  }
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .wrap {
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .pick {
    padding: 5px 10px;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 18%, transparent);
    background: transparent;
    font-size: 0.8rem;
  }
  .pick.on {
    background: var(--primary);
    color: var(--on-primary);
    border-color: var(--primary);
  }
  .sw {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: none;
  }
  .sw.on {
    outline: 2px solid var(--on-surface);
    outline-offset: 2px;
  }
  .err {
    color: var(--error);
  }
</style>
