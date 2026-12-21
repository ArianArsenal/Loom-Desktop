<script lang="ts">
  // Skincare on Health: pinned routines with their steps, "Log another routine", and the routine
  // editor (name, show on Home, products in order from the library, each product's details).
  import { untrack } from "svelte";
  import { decodeList } from "../data/live.svelte";
  import { productNames, setRoutineDone, stepId, toggleStep, type SkincareProduct, type SkincareRoutine } from "../data/routines";
  import { deleteRoutine, ensureProduct, FREQUENCIES, products as productsOf, restoreRoutine, saveRoutine, TIMES_OF_USE, updateProductByName } from "../data/skincare";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const steps = $derived(new Set(decodeList(health.record.completedSkincareStepsJson)));
  const doneNames = $derived(decodeList(health.record.completedSkincareRoutinesJson));
  // Shown: pinned routines, plus any other routine already logged today
  const shown = $derived(health.routines.filter((r) => r.isPinnedToHome || doneNames.includes(r.name)));
  const others = $derived(health.routines.filter((r) => !shown.includes(r)));

  async function del(r: SkincareRoutine) {
    deleteOpen = false;
    await deleteRoutine(r);
    snackbar.undo(`Deleted ${r.name}`, () => restoreRoutine(r));
  }
  let toDelete = $state<SkincareRoutine | null>(null);
  let deleteOpen = $state(false);

  // ---- Routine editor
  let editorOpen = $state(false);
  let existing = $state<SkincareRoutine | null>(null);
  let name = $state("");
  let pin = $state(true);
  let list = $state<SkincareProduct[]>([]);
  let renames = $state<Record<string, string>>({});
  let query = $state("");
  let showMatches = $state(false);
  function openEditor(r: SkincareRoutine | null) {
    existing = r;
    name = r?.name ?? "";
    pin = r?.isPinnedToHome ?? true;
    list = r ? productsOf(r.productsJson) : [];
    renames = {};
    query = "";
    editorOpen = true;
  }
  const clash = $derived(health.routines.some((r) => r.id !== existing?.id && r.name.trim().toLowerCase() === name.trim().toLowerCase()));
  const q = $derived(query.trim().toLowerCase());
  const matches = $derived(health.products.filter((p) => !list.some((x) => x.name.toLowerCase() === p.name.toLowerCase()) && (!q || p.name.toLowerCase().includes(q))).slice(0, 8));
  const alreadyAdded = $derived(list.some((x) => x.name.toLowerCase() === q));
  async function add(productName: string) {
    if (!productName.trim() || list.some((x) => x.name.toLowerCase() === productName.trim().toLowerCase())) return;
    list = [...list, await ensureProduct({ name: productName })];
    query = "";
  }
  function move(i: number, by: number) {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    list = next;
  }
  async function saveEditor() {
    if (!name.trim() || clash) return;
    await saveRoutine({ id: existing?.id ?? 0, name, isPinnedToHome: pin, productsJson: JSON.stringify(list) }, existing, renames);
    editorOpen = false;
  }

  // ---- Product details (edits the library entry too)
  let productOpen = $state(false);
  let productIndex = $state(-1);
  let p = $state<SkincareProduct>({ id: 0, name: "", brand: "", details: "", timeOfUseEmoji: "☀️/🌙", frequency: "Daily" });
  function openProduct(i: number) {
    productIndex = i;
    p = { ...untrack(() => list[i]) };
    productOpen = true;
  }
  async function saveProduct() {
    const old = list[productIndex];
    const updated = { ...p, name: p.name.trim() };
    if (old.name !== updated.name) renames = { ...renames, [old.name]: updated.name };
    list = list.map((x, i) => (i === productIndex ? updated : x));
    await updateProductByName(old.name, updated);
    productOpen = false;
  }
</script>

<Card title="Skincare">
  {#snippet action()}
    <button class="btn" onclick={() => openEditor(null)}>+ Routine</button>
  {/snippet}
  {#if health.routines.length === 0}
    <p class="muted">No routines yet. Create one with the products you use, in order.</p>
  {:else if !shown.length}
    <p class="muted">No routines pinned to Home. Log one below or pin it in its settings.</p>
  {/if}
  {#each shown as r (r.id)}
    {@const products = productsOf(r.productsJson)}
    {@const names = productNames(r.productsJson)}
    {@const count = names.filter((n) => steps.has(stepId(r.name, n))).length}
    {@const allDone = names.length ? count === names.length : doneNames.includes(r.name)}
    <div class="routine">
      <div class="head">
        <label class="check">
          <input type="checkbox" checked={allDone} onchange={(e) => setRoutineDone(r.name, names, e.currentTarget.checked)} aria-label="{r.name} done" />
          <span class={["rname", { done: allDone }]}>{r.name}</span>
        </label>
        {#if names.length}<span class="small muted">{count} of {names.length} steps</span>{/if}
        <Menu label="Options for {r.name}">
          {#snippet items(close)}
            <button
              onclick={() => {
                close();
                openEditor(r);
              }}>Edit routine</button>
            <button
              class="danger"
              onclick={() => {
                close();
                toDelete = r;
                deleteOpen = true;
              }}>Delete routine</button>
          {/snippet}
        </Menu>
      </div>
      {#each products as pr (pr.name)}
        <label class="step">
          <input type="checkbox" checked={steps.has(stepId(r.name, pr.name))} onchange={() => toggleStep(r.name, pr.name, names)} />
          <span class="emoji" aria-hidden="true">{pr.timeOfUseEmoji}</span>
          <span class={{ done: steps.has(stepId(r.name, pr.name)) }} dir="auto">{pr.name}</span>
        </label>
      {/each}
    </div>
  {/each}
  {#if others.length}
    <Menu label="Log another routine" text="Log another routine">
      {#snippet items(close)}
        {#each others as r (r.id)}
          <button
            onclick={() => {
              close();
              setRoutineDone(r.name, productNames(r.productsJson), true);
            }}>{r.name}</button>
        {/each}
      {/snippet}
    </Menu>
  {/if}
</Card>

<Dialog bind:open={editorOpen} title={existing ? "Edit routine" : "New routine"} width={520} confirmEnabled={!!name.trim() && !clash} onconfirm={saveEditor}>
  {#snippet extra()}
    {#if existing}
      <button
        type="button"
        class="btn text danger"
        onclick={() => {
          toDelete = existing;
          editorOpen = false;
          deleteOpen = true;
        }}>Delete</button>
    {/if}
  {/snippet}
  <input class="field" placeholder="Name (e.g. Morning wash)" aria-label="Routine name" bind:value={name} dir="auto" />
  {#if clash}<p class="error-text">You already have a routine with this name</p>{/if}
  <label class="switch-row">
    <span>Show on Home and Today<span class="small muted block">Off: log it from "Log another routine"</span></span>
    <input type="checkbox" bind:checked={pin} />
  </label>
  <p class="section">Products, in the order you apply them</p>
  <div class="plist">
    {#each list as pr, i (pr.name)}
      <div class="row">
        <button type="button" class="entry" onclick={() => openProduct(i)}>
          <span aria-hidden="true">{pr.timeOfUseEmoji}</span>
          <span><b dir="auto">{pr.name}</b>{#if pr.brand || pr.details}<span class="small muted block">{[pr.brand, pr.details].filter(Boolean).join(" · ")}</span>{/if}</span>
        </button>
        <button type="button" class="icon-btn up" aria-label="Move {pr.name} up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="expand" size={20} /></button>
        <button type="button" class="icon-btn" aria-label="Move {pr.name} down" disabled={i === list.length - 1} onclick={() => move(i, 1)}><Icon name="expand" size={20} /></button>
        <button type="button" class="icon-btn" aria-label="Remove {pr.name}" onclick={() => (list = list.filter((_, j) => j !== i))}><Icon name="close" size={20} /></button>
      </div>
    {:else}
      <p class="small muted pad">No products yet.</p>
    {/each}
  </div>
  <div class="row">
    <input
      class="field"
      placeholder="Add a product…"
      aria-label="Add a product"
      bind:value={query}
      dir="auto"
      onfocus={() => (showMatches = true)}
      oninput={() => (showMatches = true)}
      onblur={() => setTimeout(() => (showMatches = false), 150)}
      onkeydown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          add(query);
        }
      }} />
    <button type="button" class="icon-btn" aria-label="Add product" disabled={!q || alreadyAdded} onclick={() => add(query)}><Icon name="add" /></button>
  </div>
  {#if showMatches && (matches.length || (q && !alreadyAdded))}
    <div class="suggest">
      {#each matches as m (m.id)}<button type="button" onmousedown={(e) => e.preventDefault()} onclick={() => add(m.name)} dir="auto">{m.name}</button>{/each}
      {#if q && !alreadyAdded && !health.products.some((x) => x.name.toLowerCase() === q)}
        <button type="button" class="new" onmousedown={(e) => e.preventDefault()} onclick={() => add(query)}>Add “{query.trim()}” as a new product</button>
      {/if}
    </div>
  {/if}
</Dialog>

<Dialog bind:open={productOpen} title="Product" confirmEnabled={!!p.name.trim()} onconfirm={saveProduct}>
  <input class="field" placeholder="Product name" aria-label="Product name" bind:value={p.name} dir="auto" />
  <input class="field" placeholder="Brand (optional)" aria-label="Brand" bind:value={p.brand} dir="auto" />
  <textarea class="field" rows="2" placeholder="Notes (optional)" aria-label="Notes" bind:value={p.details} dir="auto"></textarea>
  <span class="field-label">When</span>
  <div class="chips">
    {#each TIMES_OF_USE as [emoji, label]}<button type="button" class={["chip", { selected: p.timeOfUseEmoji === emoji }]} onclick={() => (p.timeOfUseEmoji = emoji)}>{emoji} {label}</button>{/each}
  </div>
  <span class="field-label">How often</span>
  <div class="chips">
    {#each FREQUENCIES as fr}<button type="button" class={["chip", { selected: p.frequency === fr }]} onclick={() => (p.frequency = fr)}>{fr}</button>{/each}
  </div>
</Dialog>

<Dialog bind:open={deleteOpen} title="Delete “{toDelete?.name}”?" confirmText="Delete" destructive onconfirm={async () => { if (toDelete) await del(toDelete); }}>
  <p>The routine and today's ticks for it are removed. Past days keep their history.</p>
</Dialog>

<style>
  .routine + .routine {
    margin-top: 10px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .check {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    cursor: pointer;
  }
  .rname {
    font-weight: 600;
  }
  .done {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .step {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    margin-left: 30px;
    cursor: pointer;
  }
  .emoji {
    font-size: 0.85rem;
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
    min-height: 48px;
  }
  .section {
    font-weight: 600;
    color: var(--primary);
  }
  .plist {
    border-radius: 12px;
    background: color-mix(in srgb, var(--surface-variant) 40%, transparent);
    padding: 4px;
  }
  .pad {
    padding: 8px;
  }
  .entry {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
  }
  .entry:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .up :global(svg) {
    transform: rotate(180deg);
  }
  .block {
    display: block;
  }
  .suggest {
    display: flex;
    flex-direction: column;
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
  .suggest .new {
    color: var(--primary);
    font-weight: 600;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
</style>
