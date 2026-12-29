<script lang="ts">
  // Trophy Room: milestone rows, then medals per body part; show locked; medal details; reset.
  import UiIcon from "../ui/UiIcon.svelte";
  import { CATEGORIES, categoryOf, MILESTONE_GROUPS, resetAchievements, restoreAchievementsSince, scoreLabel, TIERS, toNextLabel, type ExerciseAchievement } from "../data/workouts";
  import { shortDateLabel } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Menu from "../ui/Menu.svelte";
  import SidePanel from "../ui/SidePanel.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import Medal from "./Medal.svelte";
  import { health } from "./healthData.svelte";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let detail = $state<ExerciseAchievement | null>(null);
  let detailOpen = $state(false);
  let lockedInfo = $state<string | null>(null);
  let lockedOpen = $state(false);
  let confirmReset = $state(false);

  const showLocked = $derived(prefs.bool("achievements_show_locked"));
  const ach = $derived(health.achievements);
  const earned = $derived(new Set(ach.exercises.map((a) => a.name.toLowerCase())));
  const byCategory = $derived(
    CATEGORIES.map((c) => ({
      c,
      medals: ach.exercises.filter((a) => a.category === c),
      locked: showLocked ? health.templates.filter((t) => categoryOf(t.category) === c && !earned.has(t.name.toLowerCase())).map((t) => t.name) : [],
    })).filter((g) => g.medals.length || g.locked.length),
  );
  const totalPrs = $derived(ach.exercises.reduce((a, x) => a + x.prs.length, 0));

  function milestonesOf(group: string) {
    const all = ach.milestones.filter((m) => m.group === group);
    if (showLocked) return all;
    const done = all.filter((m) => m.current >= m.target);
    // A row with nothing earned yet shows the next badge, so it's never empty
    return done.length ? done : all.slice(0, 1);
  }

  async function reset() {
    confirmReset = false;
    const old = await resetAchievements();
    snackbar.undo("Achievements reset", () => restoreAchievementsSince(old));
  }

  // Line chart of best score per session
  function chart(a: ExerciseAchievement) {
    const pts = a.sessions;
    if (pts.length < 2) return null;
    const vals = pts.map((p) => p[1]);
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min || 1;
    const W = 300, H = 90;
    return pts.map((p, i) => `${(i / (pts.length - 1)) * W},${H - ((p[1] - min) / span) * (H - 10) - 5}`).join(" ");
  }
</script>

<SidePanel bind:open title="Achievements">
  {#snippet header()}
    <Menu label="Achievement options">
      {#snippet items(close)}
        <button
          class="danger"
          onclick={() => {
            close();
            confirmReset = true;
          }}>Reset achievements</button>
      {/snippet}
    </Menu>
  {/snippet}

  <p class="muted small">{ach.exercises.length} medals · {totalPrs} PRs · {ach.prsThisMonth} this month</p>
  <label class="switch-row">
    <span>Show locked<span class="muted small block">Greyed out until you earn them</span></span>
    <input type="checkbox" checked={showLocked} onchange={(e) => prefs.set("achievements_show_locked", "bool", e.currentTarget.checked)} />
  </label>

  {#each MILESTONE_GROUPS as g}
    <h3>{g}</h3>
    <div class="tiles">
      {#each milestonesOf(g) as m (m.id)}
        {@const done = m.current >= m.target}
        <div class={["tile", "milestone", { locked: !done }]} title={m.description}>
          <span class="emoji"><UiIcon name={m.emoji} tone={done ? "gold" : "muted"} size={30} /></span>
          <span class="t-name">{m.title}</span>
          {#if done}
            <span class="small ok"><UiIcon name="check" size={14} /> Done</span>
          {:else}
            <span class="small muted">🔒 {Math.floor(m.current).toLocaleString()} / {m.target.toLocaleString()}</span>
            <div class="progress thin" aria-hidden="true"><span style:width="{Math.min(100, (m.current / m.target) * 100)}%"></span></div>
          {/if}
        </div>
      {/each}
    </div>
  {/each}

  {#if !byCategory.length}
    <p class="muted">No medals yet. Log an exercise and tick its sets to earn Bronze.</p>
  {/if}
  {#each byCategory as g (g.c)}
    <h3>{g.c}</h3>
    <div class="tiles">
      {#each g.medals as a (a.name)}
        <button
          class="tile"
          onclick={() => {
            detail = a;
            detailOpen = true;
          }}>
          <Medal tier={a.tier} />
          <span class="t-name" dir="auto">{a.name}</span>
          <span class="small muted">{a.bestLabel}</span>
          <div class="progress thin" aria-hidden="true"><span style:width="{a.progress * 100}%"></span></div>
          <span class="small muted">{toNextLabel(a)}</span>
        </button>
      {/each}
      {#each g.locked as n (n)}
        <button
          class="tile locked"
          onclick={() => {
            lockedInfo = n;
            lockedOpen = true;
          }}>
          <Medal tier={null} />
          <span class="t-name" dir="auto">{n}</span>
          <span class="small muted">🔒 Not started</span>
        </button>
      {/each}
    </div>
  {/each}
</SidePanel>

<Dialog bind:open={detailOpen} title={detail?.name ?? ""} confirmText={null} dismissText="Close" width={480}>
  {#if detail}
    <div class="row">
      <Medal tier={detail.tier} size={64} />
      <div>
        <p><b>{TIERS[detail.tier].label} medal</b></p>
        <p class="muted small">Best {detail.bestLabel}</p>
      </div>
    </div>
    <div class="ladder">
      {#each TIERS as t, i}
        <div class={["rung", { reached: i <= detail.tier }]}>
          <Medal tier={i} size={28} />
          <span class="spacer">{t.label}</span>
          <span class="small">{scoreLabel(detail.kind, detail.baseline * t.factor)}</span>
        </div>
      {/each}
    </div>
    <p class="muted small">{detail.kind === "1rm" ? "Estimated 1-rep max" : detail.kind === "reps" ? "Most reps" : "Longest time"} per session</p>
    {#if chart(detail)}
      <svg viewBox="-4 0 308 92" class="chart" aria-label="Progress chart"><polyline points={chart(detail)} /></svg>
    {:else}
      <p class="muted small">Log it again to see your progress here.</p>
    {/if}
    <p class="muted small">Personal records</p>
    {#each detail.prs as pr (pr.date)}
      <div class="pr">
        <span class="small muted">{shortDateLabel(pr.date)}</span>
        {#each pr.records as r}<span class="small">🏅 {r}</span>{/each}
      </div>
    {:else}
      <p class="small muted">Beat your first session to set a PR.</p>
    {/each}
  {/if}
</Dialog>

<Dialog bind:open={lockedOpen} title={lockedInfo ?? ""} confirmText="OK" dismissText="Close" onconfirm={() => { lockedOpen = false; }}>
  <p>Not started yet. Log it once and tick your sets to earn Bronze, then beat that session to climb.</p>
</Dialog>

<Dialog bind:open={confirmReset} title="Reset achievements?" confirmText="Reset" destructive onconfirm={reset}>
  <p>Medals, PRs and milestones start over from today. Your workout log stays as it is.</p>
</Dialog>

<style>
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 52px;
    cursor: pointer;
  }
  .switch-row input {
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
  .block {
    display: block;
  }
  h3 {
    font-size: 0.95rem;
    color: var(--primary);
    margin: 18px 0 8px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: 10px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 8px;
    border: none;
    border-radius: 16px;
    background: var(--surface-container-high);
    text-align: center;
  }
  button.tile:hover {
    background: var(--surface-container-highest);
  }
  .tile.locked {
    opacity: 0.6;
  }
  .emoji {
    font-size: 1.8rem;
  }
  .t-name {
    font-weight: 600;
    font-size: 0.9rem;
    line-height: 1.2;
  }
  .ok {
    color: var(--primary);
    font-weight: 700;
  }
  .thin {
    width: 100%;
    height: 4px;
  }
  .ladder {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .rung {
    display: flex;
    align-items: center;
    gap: 10px;
    opacity: 0.5;
  }
  .rung.reached {
    opacity: 1;
  }
  .chart {
    width: 100%;
    height: 100px;
  }
  .chart polyline {
    fill: none;
    stroke: var(--primary);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .pr {
    display: flex;
    flex-direction: column;
    padding: 4px 0;
  }
</style>
