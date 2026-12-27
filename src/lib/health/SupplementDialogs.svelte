<script lang="ts">
  import { rightClick } from "../ui/rightClick.svelte";
  import { snackbar as snack } from "../ui/snackbar.svelte";
  import { deleteItem as removeItem, restoreItem as putBack } from "../data/supplements";
  // The supplement editor (dose, category, when, how, how often), My stack and Categories, shared by
  // Health's Supplements card and Calendar's "Manage".
  import { clock } from "../dates.svelte";
  import { roster, type SupplementItem } from "../data/routines";
  import {
    addCategory, categories, deleteCategory, encodeInterval, INSTRUCTIONS, intervalDays, intervalStart, saveItem,
    scheduleText, SUGGESTIONS, SUPPLEMENT_TIMES, timeRank, toggleActive, WEEK,
  } from "../data/supplements";
  import { whole } from "../data/workouts";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";

  const items = $derived(roster());
  const cats = $derived(categories());

  // ---- Editor
  let editorOpen = $state(false);
  let existing = $state<SupplementItem | null>(null);
  let f = $state({ name: "", dosage: "", category: "Supplement", time: "Morning", instruction: "None", type: "DAILY", days: [] as string[], every: "2" });
  let suggest = $state(false);
  export function openEditor(item: SupplementItem | null) {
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
  export const openStack = () => (stackOpen = true);
  export const openCategories = () => (catsOpen = true);
</script>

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
      <div class="row stack-row" {@attach rightClick(() => [
        { label: "Edit", run: () => openEditor(i) },
        { label: i.isActive ? "Pause (keep in stack)" : "Turn on", run: () => toggleActive(i) },
        { label: "Delete", danger: true, run: async () => { const taken = await removeItem(i.id); snack.undo(`Removed ${i.name}`, () => putBack(i, taken)); } },
      ], `${i.name} options`)}>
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
    <div class="row stack-row" {@attach rightClick(() => [{ label: "Delete", danger: true, run: () => { deletingCat = c; deleteCatOpen = true; } }], `${c} options`)}>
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
  .time {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--primary);
    margin: 10px 0 2px;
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
