<script lang="ts">
  import { mealGlyph } from "../ui/emojiIcons";
  import Glyph from "../ui/Glyph.svelte";
  import { targetsFor, trainedOn } from "../data/body";
  import { number } from "../numbers";
  import { rightClick } from "../ui/rightClick.svelte";
  // Nutrition on Health: macro ring, macro lines, calories bar and every meal (servings / delete),
  // plus shortcuts: copy yesterday's meals and meal templates. Logging uses Home's Log Meal dialog.
  import { addDays, clock, formatClock } from "../dates.svelte";
  import { applyMealTemplate, changeServings, copyMeals, deleteMealTemplate, fmtNum, mealTemplates, removeMeal, restoreMeal, saveMealTemplate, type ConsumedFoodLog } from "../data/food";
  import { decodeList } from "../data/live.svelte";
  import { laptop, prefs } from "../prefs.svelte";
  import LogMealDialog from "../home/LogMealDialog.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const r = $derived(health.record);
  const t = $derived(targetsFor(clock.today, trainedOn(health.exercises, clock.today)));
  const meals = $derived(decodeList<ConsumedFoodLog>(r.consumedFoodsJson).sort((a, b) => b.timestamp - a.timestamp));
  const over = $derived(t.calories > 0 && r.calories > t.calories);
  const fmt = (n: number) => n.toLocaleString();

  // Ring: share of today's calories from each macro
  const ring = $derived.by(() => {
    const parts = [
      { k: r.protein * 4, c: "var(--primary)" },
      { k: r.carbs * 4, c: "#FFA726" },
      { k: r.fats * 9, c: "#E57373" },
    ];
    const total = parts.reduce((a, p) => a + p.k, 0);
    const C = 2 * Math.PI * 42;
    let offset = 0;
    return total <= 0
      ? []
      : parts.filter((p) => p.k > 0).map((p) => {
          const len = (p.k / total) * C;
          const seg = { c: p.c, dash: `${len} ${C - len}`, offset: -offset };
          offset += len;
          return seg;
        });
  });

  // Meal slots (laptop only): by the time it was logged, or moved by hand (right-click)
  const SLOTS = ["Breakfast", "Lunch", "Dinner", "Snacks"] as const;
  type Slot = (typeof SLOTS)[number];
  const moved = $derived(laptop.json<Record<string, Slot>>("meal_slots", {}));
  function slotOf(m: ConsumedFoodLog): Slot {
    const own = moved[String(m.id)];
    if (own) return own;
    const h = new Date(m.timestamp).getHours();
    return h >= 4 && h < 11 ? "Breakfast" : h >= 11 && h < 16 ? "Lunch" : h >= 18 && h < 23 ? "Dinner" : "Snacks";
  }
  const moveSlot = (m: ConsumedFoodLog, slot: Slot) => laptop.setJson("meal_slots", { ...moved, [String(m.id)]: slot });

  let logOpen = $state(false);

  // Ctrl+N on this page
  $effect(() => {
    const onNew = () => (logOpen = true);
    window.addEventListener("loom:new", onNew);
    return () => window.removeEventListener("loom:new", onNew);
  });
  let editing = $state<ConsumedFoodLog | null>(null);
  let editOpen = $state(false);
  let servings = $state("");
  const servingsValue = $derived(((v) => (Number.isFinite(v) && v > 0 && v <= 100 ? v : null))(number(servings) ?? NaN));
  function openMeal(m: ConsumedFoodLog) {
    editing = m;
    servings = fmtNum(m.servings);
    editOpen = true;
  }
  async function del(m: ConsumedFoodLog) {
    const day = clock.today;
    editOpen = false;
    await removeMeal(m.id);
    snackbar.undo(`Removed ${m.foodName}`, () => restoreMeal(m, day));
  }

  let templatesOpen = $state(false);
  let newTemplate = $state("");
  let deletingTemplate = $state<string | null>(null);
  let deleteTemplateOpen = $state(false);
  const templates = $derived(mealTemplates());
</script>

<Card title="Nutrition">
  {#snippet action()}
    <button class="btn" onclick={() => (logOpen = true)}>+ Log Meal</button>
    <Menu label="Meal shortcuts">
      {#snippet items(close)}
        <button
          onclick={async () => {
            close();
            const n = await copyMeals(addDays(clock.today, -1));
            snackbar.show(n === 0 ? "Nothing was logged yesterday" : `Copied ${n} meal${n === 1 ? "" : "s"}`);
          }}>Copy yesterday's meals</button>
        <button
          onclick={() => {
            close();
            templatesOpen = true;
          }}>Meal templates</button>
      {/snippet}
    </Menu>
  {/snippet}

  <div class="top">
    <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label="{r.calories} kcal eaten today">
      <circle cx="52" cy="52" r="42" fill="none" stroke="var(--surface-variant)" stroke-width="12" />
      {#each ring as s}
        <circle cx="52" cy="52" r="42" fill="none" stroke={s.c} stroke-width="12" stroke-dasharray={s.dash} stroke-dashoffset={s.offset} transform="rotate(-90 52 52)" />
      {/each}
      <text x="52" y="52" text-anchor="middle" class="kcal">{fmt(r.calories)}</text>
      <text x="52" y="68" text-anchor="middle" class="unit">kcal</text>
    </svg>
    <div class="lines">
      {#each [["Protein", r.protein, t.protein, "var(--primary)"], ["Carbs", r.carbs, t.carbs, "#FFA726"], ["Fats", r.fats, t.fats, "#E57373"]] as [label, g, tg, c]}
        <div>
          <div class="row"><span class="dot" style:background={c as string}></span><span class="spacer">{label}</span><span class="small muted">{g} / {tg} g</span></div>
          <div class="line" style:background="color-mix(in srgb, {c} 20%, transparent)">
            <span style:width="{Math.min(100, ((g as number) / Math.max(1, tg as number)) * 100)}%" style:background={c as string}></span>
          </div>
        </div>
      {/each}
    </div>
  </div>

  <div class="cal">
    <div class="row">
      <b class="big">{fmt(r.calories)}</b><span class="muted"> / {fmt(t.calories)} kcal</span>
      <span class="spacer"></span>
      <span class="left" style:color={over ? "var(--error)" : "var(--primary)"}>{over ? `${fmt(r.calories - t.calories)} over` : `${fmt(Math.max(0, t.calories - r.calories))} left`}</span>
    </div>
    <div class="calbar"><span style:width="{Math.min(100, (r.calories / Math.max(1, t.calories)) * 100)}%" style:background={over ? "var(--error)" : "var(--primary)"}></span></div>
  </div>

  <p class="meals-title">Meals today</p>
  {#each SLOTS as slot (slot)}
    {@const list = meals.filter((m) => slotOf(m) === slot)}
    {#if list.length}
      <p class="slot small"><b>{slot}</b><span class="muted"> · {fmt(Math.round(list.reduce((a, m) => a + m.calories, 0)))} kcal</span></p>
      {#each list as m (m.id)}
        <button class="meal" onclick={() => openMeal(m)} {@attach rightClick(() => [
          { label: "Edit servings", run: () => openMeal(m) },
          ...SLOTS.filter((x) => x !== slot).map((x) => ({ label: `Move to ${x}`, run: () => moveSlot(m, x) })),
          { label: "Delete", danger: true, run: () => del(m) },
        ], `${m.foodName} options`)}>
          <span class="emoji" aria-hidden="true"><Glyph value={mealGlyph(m.emoji)} size={20} /></span>
          <span class="spacer text">
            <span class="row name-row"><span class="serving">{fmtNum(m.servings)} × {m.servingUnit || "serving"}</span><b class="name" dir="auto">{m.foodName}</b></span>
            <span class="small muted">{m.calories.toLocaleString("en")} kcal · P {m.protein} · C {m.carbs} · F {m.fats} g</span>
          </span>
          <span class="small muted">{formatClock(m.timestamp)}</span>
        </button>
      {/each}
    {/if}
  {/each}
  {#if !meals.length}<p class="muted">No meals logged yet.</p>{/if}
</Card>

<LogMealDialog bind:open={logOpen} />

<Dialog
  bind:open={editOpen}
  title={editing?.foodName ?? ""}
  confirmEnabled={servingsValue !== null}
  onconfirm={async () => {
    if (editing && servingsValue !== null && servingsValue !== editing.servings) await changeServings(editing, servingsValue);
    editOpen = false;
  }}>
  {#snippet extra()}
    <button type="button" class="btn text danger" onclick={() => editing && del(editing)}>Delete</button>
  {/snippet}
  {#if editing}
    <p class="small muted">Logged at {formatClock(editing.timestamp)}</p>
    <label class="field-label" for="h-serv">Servings (× {editing.servingUnit || "serving"})</label>
    <input id="h-serv" class="field" inputmode="decimal" bind:value={servings} />
    {#if servingsValue === null}
      <p class="error-text">Enter an amount above 0 and up to 100, like 1 or 0.5</p>
    {:else}
      {@const k = servingsValue / (editing.servings > 0 ? editing.servings : 1)}
      <p class="small">{Math.round(editing.calories * k)} kcal · P {Math.round(editing.protein * k)} · C {Math.round(editing.carbs * k)} · F {Math.round(editing.fats * k)} g</p>
    {/if}
  {/if}
</Dialog>

<Dialog
  bind:open={templatesOpen}
  title="Meal templates"
  confirmText="Save"
  confirmEnabled={!!newTemplate.trim()}
  onconfirm={async () => {
    const ok = await saveMealTemplate(newTemplate);
    snackbar.show(ok ? "Template saved" : "Log some meals today first");
    if (ok) newTemplate = "";
  }}>
  {#each templates as tp (tp.name)}
    <div class="row" {@attach rightClick(() => [
      { label: "Log", run: async () => { await applyMealTemplate(tp); snackbar.show(`Logged ${tp.name}`); templatesOpen = false; } },
      { label: "Delete", danger: true, run: () => { deletingTemplate = tp.name; deleteTemplateOpen = true; } },
    ], `${tp.name} options`)}>
      <span class="spacer"><b dir="auto">{tp.name}</b><span class="small muted block">{tp.logs.length} items · {tp.logs.reduce((a, l) => a + l.calories, 0)} kcal</span></span>
      <button
        type="button"
        class="btn text"
        onclick={async () => {
          await applyMealTemplate(tp);
          snackbar.show(`Logged ${tp.name}`);
          templatesOpen = false;
        }}>Log</button>
      <button type="button" class="icon-btn" aria-label="Delete {tp.name}" onclick={() => { deletingTemplate = tp.name; deleteTemplateOpen = true; }}><Icon name="delete" /></button>
    </div>
  {:else}
    <p class="small muted">No templates yet. Save today's meals to log them again in one click.</p>
  {/each}
  <input class="field" placeholder="Save today's meals as…" aria-label="Template name" bind:value={newTemplate} dir="auto" />
</Dialog>

<Dialog
  bind:open={deleteTemplateOpen}
  title="Delete “{deletingTemplate}”?"
  confirmText="Delete"
  destructive
  onconfirm={async () => {
    if (deletingTemplate) await deleteMealTemplate(deletingTemplate);
    deleteTemplateOpen = false;
  }}>
  <p>The template is removed. Meals already logged from it stay.</p>
</Dialog>

<style>
  .slot {
    margin: 10px 0 2px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .kcal {
    font-size: 19px;
    font-weight: 700;
    fill: var(--on-surface);
  }
  .unit {
    font-size: 11px;
    fill: var(--on-surface-variant);
  }
  .lines {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .line,
  .calbar {
    height: 4px;
    border-radius: 2px;
    margin-top: 4px;
    overflow: hidden;
  }
  .line span,
  .calbar span {
    display: block;
    height: 100%;
    border-radius: 2px;
  }
  .cal {
    margin: 20px 0;
  }
  .big {
    font-size: 1.35rem;
  }
  .left {
    font-weight: 600;
  }
  .calbar {
    height: 10px;
    border-radius: 5px;
    background: var(--surface-variant);
  }
  .meals-title {
    font-weight: 600;
    color: var(--primary);
    padding-bottom: 8px;
    border-bottom: 1px solid var(--surface-variant);
    margin-bottom: 4px;
  }
  .meal {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 8px 4px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .meal:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .emoji {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--surface-variant) 60%, transparent);
    font-size: 1.3rem;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name-row {
    gap: 8px;
  }
  .serving {
    flex: none;
    padding: 1px 6px;
    border-radius: 6px;
    font-size: 0.75rem;
    background: var(--secondary-container);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .block {
    display: block;
  }
</style>
