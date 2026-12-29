<script lang="ts">
  import { containerGlyph } from "../ui/emojiIcons";
  import Glyph from "../ui/Glyph.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  // Hydration on Health: goal (manual or from weight), container tiles, big log button, today's logs.
  import { clock, formatClock } from "../dates.svelte";
  import {
    autoWaterGoal, chooseContainer, CONTAINER_ICONS, containers, effectiveMl, logContainer, removeWaterLog, restoreWaterLog,
    saveContainers, saveWaterGoal, goalFollowsWeight, selectedContainer, type WaterContainer, type WaterLog,
  } from "../data/hydration";
  import { decodeList } from "../data/live.svelte";
  import { amount, fmtWeight, whole } from "../data/workouts";
  import { prefs } from "../prefs.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const goal = $derived(prefs.int("water_daily_goal", 3000));
  const intake = $derived(health.record.waterIntakeMl);
  const list = $derived(containers());
  const selected = $derived(selectedContainer());
  const logs = $derived(decodeList<WaterLog>(health.record.waterLogsJson).sort((a, b) => b.timestamp - a.timestamp));

  async function remove(log: WaterLog) {
    const day = clock.today;
    await removeWaterLog(log.id);
    snackbar.undo(`Removed ${log.containerName}`, () => restoreWaterLog(log, day));
  }

  // ---- Goal dialog
  let goalOpen = $state(false);
  let auto = $state(true);
  let goalText = $state("");
  const manual = $derived(whole(goalText, 500, 10_000));
  function openGoal() {
    auto = goalFollowsWeight();
    goalText = String(goal);
    goalOpen = true;
  }

  // ---- Containers dialog (changes kept until Save)
  let setupOpen = $state(false);
  let draft = $state<WaterContainer[]>([]);
  let editorOpen = $state(false);
  let editing = $state<WaterContainer | null>(null);
  let e = $state({ name: "", icon: "LocalDrink", volume: "", factor: "1" });
  const vol = $derived(whole(e.volume, 10, 5000));
  const fac = $derived(((v) => (v !== null && v > 0 && v <= 2 ? v : null))(amount(e.factor)));
  function editContainer(c: WaterContainer | null) {
    editing = c;
    e = c ? { name: c.name, icon: c.iconEmoji, volume: String(c.volumeMl), factor: fmtWeight(c.hydrationFactor) } : { name: "", icon: "LocalDrink", volume: "", factor: "1" };
    editorOpen = true;
  }
  function doneContainer() {
    if (!e.name.trim() || vol === null || fac === null) return;
    const c: WaterContainer = { id: editing?.id ?? crypto.randomUUID(), name: e.name.trim(), iconEmoji: e.icon, volumeMl: vol, hydrationFactor: fac };
    draft = editing ? draft.map((x) => (x.id === c.id ? c : x)) : [...draft, c];
    editorOpen = false;
  }
</script>

<Card title="Hydration">
  {#snippet action()}
    <button class="icon-btn" style:color="var(--primary)" aria-label="Edit daily goal" title="Edit daily goal" onclick={openGoal}><Icon name="edit" /></button>
  {/snippet}
  <div class="row">
    <b class="spacer amount">{intake} ml</b>
    <span class="small">Goal: {goal} ml</span>
  </div>
  <div class="water" aria-hidden="true"><span style:width="{Math.min(100, (intake / Math.max(1, goal)) * 100)}%"></span></div>
  <div class="row setup">
    <span class="small spacer">Hydration Quick-Add</span>
    <button
      class="btn text"
      onclick={() => {
        draft = containers().map((c) => ({ ...c }));
        setupOpen = true;
      }}>Edit Setup</button>
  </div>
  <div class="tiles" role="radiogroup" aria-label="Container">
    {#each list as c (c.id)}
      <button role="radio" aria-checked={c.id === selected?.id} class={["tile", { on: c.id === selected?.id }]} onclick={() => chooseContainer(c)}
        {@attach rightClick(() => [
          { label: `Log ${effectiveMl(c)}ml`, run: () => logContainer(c) },
          { label: "Edit containers…", run: () => { draft = containers().map((x) => ({ ...x })); setupOpen = true; } },
        ], `${c.name} options`)}>
        <b>{effectiveMl(c)}ml</b>
        <span class="small">{c.name}{c.hydrationFactor !== 1 ? ` ×${fmtWeight(c.hydrationFactor)}` : ""}</span>
      </button>
    {/each}
  </div>
  <button class="btn big" disabled={!selected} onclick={() => selected && logContainer(selected)}>
    <Icon name="add" />{selected ? `Log ${effectiveMl(selected)}ml` : "Add a container in Edit Setup"}
  </button>
  {#if logs.length}
    <p class="small logs-title">Today's Logs</p>
    {#each logs as l (l.id)}
      <div class="row log" {@attach rightClick(() => [{ label: "Remove", danger: true, run: () => remove(l) }], `${l.containerName} options`)}>
        <span aria-hidden="true"><Glyph value={containerGlyph(l.emoji)} size={18} /></span>
        <span class="spacer"><b>{l.containerName}</b><span class="small muted block">{formatClock(l.timestamp)}</span></span>
        <span class="plus">+{effectiveMl(l)} ml{l.hydrationFactor !== 1 ? ` (${l.amountMl} × ${fmtWeight(l.hydrationFactor)})` : ""}</span>
        <button class="icon-btn" aria-label="Remove {l.containerName} at {formatClock(l.timestamp)}" onclick={() => remove(l)}><Icon name="close" size={20} /></button>
      </div>
    {/each}
  {/if}
</Card>

<Dialog
  bind:open={goalOpen}
  title="Daily water goal"
  confirmEnabled={auto || manual !== null}
  onconfirm={async () => {
    await saveWaterGoal(manual ?? goal, auto);
    goalOpen = false;
  }}>
  <label class="switch-row">
    <span>From my weight<span class="small muted block">{fmtWeight(prefs.int("bio_weight", 70))} kg × 35 ml = {autoWaterGoal(prefs.int("bio_weight", 70)).toLocaleString()} ml</span></span>
    <input type="checkbox" bind:checked={auto} />
  </label>
  {#if !auto}
    <label class="field-label" for="w-goal">Daily goal (ml)</label>
    <input id="w-goal" class="field" inputmode="numeric" bind:value={goalText} />
    {#if manual === null}<p class="error-text">Between 500 and 10,000 ml</p>{/if}
  {/if}
</Dialog>

<Dialog
  bind:open={setupOpen}
  title="Containers"
  onconfirm={async () => {
    await saveContainers(draft);
    setupOpen = false;
  }}>
  {#each draft as c (c.id)}
    <div class="row" {@attach rightClick(() => [
      { label: "Edit", run: () => editContainer(c) },
      { label: "Remove", danger: true, run: () => (draft = draft.filter((x) => x.id !== c.id)) },
    ], `${c.name} options`)}>
      <button type="button" class="entry" onclick={() => editContainer(c)}>
        <span aria-hidden="true"><Glyph value={containerGlyph(c.iconEmoji)} size={18} /></span>
        <span><b>{c.name}</b><span class="small muted block">{c.volumeMl} ml{c.hydrationFactor !== 1 ? ` × ${fmtWeight(c.hydrationFactor)} = ${effectiveMl(c)} ml counted` : ""}</span></span>
      </button>
      <button type="button" class="icon-btn" style:color="var(--error)" aria-label="Remove {c.name}" onclick={() => (draft = draft.filter((x) => x.id !== c.id))}><Icon name="delete" /></button>
    </div>
  {:else}
    <p class="small muted">No containers yet.</p>
  {/each}
  <button type="button" class="btn text" onclick={() => editContainer(null)}>+ Add container</button>
</Dialog>

<Dialog bind:open={editorOpen} title={editing ? "Edit container" : "New container"} confirmText="Done" confirmEnabled={!!e.name.trim() && vol !== null && fac !== null} onconfirm={doneContainer}>
  <input class="field" placeholder="Name (e.g. Glass)" bind:value={e.name} aria-label="Name" dir="auto" />
  <span class="field-label">Icon</span>
  <div class="icons" role="radiogroup" aria-label="Icon">
    {#each CONTAINER_ICONS as [key, , label]}
      <button type="button" role="radio" aria-checked={e.icon === key} aria-label={label} class={{ on: e.icon === key }} onclick={() => (e.icon = key)}><Glyph value={containerGlyph(key)} size={22} /></button>
    {/each}
  </div>
  <div class="two">
    <div><label class="field-label" for="c-vol">Volume (ml)</label><input id="c-vol" class="field" inputmode="numeric" bind:value={e.volume} /></div>
    <div><label class="field-label" for="c-fac">Counts as (×)</label><input id="c-fac" class="field" inputmode="decimal" bind:value={e.factor} /></div>
  </div>
  <p class="small muted">"Counts as" is how much of the drink counts as water, e.g. 0.8 for coffee.</p>
</Dialog>

<style>
  .amount {
    color: var(--primary);
  }
  .water {
    height: 14px;
    margin-top: 8px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--primary) 20%, transparent);
    overflow: hidden;
  }
  .water span {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, var(--primary), color-mix(in srgb, var(--primary) 60%, transparent), var(--primary));
    transition: width 0.6s ease;
  }
  .setup {
    margin-top: 12px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 14px 4px;
    border: none;
    border-radius: 12px;
    background: var(--surface-variant);
    color: var(--on-surface);
  }
  .tile.on {
    background: var(--primary);
    color: var(--on-primary);
  }
  .big {
    width: 100%;
    margin-top: 12px;
    min-height: 46px;
  }
  .logs-title {
    margin: 18px 0 6px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--surface-variant);
  }
  .log {
    min-height: 44px;
  }
  .plus {
    color: var(--primary);
  }
  .block {
    display: block;
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
    min-height: 48px;
  }
  .switch-row input {
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
  .entry {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .entry:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .icons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .icons button {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--surface-variant);
    font-size: 1.2rem;
  }
  .icons button.on {
    background: var(--primary);
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
