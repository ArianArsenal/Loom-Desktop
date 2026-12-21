<script lang="ts">
  // Supplements: today's list by time of day (tick to take), the stack (on/off, suggestions), the
  // editor (dose, category, when, how, how often) and categories.
  import { clock } from "../dates.svelte";
  import { decodeList } from "../data/live.svelte";
  import { roster, supplementScheduled, toggleSupplement, type SupplementItem } from "../data/routines";
  import {
    addCategory, categories, deleteCategory, deleteItem, encodeInterval, INSTRUCTIONS, intervalDays, intervalStart, restoreItem, saveItem,
    scheduleText, SUGGESTIONS, SUPPLEMENT_TIMES, timeRank, toggleActive, WEEK,
  } from "../data/supplements";
  import { whole } from "../data/workouts";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const items = $derived(roster());
  const today = $derived(items.filter((s) => supplementScheduled(s, clock.today)).sort((a, b) => timeRank(a.timeOfUse) - timeRank(b.timeOfUse)));
  const taken = $derived(new Set(decodeList(health.record.completedSupplementsJson)));
  const takenCount = $derived(today.filter((s) => taken.has(s.id)).length);
  const cats = $derived(categories());

  async function del(item: SupplementItem) {
    await deleteItem(item.id);
    snackbar.undo(`Removed ${item.name}`, () => restoreItem(item));
  }

  // ---- Editor
  let editorOpen = $state(false);
  let existing = $state<SupplementItem | null>(null);
  let f = $state({ name: "", dosage: "", category: "Supplement", time: "Morning", instruction: "None", type: "DAILY", days: [] as string[], every: "2" });
  let suggest = $state(false);
  function openEditor(item: SupplementItem | null) {
    existing = item;
    f = {
      name: item?.name ?? "", dosage: item?.dosage ?? "", category: item?.category ?? cats[0] ?? "Supplement", time: item?.timeOfUse ?? "Morning",
      instruction: item?.instruction ?? "None", type: item?.recurrenceType || "DAILY",
      days: item?.recurrenceType === "SPECIFIC_DAYS" ? item.recurrenceValue.split(",").map((d) => d.trim()).filter(Boolean) : [],
      every: item?.recurrenceType === "INTERVAL" ? String(intervalDays(item.recurrenceValue)) : "2",
    };
    suggest = false;
    editorOpen = true;
  }
  const interval = $derived(whole(f.every, 2, 365));
  const valid = $derived(!!f.name.trim() && (f.type !== "SPECIFIC_DAYS" || f.days.length > 0) && (f.type !== "INTERVAL" || interval !== null));
  const matches = $derived(f.name.trim() ? SUGGESTIONS.filter((t) => t.name.toLowerCase().includes(f.name.trim().toLowerCase())).slice(0, 5) : []);
  async function saveEditor() {
    if (!valid) return;
    let value = "";
    if (f.type === "SPECIFIC_DAYS") value = WEEK.filter((d) => f.days.includes(d)).join(",");
    if (f.type === "INTERVAL") {
      // The same interval keeps its start day; a new one counts from today
      const old = existing?.recurrenceType === "INTERVAL" && intervalDays(existing.recurrenceValue) === interval ? intervalStart(existing.recurrenceValue) : null;
      value = encodeInterval(interval!, old ?? clock.today);
    }
    await saveItem({
      id: existing?.id ?? crypto.randomUUID(), name: f.name, dosage: f.dosage, category: f.category, timeOfUse: f.time, recurrenceType: f.type,
      recurrenceValue: value, instruction: f.instruction, isActive: existing?.isActive ?? true,
    });
    editorOpen = false;
  }

  let stackOpen = $state(false);
  let catsOpen = $state(false);
  let newCat = $state("");
  let deletingCat = $state<string | null>(null);
  let deleteCatOpen = $state(false);
  const catExists = $derived(cats.some((c) => c.toLowerCase() === newCat.trim().toLowerCase()));
</script>

<Card title="Supplements">
  {#snippet action()}
    <button class="btn" onclick={() => openEditor(null)}>+ Add</button>
    <Menu label="Supplement options">
      {#snippet items(close)}
        <button
          onclick={() => {
            close();
            stackOpen = true;
          }}>My stack</button>
        <button
          onclick={() => {
            close();
            catsOpen = true;
          }}>Categories</button>
      {/snippet}
    </Menu>
  {/snippet}
  {#if today.length === 0}
    <p class="muted">{items.some((s) => s.isActive) ? "Nothing scheduled for today." : "Add the supplements you take and tick them off each day."}</p>
    {#if !items.some((s) => s.isActive)}<button class="btn text pad0" onclick={() => (stackOpen = true)}>Open My stack</button>{/if}
  {:else}
    <div class="row"><b class="spacer">{takenCount} of {today.length} taken</b></div>
    <div class="progress top" aria-hidden="true"><span style:width="{(takenCount / today.length) * 100}%"></span></div>
    {#each SUPPLEMENT_TIMES as time}
      {@const rows = today.filter((s) => s.timeOfUse === time || (time === "Anytime" && !SUPPLEMENT_TIMES.includes(s.timeOfUse)))}
      {#if rows.length}
        <p class="time">{time}</p>
        {#each rows as s (s.id)}
          {@const done = taken.has(s.id)}
          <div class={["item", { done }]}>
            <button class="tick" role="checkbox" aria-checked={done} onclick={() => toggleSupplement(s.id)}>
              <Icon name={done ? "checkCircle" : "circle"} />
              <span class="text">
                <span class="name" dir="auto">{s.name}</span>
                {#if s.dosage || s.instruction !== "None"}
                  <span class="small muted">{[s.dosage, s.instruction !== "None" ? s.instruction : ""].filter(Boolean).join(" · ")}</span>
                {/if}
              </span>
            </button>
            <Menu label="Options for {s.name}">
              {#snippet items(close)}
                <button
                  onclick={() => {
                    close();
                    openEditor(s);
                  }}>Edit</button>
                <button
                  onclick={() => {
                    close();
                    toggleActive(s);
                  }}>Pause (keep in stack)</button>
                <button
                  class="danger"
                  onclick={() => {
                    close();
                    del(s);
                  }}>Delete</button>
              {/snippet}
            </Menu>
          </div>
        {/each}
      {/if}
    {/each}
  {/if}
</Card>

<Dialog bind:open={editorOpen} title={existing ? "Edit supplement" : "Add supplement"} width={520} confirmEnabled={valid} onconfirm={saveEditor}>
  <div class="suggest-wrap">
    <input class="field" placeholder="Name" aria-label="Name" bind:value={f.name} oninput={() => (suggest = true)} onblur={() => setTimeout(() => (suggest = false), 150)} dir="auto" />
    {#if suggest && matches.length}
      <div class="suggest">
        {#each matches as t (t.id)}
          <button
            type="button"
            onmousedown={(e) => e.preventDefault()}
            onclick={() => {
              f = { ...f, name: t.name, dosage: t.dosage, time: t.timeOfUse, instruction: t.instruction };
              suggest = false;
            }}>{t.name} · {t.dosage}</button>
        {/each}
      </div>
    {/if}
  </div>
  <input class="field" placeholder="Dose (e.g. 500 mg)" aria-label="Dose" bind:value={f.dosage} />
  <label class="field-label" for="s-cat">Category</label>
  <select id="s-cat" class="field" bind:value={f.category}>
    {#each [...new Set([...cats, f.category])] as c}<option value={c}>{c}</option>{/each}
  </select>
  <span class="field-label">When</span>
  <div class="chips">
    {#each SUPPLEMENT_TIMES as t}<button type="button" class={["chip", { selected: f.time === t }]} onclick={() => (f.time = t)}>{t}</button>{/each}
  </div>
  <span class="field-label">How</span>
  <div class="chips">
    {#each INSTRUCTIONS as t}<button type="button" class={["chip", { selected: f.instruction === t }]} onclick={() => (f.instruction = t)}>{t === "None" ? "Any way" : t}</button>{/each}
  </div>
  <span class="field-label">How often</span>
  <div class="chips">
    {#each [["DAILY", "Daily"], ["SPECIFIC_DAYS", "Some days"], ["INTERVAL", "Every n days"]] as [v, label]}
      <button type="button" class={["chip", { selected: f.type === v }]} onclick={() => (f.type = v)}>{label}</button>
    {/each}
  </div>
  {#if f.type === "SPECIFIC_DAYS"}
    <div class="chips">
      {#each WEEK as d}
        <button type="button" class={["chip", { selected: f.days.includes(d) }]} onclick={() => (f.days = f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d])}
          >{d[0] + d.slice(1).toLowerCase()}</button>
      {/each}
    </div>
    {#if !f.days.length}<p class="error-text">Pick at least one day</p>{/if}
  {:else if f.type === "INTERVAL"}
    <label class="field-label" for="s-every">Every (days)</label>
    <input id="s-every" class="field" inputmode="numeric" bind:value={f.every} />
    <p class={interval === null ? "error-text" : "small muted"}>{interval === null ? "2 to 365 days" : "Counting from today"}</p>
  {/if}
</Dialog>

<Dialog bind:open={stackOpen} title="My stack" confirmText="Done" dismissText="Close" width={520} onconfirm={() => { stackOpen = false; }}>
  <p class="small muted">Switch items on to see them in your daily list. Click one to edit it.</p>
  {#each [...new Set(items.map((i) => i.category))] as cat}
    <p class="time">{cat}</p>
    {#each items.filter((i) => i.category === cat).sort((a, b) => timeRank(a.timeOfUse) - timeRank(b.timeOfUse)) as i (i.id)}
      <div class="row stack-row">
        <button type="button" class="entry" onclick={() => openEditor(i)}>
          <b dir="auto">{i.name}</b>
          <span class="small muted">{i.dosage || "No dose"} · {i.timeOfUse} · {scheduleText(i)}</span>
        </button>
        <input type="checkbox" aria-label="{i.name} on" checked={i.isActive} onchange={() => toggleActive(i)} />
      </div>
    {/each}
  {/each}
  {@const left = SUGGESTIONS.filter((t) => !items.some((i) => i.name.toLowerCase() === t.name.toLowerCase()))}
  {#if left.length}
    <p class="time">Suggestions</p>
    {#each left as t (t.id)}
      <div class="row stack-row">
        <span class="spacer">{t.name}<span class="small muted block">{t.dosage} · {t.timeOfUse}</span></span>
        <button type="button" class="btn text" onclick={() => toggleActive(t)}>Add</button>
      </div>
    {/each}
  {/if}
</Dialog>

<Dialog bind:open={catsOpen} title="Categories" confirmText="Add" confirmEnabled={!!newCat.trim() && !catExists} onconfirm={async () => { await addCategory(newCat); newCat = ""; }}>
  {#each cats as c (c)}
    <div class="row stack-row">
      <span class="spacer">{c}</span>
      <button type="button" class="icon-btn" aria-label="Delete {c}" onclick={() => { deletingCat = c; deleteCatOpen = true; }}><Icon name="delete" /></button>
    </div>
  {/each}
  <input class="field" placeholder="New category" aria-label="New category" bind:value={newCat} />
  {#if catExists}<p class="error-text">Already exists</p>{/if}
</Dialog>

<Dialog bind:open={deleteCatOpen} title="Delete “{deletingCat}”?" confirmText="Delete" destructive onconfirm={async () => { if (deletingCat) await deleteCategory(deletingCat); deleteCatOpen = false; }}>
  <p>Items in it move to "Other".</p>
</Dialog>

<style>
  .pad0 {
    padding-left: 0;
  }
  .top {
    margin: 6px 0 4px;
  }
  .time {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--primary);
    margin: 10px 0 2px;
  }
  .item {
    display: flex;
    align-items: center;
  }
  .tick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 4px 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
    color: var(--on-surface-variant);
  }
  .tick:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .done .tick {
    color: var(--primary);
  }
  .text {
    display: flex;
    flex-direction: column;
    color: var(--on-surface);
  }
  .name {
    font-weight: 600;
  }
  .done .name {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .suggest-wrap {
    position: relative;
  }
  .suggest {
    display: flex;
    flex-direction: column;
    margin-top: 4px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    padding: 4px;
  }
  .suggest button {
    min-height: 36px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
    padding: 0 10px;
  }
  .suggest button:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .stack-row {
    min-height: 44px;
  }
  .entry {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 4px 8px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
  }
  .entry:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .block {
    display: block;
  }
  input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
</style>
