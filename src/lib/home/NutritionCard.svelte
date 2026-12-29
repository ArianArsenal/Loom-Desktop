<script lang="ts">
  import { mealGlyph } from "../ui/emojiIcons";
  import Glyph from "../ui/Glyph.svelte";
  import { profileSet, targetsFor } from "../data/body";
  import { number } from "../numbers";
  import { rightClick } from "../ui/rightClick.svelte";
  import { clock, formatClock } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import { changeServings, fmtNum, removeMeal, restoreMeal, type ConsumedFoodLog } from "../data/food";
  import { decodeList } from "../data/live.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import LogMealDialog from "./LogMealDialog.svelte";
  import { home } from "./homeData.svelte";

  let logOpen = $state(false);
  let details = $state<ConsumedFoodLog | null>(null);
  let detailsOpen = $state(false);
  let servingsText = $state("");
  let showAll = $state(false);

  const r = $derived(home.record);
  const target = $derived(targetsFor(clock.today, home.trainedToday));
  const over = $derived(target.calories > 0 && r.calories > target.calories);
  const meals = $derived(decodeList<ConsumedFoodLog>(r.consumedFoodsJson).sort((a, b) => b.timestamp - a.timestamp));
  const macros = $derived([
    { label: "Protein", cur: r.protein, max: target.protein, color: "var(--primary)" },
    { label: "Carbs", cur: r.carbs, max: target.carbs, color: "#FFA726" },
    { label: "Fats", cur: r.fats, max: target.fats, color: "#E57373" },
  ]);

  function openDetails(m: ConsumedFoodLog) {
    details = m;
    servingsText = fmtNum(m.servings);
    detailsOpen = true;
  }
  const newServings = $derived(((v) => (v <= 100 ? v : NaN))(number(servingsText) ?? NaN));

  async function saveServings() {
    if (details && newServings > 0 && newServings !== details.servings) await changeServings(details, newServings);
    detailsOpen = false;
  }
  async function deleteMeal(m = details!) {
    detailsOpen = false;
    await removeMeal(m.id);
    snackbar.undo(`Removed ${m.foodName}`, () => restoreMeal(m));
  }
  const mealItems = (m: ConsumedFoodLog) => [
    { label: "Edit servings", run: () => openDetails(m) },
    { label: "Delete", danger: true, run: () => deleteMeal(m) },
  ];
</script>

<Card title="Nutrition Log">
  {#snippet action()}
    <button class="btn" onclick={() => (logOpen = true)}>+ Log Meal</button>
  {/snippet}
  <div class="row">
    <div class="spacer">
      <p>Calories</p>
      <p class="small" style:color={over ? "var(--error)" : "var(--on-surface-variant)"}>
        {over ? `${(r.calories - target.calories).toLocaleString("en")} kcal over` : `${Math.max(0, target.calories - r.calories).toLocaleString("en")} kcal left`}
      </p>
    </div>
    <b style:color={over ? "var(--error)" : "var(--on-surface)"}>{r.calories.toLocaleString("en")} / {target.calories.toLocaleString("en")} kcal</b>
  </div>
  <!-- Before a profile sets real targets, say these are only the defaults -->
  {#if !profileSet() && prefs.values["target_calories"] === undefined}
    <p class="small muted default-note">Default targets · <a href="/health">set yours in Health ▸ Body & Goals</a></p>
  {/if}
  <div class="progress cal" aria-hidden="true">
    <span style:width="{Math.min(100, (r.calories / Math.max(1, target.calories)) * 100)}%" style:background={over ? "var(--error)" : "var(--tertiary)"}></span>
  </div>
  <div class="macros">
    {#each macros as m}
      <div>
        <p class="small muted">{m.label}</p>
        <p class="small" style:font-weight="700" style:color={m.max > 0 && m.cur > m.max ? "var(--error)" : "var(--on-surface)"}>{m.cur}g / {m.max}g</p>
        <div class="progress thin" aria-hidden="true"><span style:width="{Math.min(100, (m.cur / Math.max(1, m.max)) * 100)}%" style:background={m.color}></span></div>
      </div>
    {/each}
  </div>

  <h3>Consumed Today</h3>
  {#if meals.length === 0}
    <p class="muted">No meals logged yet.</p>
  {:else}
    {#each showAll ? meals : meals.slice(0, 5) as m (m.id)}
      <button class="meal" onclick={() => openDetails(m)} {@attach rightClick(() => mealItems(m), `${m.foodName} options`)}>
        <span class="emoji" aria-hidden="true"><Glyph value={mealGlyph(m.emoji)} size={20} /></span>
        <span class="spacer text">
          <span dir="auto" class="name">{m.foodName}{m.servings !== 1 ? ` ×${fmtNum(m.servings)}` : ""}</span>
          <span class="small muted">{m.calories.toLocaleString("en")} kcal • P:{m.protein} C:{m.carbs} F:{m.fats}</span>
        </span>
        <span class="small muted">{formatClock(m.timestamp)}</span>
      </button>
    {/each}
    {#if meals.length > 5}
      <button class="btn text" onclick={() => (showAll = !showAll)}>{showAll ? "Show less" : `Show all ${meals.length}`}</button>
    {/if}
  {/if}
</Card>

<LogMealDialog bind:open={logOpen} />

<Dialog
  bind:open={detailsOpen}
  title={details?.foodName ?? ""}
  confirmText="Save"
  dismissText="Close"
  confirmEnabled={newServings > 0}
  onconfirm={saveServings}>
  {#snippet extra()}
    <button type="button" class="btn text danger" onclick={() => deleteMeal()}>Delete</button>
  {/snippet}
  {#if details}
    <div class="detail-macros">
      <div><b style:color="var(--primary)">{details.calories}</b><span class="small muted">kcal</span></div>
      <div><b style:color="var(--primary)">{details.protein}g</b><span class="small muted">Protein</span></div>
      <div><b style:color="#FFA726">{details.carbs}g</b><span class="small muted">Carbs</span></div>
      <div><b style:color="#E57373">{details.fats}g</b><span class="small muted">Fats</span></div>
    </div>
    <p class="muted small">{formatClock(details.timestamp)} · {details.servingUnit}</p>
    <label class="field-label" for="meal-servings">Servings</label>
    <input id="meal-servings" class="field" inputmode="decimal" bind:value={servingsText} />
  {/if}
</Dialog>

<style>
  .default-note {
    margin: 2px 0 4px;
  }
  .default-note a {
    color: var(--primary);
  }
  .cal {
    margin-top: 6px;
  }
  .macros {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    margin-top: 16px;
  }
  .thin {
    height: 6px;
    margin-top: 4px;
  }
  h3 {
    font-size: 0.9rem;
    color: var(--primary);
    margin: 20px 0 6px;
  }
  .meal {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .meal:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .emoji {
    font-size: 1.4rem;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detail-macros {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    text-align: center;
  }
  .detail-macros div {
    display: flex;
    flex-direction: column;
  }
  .detail-macros b {
    font-size: 1.2rem;
  }
</style>
