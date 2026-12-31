<script lang="ts">
  import UiIcon from "../ui/UiIcon.svelte";
  import { fromWeight, showHeight, showWeight, toWeight, weightUnit, imperial, fromLength, toLength, lengthUnit } from "$lib/units";
  import { rightClick } from "../ui/rightClick.svelte";
  // Body & Goals: profile, phase progress, energy and daily targets (with calorie cycling), weight log.
  import { ACTIVITIES, activityFactor, baseTargets, setTargetsByHand, targetsByHand, bio, cyclingDay, setCyclingDay, trainedOn, bmiLabel, bmrOf, DIETS, GOALS, logWeight, profileSet, removeTodayWeight, restoreWeight, saveBio } from "../data/body";
  import { amount, fmtWeight, whole } from "../data/workouts";
  import { clock, dateIdOf, parseDateId } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const b = $derived(bio());
  const phaseWeeks = $derived(prefs.int("bio_phase_weeks", 12));
  const phaseStart = $derived(prefs.int("bio_phase_start", 0));
  const startWeight = $derived(prefs.values["bio_phase_start_weight"] ? prefs.int("bio_phase_start_weight") : null);
  // Hand-typed targets are shown exactly as typed, so cycling only changes targets worked out from the body
  const cycling = $derived(prefs.bool("bio_calorie_cycling") && !targetsByHand());
  const target = $derived(baseTargets());
  const logged = $derived(health.record.weightLogKg);
  const bmr = $derived(bmrOf(b));
  const bmi = $derived(b.weight / ((b.height / 100) * (b.height / 100)));
  const phase = $derived.by(() => {
    const start = phaseStart ? dateIdOf(new Date(phaseStart)) : clock.today;
    const days = Math.max(0, Math.round((parseDateId(clock.today).getTime() - parseDateId(start).getTime()) / 86_400_000));
    const total = Math.max(1, phaseWeeks * 7);
    return { days, total, finished: days >= total, week: Math.min(phaseWeeks, Math.floor(days / 7) + 1) };
  });
  // Cycling moves 10 % of calories between days through carbs only, so the macros still add up
  // A day with a workout is a training day, unless switched by hand (data may still be loading at first)
  // Picking Train or Rest by hand counts for today on every page
  const cyclingTab = $derived(cyclingDay(clock.today, trainedOn(health.exercises, clock.today)));
  const shift = $derived(cycling ? Math.round(target.calories * 0.1) * (cyclingTab === "Train" ? 1 : -1) : 0);

  // ---- Targets typed by hand
  let targetsOpen = $state(false);
  let byHand = $state(false);
  let tf = $state({ calories: "", protein: "", carbs: "", fats: "" });
  function openTargets() {
    byHand = targetsByHand();
    tf = { calories: String(target.calories), protein: String(target.protein), carbs: String(target.carbs), fats: String(target.fats) };
    targetsOpen = true;
  }
  const targetsValid = $derived(
    ((c) => c !== null && c >= 800 && c <= 10000)(amount(tf.calories)) && [tf.protein, tf.carbs, tf.fats].every((g) => ((v) => v !== null && v <= 1000)(amount(g))),
  );
  async function saveTargetsEdit() {
    await setTargetsByHand(byHand ? { calories: amount(tf.calories)!, protein: amount(tf.protein)!, carbs: amount(tf.carbs)!, fats: amount(tf.fats)! } : null);
    targetsOpen = false;
    snackbar.show(byHand ? "Targets saved" : "Targets follow your profile again");
  }

  // ---- Weight dialog
  let weightOpen = $state(false);
  let weightText = $state("");
  const weightValue = $derived(((v) => (v !== null && v >= 30 && v <= 300 ? v : null))(((t) => (t === null ? null : fromWeight(t)))(amount(weightText))));
  function openWeight() {
    weightText = fmtWeight(Math.round(toWeight(logged > 0 ? logged : b.weight) * 10) / 10);
    weightOpen = true;
  }
  function nudge(by: number) {
    const v = toWeight(weightValue ?? b.weight) + by;
    weightText = fmtWeight(Math.round(v * 10) / 10);
  }
  async function saveWeight() {
    if (weightValue === null) return;
    await logWeight(Math.round(weightValue * 10) / 10);
    weightOpen = false;
  }
  async function removeWeight() {
    const kg = logged;
    const day = clock.today;
    await removeTodayWeight();
    snackbar.undo("Removed today's weight", () => restoreWeight(kg, day));
  }

  // ---- Profile dialog
  let editOpen = $state(false);
  let f = $state({ weight: "", height: "", age: "", fat: "", weeks: "", gender: "Male", activity: "Moderate", goal: "Maintain", diet: "Balanced", cycling: false });
  function openEdit() {
    f = {
      weight: fmtWeight(Math.round(toWeight(b.weight) * 10) / 10), height: imperial() ? String(Math.round(b.height / 2.54)) : String(b.height), age: String(b.age), fat: b.bodyFat > 0 ? fmtWeight(b.bodyFat) : "",
      weeks: String(phaseWeeks), gender: b.gender, activity: b.activity, goal: b.goal, diet: b.diet, cycling,
    };
    editOpen = true;
  }
  const checked = $derived({
    weight: ((v) => (v !== null && v >= 30 && v <= 300 ? v : null))(((t) => (t === null ? null : fromWeight(t)))(amount(f.weight))),
    height: imperial() ? ((i) => (i === null ? null : Math.round(i * 2.54)))(whole(f.height, 40, 98)) : whole(f.height, 100, 250),
    age: whole(f.age, 10, 100),
    fat: ((v) => (v !== null && v <= 60 ? v : null))(amount(f.fat)),
    weeks: whole(f.weeks, 1, 104),
  });
  const errors = $derived(
    [
      checked.weight === null && `Weight: ${showWeight(30)}–${showWeight(300)}`,
      checked.height === null && (imperial() ? "Height: 40–98 inches" : "Height: 100–250 cm"),
      checked.age === null && "Age: 10–100",
      checked.fat === null && "Body fat: 0–60 %",
      checked.weeks === null && "Phase length: 1–104 weeks",
    ].filter(Boolean) as string[],
  );
  const restartsPhase = $derived(checked.weeks !== null && (checked.weeks !== phaseWeeks || (profileSet() && f.goal !== b.goal)));
  async function saveEdit() {
    if (errors.length) return;
    await saveBio(
      { weight: checked.weight!, height: checked.height!, age: checked.age!, gender: f.gender, activity: f.activity, goal: f.goal, bodyFat: checked.fat!, diet: f.diet },
      checked.weeks!, f.cycling,
    );
    editOpen = false;
    snackbar.show("Profile saved · targets updated");
  }
  let infoOpen = $state(false);
</script>

<Card title="Body & Goals">
  {#snippet action()}
    <button class="btn tonal" onclick={openEdit}>Edit</button>
  {/snippet}
  {#if !profileSet()}
    <p class="muted">Set up your profile to get calorie and macro targets.</p>
    <button class="btn text pad0" onclick={openEdit}>Set up my profile</button>
    <button class="btn text pad0" onclick={openTargets}>or type my own targets</button>
  {:else}
    <div class="row">
      <span class="goal spacer">{b.goal}</span>
      <span class="small muted">{phase.finished ? "Phase complete" : `Week ${phase.week} of ${phaseWeeks}`}</span>
    </div>
    <div class="progress phase" aria-hidden="true"><span style:width="{Math.min(100, (phase.days / phase.total) * 100)}%"></span></div>
    {#if phase.finished}<p class="small muted">Set a new phase length or goal in Edit to start the next one.</p>{/if}
    <div class="row stats">
      <span class="spacer big">{showWeight(b.weight)} · {showHeight(b.height)} · {b.age} yrs</span>
      <span class="bmi" style:color={bmiLabel(bmi)[1]}>BMI {bmi.toFixed(1)} · {bmiLabel(bmi)[0]}</span>
    </div>

    {#if logged > 0}
      <div class="today-weight" {@attach rightClick(() => [
        { label: "Edit", run: openWeight },
        { label: "Remove", danger: true, run: removeWeight },
      ], "Weight options")}>
        <div class="spacer">
          <b>Today {showWeight(logged)}</b>
          {#if startWeight}
            {@const diff = Math.round((logged - startWeight) * 10) / 10}
            <span class="small">{diff === 0 ? "Same as the start of this phase" : `${diff > 0 ? "+" : "−"}${showWeight(Math.abs(diff))} since the start of this phase`}</span>
          {/if}
        </div>
        <button class="icon-btn" aria-label="Remove today's weight" onclick={removeWeight}><Icon name="close" /></button>
      </div>
    {:else}
      <button class="btn tonal full" onclick={openWeight}>Log today's weight</button>
    {/if}

    <div class="row targets-head">
      <span class="spacer"><b>Daily targets</b></span>
      {#if cycling}
        <div class="seg" role="radiogroup" aria-label="Day type">
          {#each ["Train", "Rest"] as t}
            <button role="radio" aria-checked={cyclingTab === t} class={{ on: cyclingTab === t }} onclick={() => setCyclingDay(clock.today, t as "Train" | "Rest")}>{t} day</button>
          {/each}
        </div>
      {/if}
    </div>
    <div class="badges">
      <div><UiIcon name="fire" size={22} /><b>{target.calories + shift}</b><span class="small muted">kcal</span></div>
      <div><UiIcon name="food-steak" size={22} /><b>{target.protein}g</b><span class="small muted">Protein</span></div>
      <div><UiIcon name="bread-slice-outline" size={22} /><b>{Math.max(0, target.carbs + Math.trunc(shift / 4))}g</b><span class="small muted">Carbs</span></div>
      <div><UiIcon name="oil" size={22} /><b>{target.fats}g</b><span class="small muted">Fats</span></div>
    </div>
    <button class="btn text pad0 small" onclick={openTargets}>{targetsByHand() ? "Targets set by hand · change" : "Type my own targets"}</button>
    <button class="energy small muted" onclick={() => (infoOpen = true)}>
      Resting {Math.round(bmr)} kcal · whole day {Math.round(bmr * activityFactor(b.activity))} kcal ⓘ
    </button>
  {/if}
</Card>

<Dialog bind:open={targetsOpen} title="Daily targets" confirmEnabled={!byHand || targetsValid} onconfirm={saveTargetsEdit}>
  <div class="seg wide" role="radiogroup" aria-label="Targets from">
    <button type="button" role="radio" aria-checked={!byHand} class={{ on: !byHand }} onclick={() => (byHand = false)}>From my body</button>
    <button type="button" role="radio" aria-checked={byHand} class={{ on: byHand }} onclick={() => (byHand = true)}>Set by hand</button>
  </div>
  {#if byHand}
    <p class="small muted">Your coach's or plan's numbers, used exactly as typed every day. Weigh-ins, profile changes and calorie cycling won't change them.</p>
    {#each [["calories", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fats", "Fat (g)"]] as [k, label]}
      <label class="field-label" for="tg-{k}">{label}</label>
      <input id="tg-{k}" class="field" inputmode="decimal" bind:value={tf[k as keyof typeof tf]} />
    {/each}
    {#if !targetsValid}<p class="error-text">Calories 800–10,000 and grams 0–1,000</p>{/if}
  {:else}
    <p class="small muted">{profileSet() ? "Worked out from your profile, and updated when your weight changes." : "Set up your profile to get targets worked out for you."}</p>
  {/if}
</Dialog>

<Dialog bind:open={weightOpen} title="Log today's weight" confirmEnabled={weightValue !== null} onconfirm={saveWeight}>
  <div class="row">
    <input class="field" inputmode="decimal" bind:value={weightText} aria-label="Weight in {weightUnit()}" />
    <span>{weightUnit()}</span>
  </div>
  {#if weightValue === null}<p class="error-text">Between {showWeight(30)} and {showWeight(300)}</p>{/if}
  <div class="row nudges">
    {#each [-1, -0.1, 0.1, 1] as by}
      <button type="button" class="chip" onclick={() => nudge(by)}>{by > 0 ? "+" : "−"}{fmtWeight(Math.abs(by))}</button>
    {/each}
  </div>
  <p class="muted small">Your profile weight and daily targets follow today's weight.</p>
</Dialog>

<Dialog bind:open={editOpen} title="Body & Goals" width={540} confirmEnabled={!errors.length} onconfirm={saveEdit}>
  <div class="grid3">
    <div><label class="field-label" for="b-w">Weight ({weightUnit()})</label><input id="b-w" class="field" inputmode="decimal" bind:value={f.weight} /></div>
    <div><label class="field-label" for="b-h">Height ({imperial() ? "inches" : "cm"})</label><input id="b-h" class="field" inputmode="numeric" bind:value={f.height} /></div>
    <div><label class="field-label" for="b-a">Age</label><input id="b-a" class="field" inputmode="numeric" bind:value={f.age} /></div>
  </div>
  <div class="grid2">
    <div><label class="field-label" for="b-f">Body fat (optional, %)</label><input id="b-f" class="field" inputmode="decimal" bind:value={f.fat} /></div>
    <div><label class="field-label" for="b-p">Phase length (weeks)</label><input id="b-p" class="field" inputmode="numeric" bind:value={f.weeks} /></div>
  </div>
  {#if errors.length}<p class="error-text">{errors[0]}</p>{/if}
  <span class="field-label">Sex</span>
  <div class="chips">
    {#each ["Male", "Female"] as g}<button type="button" class={["chip", { selected: f.gender === g }]} onclick={() => (f.gender = g)}>{g}</button>{/each}
  </div>
  <label class="field-label" for="b-act">Activity</label>
  <select id="b-act" class="field" bind:value={f.activity}>
    {#each ACTIVITIES as a}<option value={a}>{a}</option>{/each}
  </select>
  <span class="field-label">Goal</span>
  <div class="chips">
    {#each GOALS as g}<button type="button" class={["chip", { selected: f.goal === g }]} onclick={() => (f.goal = g)}>{g}</button>{/each}
  </div>
  <span class="field-label">Diet split</span>
  <div class="chips">
    {#each DIETS as d}<button type="button" class={["chip", { selected: f.diet === d }]} onclick={() => (f.diet = d)}>{d}</button>{/each}
  </div>
  <label class="row toggle">
    <input type="checkbox" bind:checked={f.cycling} />
    <span>Calorie cycling<span class="muted small block">More carbs on training days, fewer on rest days</span></span>
  </label>
  {#if restartsPhase}<p class="small" style:color="var(--primary)">Saving starts a new phase from today.</p>{/if}
</Dialog>

<Dialog bind:open={infoOpen} title="How targets are worked out" confirmText="Got it" dismissText="Close" onconfirm={() => { infoOpen = false; }}>
  <p><b style:color="var(--primary)">BMR (resting)</b><br />Calories your body uses at rest: Mifflin-St Jeor, or Katch-McArdle when body fat is set.</p>
  <p><b style:color="var(--primary)">TDEE (whole day)</b><br />BMR times your activity level. Your goal then adds or removes calories, and the diet split shares them between protein, carbs and fats.</p>
</Dialog>

<style>
  .pad0 {
    padding-left: 0;
  }
  .goal {
    font-weight: 600;
  }
  .phase {
    margin: 6px 0 12px;
  }
  .stats {
    margin-bottom: 12px;
  }
  .big {
    font-weight: 500;
  }
  .bmi {
    font-size: 0.8rem;
    font-weight: 700;
  }
  .today-weight {
    display: flex;
    align-items: center;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--primary-container);
    color: var(--on-primary-container);
  }
  .today-weight .spacer {
    display: flex;
    flex-direction: column;
  }
  .full {
    width: 100%;
  }
  .targets-head {
    margin: 16px 0 8px;
  }
  .seg {
    display: flex;
    border: 1px solid var(--outline);
    border-radius: 16px;
    overflow: hidden;
  }
  .seg button {
    border: none;
    background: transparent;
    padding: 4px 12px;
    font-size: 0.85rem;
  }
  .seg button.on {
    background: var(--primary);
    color: var(--on-primary);
  }
  /* The targets dialog: two equal halves across the whole row */
  .seg.wide {
    margin-bottom: 10px;
  }
  .seg.wide button {
    flex: 1;
    min-height: 38px;
    font-size: 0.95rem;
    color: var(--on-surface);
  }
  .seg.wide button + button {
    border-inline-start: 1px solid var(--outline);
  }
  .seg.wide button.on {
    color: var(--on-primary);
    font-weight: 600;
  }
  .badges {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    text-align: center;
  }
  .badges div {
    display: flex;
    flex-direction: column;
    padding: 8px 4px;
    border-radius: 14px;
    background: var(--surface-container-high);
  }
  .energy {
    margin-top: 10px;
    border: none;
    background: transparent;
    padding: 0;
    text-align: start;
  }
  .grid3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .nudges {
    gap: 8px;
  }
  .toggle {
    cursor: pointer;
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
