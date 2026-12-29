<script lang="ts">
  import UiIcon from "../ui/UiIcon.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  // Fasting: start, ring with elapsed time and goal, change start time, goal choices, end (saved)
  // or discard, recent fasts with Undo, and the fasting streak.
  import { remove, save } from "../data/live.svelte";
  import { fastingStreak, formatDuration, reachedGoal, type FastingSession } from "../data/trends";
  import { whole } from "../data/workouts";
  import { clock, formatClock } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";

  const GOALS = [12, 14, 16, 18, 20, 23];
  const goalLabel = (h: number) => (h === 23 ? "OMAD" : `${h}:${24 - h}`);

  const fasting = $derived(prefs.bool("is_fasting"));
  const start = $derived(prefs.int("fasting_start_time", 0));
  const goal = $derived(prefs.int("fasting_goal_hours", 16));
  const streak = $derived(fastingStreak(health.fasts, clock.today));

  // A one-second tick only while a fast runs and the window is visible
  let now = $state(Date.now());
  $effect(() => {
    if (!fasting) return;
    const tick = () => (now = Date.now());
    tick();
    const t = setInterval(() => document.visibilityState === "visible" && tick(), 1000);
    return () => clearInterval(t);
  });
  const elapsed = $derived(fasting ? Math.max(0, now - start) : 0);
  const goalMs = $derived(goal * 3_600_000);
  const reached = $derived(fasting && elapsed >= goalMs);
  const C = 2 * Math.PI * 74;
  const hms = $derived(
    [Math.floor(elapsed / 3_600_000), Math.floor(elapsed / 60_000) % 60, Math.floor(elapsed / 1000) % 60].map((n) => String(n).padStart(2, "0")).join(":"),
  );
  // Rough stages of a fast (they differ from person to person)
  const ZONES: [number, string][] = [[0, "Digesting"], [4, "Blood sugar settling"], [12, "Fat burning starts"], [18, "Ketosis"], [24, "Deep ketosis"]];
  const zone = $derived(fasting ? ZONES.filter(([h]) => elapsed >= h * 3_600_000).at(-1)![1] : "");
  const status = $derived(!fasting ? "Not fasting" : reached ? `Goal reached · +${formatDuration(elapsed - goalMs)}` : `${formatDuration(goalMs - elapsed)} left`);

  const setState = async (on: boolean, startMs: number, hours: number) => {
    await prefs.set("is_fasting", "bool", on);
    await prefs.set("fasting_start_time", "long", startMs);
    await prefs.set("fasting_goal_hours", "int", hours);
  };
  /** Today: the time; this week: the weekday and time; older: the date ("Dec 24") and time */
  function startLabel(ms: number) {
    const d = new Date(ms);
    const same = d.toDateString() === new Date().toDateString();
    if (same) return formatClock(ms);
    const recent = Date.now() - ms < 6 * 86_400_000;
    return `${d.toLocaleDateString(undefined, recent ? { weekday: "short" } : { month: "short", day: "numeric" })} ${formatClock(ms)}`;
  }
  // ---- Editing a past fast (a wrong end time, a fast logged late)
  let editing = $state<FastingSession | null>(null);
  let editStart = $state("");
  let editEnd = $state("");
  function openFast(s: FastingSession) {
    editing = s;
    editStart = toLocal(s.startMillis);
    editEnd = toLocal(s.endMillis);
  }
  const editStartMs = $derived(editStart ? new Date(editStart).getTime() : NaN);
  const editEndMs = $derived(editEnd ? new Date(editEnd).getTime() : NaN);
  const editOk = $derived(editStartMs < editEndMs && editEndMs <= Date.now() + 60_000 && editEndMs - editStartMs <= 7 * 86_400_000);
  async function saveFast() {
    if (!editing || !editOk) return;
    const before = editing;
    await save("fasting_sessions", { ...before, startMillis: editStartMs, endMillis: editEndMs });
    editing = null;
    snackbar.undo("Fast changed", () => save("fasting_sessions", before));
  }

  let endOpen = $state(false);
  async function endFast() {
    const t = Date.now();
    if (start > 0 && start < t) await save("fasting_sessions", { id: 0, startMillis: start, endMillis: t, goalHours: goal });
    await setState(false, 0, goal);
    endOpen = false;
  }
  async function discard() {
    await setState(false, 0, goal);
    endOpen = false;
  }

  let startOpen = $state(false);
  let startText = $state("");
  const pad = (n: number) => String(n).padStart(2, "0");
  const toLocal = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const startValue = $derived(startText ? new Date(startText).getTime() : NaN);
  const startValid = $derived(Number.isFinite(startValue) && startValue <= Date.now() && startValue > Date.now() - 7 * 86_400_000);

  let customOpen = $state(false);
  let customText = $state("");
  const customHours = $derived(whole(customText, 1, 72));

  let showAll = $state(false);
  async function delFast(s: FastingSession) {
    await remove("fasting_sessions", { id: s.id });
    snackbar.undo("Removed fast", () => save("fasting_sessions", s));
  }
</script>

<Card title="Fasting">
  {#snippet action()}
    {#if !fasting}<button class="btn" onclick={() => setState(true, Date.now(), goal)}>Start</button>{/if}
  {/snippet}
  <div class="ring" aria-label={fasting ? `Fasting ${formatDuration(elapsed)}, ${status}` : "Not fasting"}>
    <svg width="170" height="170" viewBox="0 0 170 170" aria-hidden="true">
      <circle cx="85" cy="85" r="74" fill="none" stroke="var(--surface-container-highest)" stroke-width="12" />
      {#if elapsed > 0}
        <circle cx="85" cy="85" r="74" fill="none" stroke={reached ? "var(--tertiary)" : "var(--primary)"} stroke-width="12" stroke-linecap="round"
          stroke-dasharray="{Math.min(1, elapsed / goalMs) * C} {C}" transform="rotate(-90 85 85)" />
      {/if}
    </svg>
    <div class="center">
      <b class="hms">{hms}</b>
      <span class="small" style:color={reached ? "var(--tertiary)" : "var(--on-surface-variant)"}>{status}</span>
      {#if zone}<span class="small zone" title="Roughly; it differs from person to person">{zone}</span>{/if}
    </div>
  </div>
  {#if fasting}
    <div class="row">
      <span class="spacer">Started {startLabel(start)}</span>
      <button
        class="btn text"
        onclick={() => {
          startText = toLocal(start);
          startOpen = true;
        }}>Change</button>
    </div>
  {/if}
  <p class="small muted">Goal</p>
  <div class="chips">
    {#each GOALS as h}
      <button class={["chip", { selected: goal === h }]} onclick={() => setState(fasting, start, h)}>{goalLabel(h)}</button>
    {/each}
    <button
      class={["chip", { selected: !GOALS.includes(goal) }]}
      onclick={() => {
        customText = String(goal);
        customOpen = true;
      }}>{GOALS.includes(goal) ? "Custom" : `${goal} h`}</button>
  </div>
  {#if fasting}<button class="btn full" onclick={() => (endOpen = true)}>End fast</button>{/if}
  {#if streak.current > 0 || streak.best > 0}
    <p class="small muted streak">🔥 {streak.current} day{streak.current === 1 ? "" : "s"} streak · best {streak.best}</p>
  {/if}
  {#if health.fasts.length}
    <p class="recent">Recent fasts</p>
    {#each showAll ? health.fasts.slice(0, 10) : health.fasts.slice(0, 3) as s (s.id)}
      <div class="row fast" {@attach rightClick(() => [{ label: "Edit times", run: () => openFast(s) }, { label: "Remove", danger: true, run: () => delFast(s) }], "Fast options")}>
        <UiIcon name={reachedGoal(s) ? "check-circle" : "timer-sand"} size={20} />
        <button class="spacer fast-open" title="Edit the times" onclick={() => openFast(s)}>
          <b>{formatDuration(s.endMillis - s.startMillis)}</b>
          <span class="small muted block">{startLabel(s.startMillis)} → {formatClock(s.endMillis)} · goal {s.goalHours} h</span>
        </button>
        <button class="icon-btn" aria-label="Remove this fast" onclick={() => delFast(s)}><Icon name="close" size={20} /></button>
      </div>
    {/each}
    {#if health.fasts.length > 3}<button class="btn text" onclick={() => (showAll = !showAll)}>{showAll ? "Show less" : "Show more"}</button>{/if}
  {/if}
</Card>

<Dialog open={editing !== null} onclose={() => (editing = null)} title="Edit fast" confirmEnabled={editOk} onconfirm={saveFast}>
  <label class="field-label" for="fast-start">Started</label>
  <input id="fast-start" class="field" type="datetime-local" bind:value={editStart} max={toLocal(Date.now())} />
  <label class="field-label" for="fast-end">Ended</label>
  <input id="fast-end" class="field" type="datetime-local" bind:value={editEnd} max={toLocal(Date.now())} />
  {#if !editOk}<p class="error-text">The end must be after the start, not in the future, and within 7 days of it</p>{/if}
</Dialog>

<Dialog bind:open={endOpen} title="End your fast?" confirmText="End fast" onconfirm={endFast}>
  {#snippet extra()}<button type="button" class="btn text danger" onclick={discard}>Discard</button>{/snippet}
  <p>You fasted {formatDuration(elapsed)} of your {goal} h goal. It is saved to your history.</p>
</Dialog>

<Dialog
  bind:open={startOpen}
  title="When did you start?"
  confirmEnabled={startValid}
  onconfirm={async () => {
    await setState(true, Math.min(startValue, Date.now()), goal);
    startOpen = false;
  }}>
  <input class="field" type="datetime-local" aria-label="Start time" bind:value={startText} max={toLocal(Date.now())} />
  {#if !startValid}<p class="error-text">Pick a time in the last 7 days, not in the future</p>{/if}
</Dialog>

<Dialog
  bind:open={customOpen}
  title="Custom goal"
  confirmEnabled={customHours !== null}
  onconfirm={async () => {
    await setState(fasting, start, customHours!);
    customOpen = false;
  }}>
  <label class="field-label" for="f-hours">Hours</label>
  <input id="f-hours" class="field" inputmode="numeric" bind:value={customText} />
  {#if customHours === null}<p class="error-text">Between 1 and 72 hours</p>{/if}
</Dialog>

<style>
  .zone {
    margin-top: 2px;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--primary-container);
    color: var(--on-primary-container);
  }
  .fast-open {
    border: none;
    background: transparent;
    padding: 0;
    text-align: start;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .ring {
    position: relative;
    width: 170px;
    height: 170px;
    margin: 4px auto 12px;
  }
  .center {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 0 16px;
  }
  .hms {
    font-size: 1.6rem;
    font-variant-numeric: tabular-nums;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 4px 0 12px;
  }
  .full {
    width: 100%;
  }
  .streak {
    margin-top: 10px;
  }
  .recent {
    font-weight: 600;
    color: var(--primary);
    margin-top: 14px;
  }
  .fast {
    min-height: 44px;
  }
  .block {
    display: block;
  }
</style>
