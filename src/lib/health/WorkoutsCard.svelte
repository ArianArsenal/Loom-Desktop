<script lang="ts">
  // Today's workout: grouped by routine run, rest timer, PR celebrations, trophy room.
  import {
    deleteExercise, restoreExercises, setsOf, TIERS, toggleCompletion, updateExercise, updateSets,
    type Celebration, type Exercise, type SetLog,
  } from "../data/workouts";
  import { remove } from "../data/live.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import ExerciseRow from "./ExerciseRow.svelte";
  import LogWorkoutDialog from "./LogWorkoutDialog.svelte";
  import Medal from "./Medal.svelte";
  import TrophyRoom from "./TrophyRoom.svelte";
  import { health } from "./healthData.svelte";
  import { REST_CHOICES, rest } from "./rest.svelte";

  let logOpen = $state(false);
  let logTab = $state<"exercise" | "routine">("exercise");
  let routineToOpen = $state<string | null>(null);
  let trophies = $state(false);
  let tierUp = $state<Celebration | null>(null);
  let tierUpOpen = $state(false);
  let editing = $state<Exercise | null>(null);
  let editOpen = $state(false);
  let editName = $state("");
  let editTimed = $state(false);
  let removeSession = $state<{ name: string; list: Exercise[] } | null>(null);
  let removeOpen = $state(false);

  const openSets = $derived(new Map(health.today.map((e) => [e.id, setsOf(e).filter((s) => !s.done).length])));
  const openTotal = $derived([...openSets.values()].reduce((a, b) => a + b, 0));
  const sessions = $derived.by(() => {
    const groups = new Map<string, { key: string; name: string | null; list: Exercise[] }>();
    for (const e of health.today) {
      const key = e.sessionId ?? (e.presetName ? `routine:${e.presetName}` : "single");
      if (!groups.has(key)) groups.set(key, { key, name: e.presetName || null, list: [] });
      groups.get(key)!.list.push(e);
    }
    return [...groups.values()].sort((a, b) => Math.min(...a.list.map((e) => e.id)) - Math.min(...b.list.map((e) => e.id)));
  });

  function celebrate(c: Celebration | null) {
    if (!c) return;
    snackbar.show(`🏅 New PR · ${c.exercise}: ${c.record}`);
    if (c.newTier !== null) {
      tierUp = c;
      tierUpOpen = true;
    }
  }
  const update = async (e: Exercise, sets: SetLog[]) => {
    const c = await updateSets(e, sets);
    celebrate(c);
    return c;
  };
  async function del(e: Exercise) {
    await deleteExercise(e);
    snackbar.undo(`Removed ${e.exerciseName}`, () => restoreExercises([e]));
  }
  async function removeToday() {
    const s = removeSession!;
    removeOpen = false;
    for (const e of s.list) await remove("exercises", { id: e.id });
    snackbar.undo(`Removed ${s.list.length} exercises`, () => restoreExercises(s.list));
  }
  function openLog(tab: "exercise" | "routine", routine: string | null = null) {
    logTab = tab;
    routineToOpen = routine;
    logOpen = true;
  }
  function edit(e: Exercise) {
    editing = e;
    editName = e.exerciseName;
    editTimed = e.isTimeBased;
    editOpen = true;
  }
</script>

<Card title="Workouts">
  {#snippet action()}
    <button class="icon-btn" style:color="var(--primary)" aria-label="Achievements" title="Achievements" onclick={() => (trophies = true)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"
        ><path
          d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5.01 5.01 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5.01 5.01 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z" /></svg>
    </button>
    <button class="btn" onclick={() => openLog("exercise")}>+ Log</button>
  {/snippet}

  {#if health.today.length === 0}
    <p class="muted">No exercises logged today.</p>
    {#if health.presets.length}<button class="btn text start" onclick={() => openLog("routine")}>Start a routine</button>{/if}
  {:else}
    <div class={["rest", { running: rest.running, finished: rest.finished }]} aria-live="polite">
      {#if rest.running}
        <span class="clock">Rest {Math.floor(rest.left / 60)}:{String(rest.left % 60).padStart(2, "0")}</span>
        <div class="progress spacer" aria-hidden="true"><span style:width="{(rest.left / rest.seconds) * 100}%"></span></div>
        <button class="btn text" onclick={() => rest.stop()}>Skip</button>
      {:else if rest.finished}
        <span class="clock">Rest over · next set</span>
      {:else}
        <label class="row small muted">
          Rest after each set
          <select class="rest-pick" value={rest.seconds} onchange={(e) => rest.choose(Number(e.currentTarget.value))} aria-label="Rest length">
            {#each REST_CHOICES as s}<option value={s}>{s} s</option>{/each}
          </select>
        </label>
        <span class="spacer"></span>
        <button class="btn text" onclick={() => rest.start()}>Start rest now</button>
      {/if}
    </div>
    {#each sessions as s (s.key)}
      <div class="session-head" data-menu-row>
        <span class="session-name">{s.name ?? "Single exercises"}</span>
        <span class="muted small">{s.list.filter((e) => e.isCompleted).length}/{s.list.length}</span>
        {#if s.name}
          <Menu label="Options for {s.name}">
            {#snippet items(close)}
              <button
                onclick={() => {
                  close();
                  openLog("routine", s.name);
                }}>Edit routine</button>
              <button
                class="danger"
                onclick={() => {
                  close();
                  removeSession = { name: s.name!, list: s.list };
                  removeOpen = true;
                }}>Remove today's logs</button>
            {/snippet}
          </Menu>
        {/if}
      </div>
      {#each s.list as e (e.id)}
        <ExerciseRow
          exercise={e}
          otherSetsLeft={openTotal - (openSets.get(e.id) ?? 0)}
          onupdate={(sets) => update(e, sets)}
          ontoggle={async () => celebrate(await toggleCompletion(e))}
          onedit={() => edit(e)}
          ondelete={() => del(e)} />
      {/each}
    {/each}
  {/if}
</Card>

<LogWorkoutDialog bind:open={logOpen} bind:tab={logTab} routineName={routineToOpen} />
<TrophyRoom bind:open={trophies} />

<Dialog bind:open={tierUpOpen} title="{tierUp && tierUp.newTier !== null ? TIERS[tierUp.newTier].label : ''} unlocked!" confirmText="Nice" dismissText="Close" onconfirm={() => { tierUpOpen = false; }}>
  {#if tierUp && tierUp.newTier !== null}
    <div class="tier-up">
      <Medal tier={tierUp.newTier} size={96} />
      <p><b>{tierUp.exercise}</b> · {tierUp.record}</p>
    </div>
  {/if}
</Dialog>

<Dialog
  bind:open={editOpen}
  title="Edit exercise"
  confirmEnabled={!!editName.trim()}
  onconfirm={async () => {
    if (editing) await updateExercise({ ...editing, exerciseName: editName, isTimeBased: editTimed });
    editOpen = false;
  }}>
  <input class="field" bind:value={editName} aria-label="Name" dir="auto" />
  <label class="row"><input type="checkbox" bind:checked={editTimed} /> Timed (e.g. plank)</label>
  <p class="muted small">Change reps, weights and sets by opening the exercise in the card.</p>
</Dialog>

<Dialog bind:open={removeOpen} title="Remove today's {removeSession?.name ?? 'exercises'}?" confirmText="Remove" destructive onconfirm={removeToday}>
  <p>Removes the {removeSession?.list.length} exercises logged from this routine today. The routine itself stays.</p>
</Dialog>

<style>
  .start {
    padding-left: 0;
  }
  .rest {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 10px;
    border-radius: 12px;
    background: var(--surface-container-high);
    transition: background 0.3s;
  }
  .rest.running {
    background: var(--secondary-container);
  }
  .rest.finished {
    background: var(--primary);
    color: var(--on-primary);
  }
  .clock {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .rest-pick {
    border: 1px solid var(--outline-variant);
    border-radius: 8px;
    background: transparent;
    padding: 2px 4px;
  }
  .session-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--outline-variant);
  }
  .session-name {
    flex: 1;
    font-weight: 600;
    color: var(--primary);
  }
  .tier-up {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
    animation: pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1);
  }
  @keyframes pop {
    from {
      transform: scale(0.4);
      opacity: 0;
    }
  }
  input[type="checkbox"] {
    accent-color: var(--primary);
  }
</style>
