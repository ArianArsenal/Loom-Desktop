<script lang="ts">
  // Log Meal: search the pantry (favourites and recent foods when empty) or enter macros by hand.
  import UiIcon from "../ui/UiIcon.svelte";
  import { number } from "../numbers";
  import { addToPantry, fmtNum, isPersianFood, logFood, logManual, quickFoods, searchFoods, toggleFavorite, variantsOf, type FoodItem, type FoodLang } from "../data/food";
  import { laptop, prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  let { open = $bindable(false), dateId = undefined, title = "Log Meal" }: { open?: boolean; dateId?: string; title?: string } = $props();

  let tab = $state<"search" | "manual">("search");
  let query = $state("");
  let results = $state<FoodItem[]>([]);
  let resultsFor = $state<string | null>(null);
  let picked = $state<FoodItem | null>(null);
  let variants = $state<FoodItem[]>([]);
  let servingsText = $state("1");
  let manual = $state({ name: "", calories: "", protein: "", carbs: "", fats: "" });
  let pantryOpen = $state(false);
  let pantry = $state({ name: "", servingUnit: "", calories: "", protein: "", carbs: "", fats: "" });

  /** Decimal input (comma or dot, "1,000", Persian digits), never negative; NaN when it isn't a number */
  const num = (s: string) => ((n) => (n !== null && n >= 0 ? n : NaN))(number(s));

  // English or Persian foods only, or both (remembered on this laptop)
  const lang = $derived(laptop.str("food_lang", "all") as FoodLang);
  const LANGS: [FoodLang, string][] = [["all", "All"], ["en", "English"], ["fa", "فارسی"]];
  const keep = (f: FoodItem) => lang === "all" || (lang === "fa") === isPersianFood(f.name);

  // Debounced search; empty shows favourites + recently eaten foods
  $effect(() => {
    const q = query.trim();
    const l = lang;
    if (!open) return;
    const t = setTimeout(async () => {
      const found = q ? await searchFoods(q, l) : (await quickFoods()).filter(keep);
      if (query.trim() === q) {
        results = found;
        resultsFor = q;
      }
    }, q ? 150 : 0);
    return () => clearTimeout(t);
  });

  async function pick(f: FoodItem) {
    picked = f;
    servingsText = "1";
    variants = await variantsOf(f.name);
  }

  // Limits for one entry, so a typo can't log 99,999,999 kcal or a million servings
  const MAX_SERVINGS = 100, MAX_KCAL = 20_000, MAX_GRAMS = 2_000;
  const servings = $derived(((v) => (v > MAX_SERVINGS ? NaN : v))(num(servingsText)));
  const tooMuch = (cal: string, ...grams: string[]) => num(cal) > MAX_KCAL || grams.some((g) => num(g) > MAX_GRAMS);
  const favorites = $derived(new Set(prefs.json<string[]>("favorite_foods", [])));
  const m = $derived({
    calories: num(manual.calories) || 0, protein: num(manual.protein) || 0, carbs: num(manual.carbs) || 0, fats: num(manual.fats) || 0,
  });
  const manualOk = $derived(
    [manual.calories, manual.protein, manual.carbs, manual.fats].every((v) => !v.trim() || Number.isFinite(num(v))) &&
      m.calories + m.protein + m.carbs + m.fats > 0 &&
      !tooMuch(manual.calories, manual.protein, manual.carbs, manual.fats),
  );
  const pantryOk = $derived(
    pantry.name.trim() !== "" && Number.isFinite(num(pantry.calories)) && pantry.calories.trim() !== "" &&
      [pantry.protein, pantry.carbs, pantry.fats].every((v) => !v.trim() || Number.isFinite(num(v))) &&
      !tooMuch(pantry.calories, pantry.protein, pantry.carbs, pantry.fats),
  );

  function reset() {
    tab = "search";
    query = "";
    picked = null;
    manual = { name: "", calories: "", protein: "", carbs: "", fats: "" };
  }

  async function confirm() {
    if (tab === "search") {
      if (!picked || !(servings > 0)) return;
      await logFood(picked, servings, dateId);
      snackbar.show(`Logged ${picked.name}`);
    } else {
      if (!manualOk) return;
      await logManual(manual.name, Math.round(m.calories), Math.round(m.protein), Math.round(m.carbs), Math.round(m.fats), dateId);
      snackbar.show("Meal logged");
    }
    open = false;
    reset();
  }

  async function savePantry() {
    const f = await addToPantry({
      name: pantry.name, servingUnit: pantry.servingUnit || "1 serving",
      calories: num(pantry.calories) || 0, protein: num(pantry.protein) || 0, carbs: num(pantry.carbs) || 0, fats: num(pantry.fats) || 0,
    });
    pantryOpen = false;
    pantry = { name: "", servingUnit: "", calories: "", protein: "", carbs: "", fats: "" };
    query = f.name;
    pick(f);
  }
</script>

<Dialog
  bind:open
  {title}
  width={560}
  confirmText={tab === "search" ? "Log Food" : "Add Macros"}
  confirmEnabled={tab === "search" ? !!picked && servings > 0 : manualOk}
  onconfirm={confirm}
  onclose={reset}>
  <div class="tabs" role="tablist">
    <button type="button" role="tab" aria-selected={tab === "search"} class={{ on: tab === "search" }} onclick={() => (tab = "search")}>Search</button>
    <button type="button" role="tab" aria-selected={tab === "manual"} class={{ on: tab === "manual" }} onclick={() => (tab = "manual")}>Manual</button>
  </div>

  {#if tab === "search"}
    {#if picked}
      <div class="picked">
        <div class="row">
          <strong class="spacer" dir="auto">{picked.name}</strong>
          <button type="button" class="btn text" onclick={() => (picked = null)}>Change</button>
        </div>
        {#if variants.length > 1}
          <div class="chips">
            {#each variants as v (v.id)}
              <button type="button" class={["chip", { selected: v.id === picked.id }]} dir="auto" onclick={() => (picked = v)}>{v.servingUnit}</button>
            {/each}
          </div>
        {:else}
          <p class="muted small" dir="auto">{picked.servingUnit}</p>
        {/if}
        <label class="field-label" for="servings">Servings</label>
        <input id="servings" class="field" inputmode="decimal" bind:value={servingsText} />
        {#if !(servings > 0)}<p class="error-text">Enter a number above 0, up to {MAX_SERVINGS}</p>{/if}
        {#if servings > 0}
          <p class="preview">
            <b>{Math.round(picked.calories * servings)}</b> kcal · P {Math.round(picked.protein * servings)}g · C {Math.round(
              picked.carbs * servings,
            )}g · F {Math.round(picked.fats * servings)}g
          </p>
        {/if}
      </div>
    {:else}
      <!-- svelte-ignore a11y_autofocus -->
      <div class="chips langs" role="radiogroup" aria-label="Foods">
        {#each LANGS as [k, label]}
          <button type="button" role="radio" aria-checked={lang === k} class={["chip", { selected: lang === k }]} onclick={() => laptop.set("food_lang", "string", k)}>{label}</button>
        {/each}
      </div>
      <input class="field" placeholder="Search foods…" aria-label="Search foods" bind:value={query} autofocus dir="auto" />
      <div class="results">
        {#if !query.trim() && results.length}
          <p class="muted small">Favourites and recent</p>
        {/if}
        {#each results as f (f.id)}
          <div class="result">
            <button type="button" class="pick" onclick={() => pick(f)}>
              <span dir="auto">{f.name}</span>
              <span class="muted small" dir="auto">{fmtNum(f.calories)} kcal · {f.servingUnit}</span>
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label={favorites.has(f.name) ? "Remove from favourites" : "Add to favourites"}
              onclick={() => toggleFavorite(f.name)}><UiIcon name={favorites.has(f.name) ? "star" : "star-outline"} tone={favorites.has(f.name) ? "gold" : "muted"} size={20} /></button>
          </div>
        {:else}
          {#if resultsFor === query.trim() && query.trim()}<p class="muted">No foods found.</p>{/if}
        {/each}
      </div>
      <button type="button" class="btn text" onclick={() => (pantryOpen = true)}>+ Add New Food to Pantry</button>
    {/if}
  {:else}
    <input class="field" placeholder="Meal name (optional)" bind:value={manual.name} dir="auto" />
    <div class="grid">
      <input class="field" inputmode="decimal" placeholder="Calories" bind:value={manual.calories} />
      <input class="field" inputmode="decimal" placeholder="Protein (g)" bind:value={manual.protein} />
      <input class="field" inputmode="decimal" placeholder="Carbs (g)" bind:value={manual.carbs} />
      <input class="field" inputmode="decimal" placeholder="Fats (g)" bind:value={manual.fats} />
    </div>
    {#if [manual.calories, manual.protein, manual.carbs, manual.fats].some((v) => v.trim() && !Number.isFinite(num(v)))}
      <p class="error-text">Use numbers like 450 or 12.5</p>
    {:else if tooMuch(manual.calories, manual.protein, manual.carbs, manual.fats)}
      <p class="error-text">One meal can be up to {MAX_KCAL.toLocaleString("en")} kcal and {MAX_GRAMS.toLocaleString("en")} g of each macro</p>
    {/if}
  {/if}
</Dialog>

<Dialog bind:open={pantryOpen} title="Add to Pantry" confirmEnabled={pantryOk} onconfirm={savePantry}>
  <input class="field" placeholder="Name" bind:value={pantry.name} dir="auto" />
  <input class="field" placeholder="Serving (e.g. 100 g, 1 cup)" bind:value={pantry.servingUnit} dir="auto" />
  <div class="grid">
    <input class="field" inputmode="decimal" placeholder="Calories" bind:value={pantry.calories} />
    <input class="field" inputmode="decimal" placeholder="Protein (g)" bind:value={pantry.protein} />
    <input class="field" inputmode="decimal" placeholder="Carbs (g)" bind:value={pantry.carbs} />
    <input class="field" inputmode="decimal" placeholder="Fats (g)" bind:value={pantry.fats} />
  </div>
  {#if [pantry.calories, pantry.protein, pantry.carbs, pantry.fats].some((v) => v.trim() && !Number.isFinite(num(v)))}
    <p class="error-text">Use numbers like 450 or 12.5</p>
  {:else if tooMuch(pantry.calories, pantry.protein, pantry.carbs, pantry.fats)}
    <p class="error-text">One serving can be up to {MAX_KCAL.toLocaleString("en")} kcal and {MAX_GRAMS.toLocaleString("en")} g of each macro</p>
  {/if}
</Dialog>

<style>
  .tabs {
    display: flex;
    border-bottom: 1px solid var(--outline-variant);
  }
  .tabs button {
    flex: 1;
    min-height: 40px;
    border: none;
    background: transparent;
    border-bottom: 3px solid transparent;
    color: var(--on-surface-variant);
    font-weight: 600;
  }
  .tabs button.on {
    color: var(--primary);
    border-bottom-color: var(--primary);
  }
  .results {
    max-height: 320px;
    overflow-y: auto;
  }
  .result {
    display: flex;
    align-items: center;
  }
  .pick {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 8px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
  }
  .pick:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }
  .preview {
    margin-top: 8px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .picked {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
</style>
