<script lang="ts">
  import { toWeight, weightUnit } from "$lib/units";
  // Trends & Streaks: six streaks, workout days this week, PRs this month, and 7/30/90-day charts.
  import { DEFAULT_CALORIES } from "../data/body";
  import { addDays, clock } from "../dates.svelte";
  import { computeStreak } from "../data/habits";
  import { roster } from "../data/routines";
  import { fastingStreak, series, streaks } from "../data/trends";
  import { laptop, prefs } from "../prefs.svelte";
  import Card from "../ui/Card.svelte";
  import TrendChart from "./TrendChart.svelte";
  import { health } from "./healthData.svelte";

  const days = $derived(laptop.int("trend_days", 30));
  // Streaks look back over all the history ("Best" is the best ever)
  const s = $derived(streaks(health.history, health.exercises, prefs.int("water_daily_goal", 3000), roster(), health.routines, clock.today));
  const fast = $derived(fastingStreak(health.fasts, clock.today));
  const journal = $derived.by(() => {
    const dates = new Set(health.journal.map((j) => j.dateId));
    const firstDay = [...dates].sort()[0];
    return firstDay ? computeStreak((d) => dates.has(d), firstDay, clock.today) : { current: 0, best: 0 };
  });
  const pick = (v: number) => (v > 0 ? v : null);
  const charts = $derived([
    { title: "Weight", unit: weightUnit(), color: "var(--primary)", change: true, data: series(health.history, days, clock.today, (r) => pick(Math.round(toWeight(r.weightLogKg) * 10) / 10)) },
    { title: "Sleep", unit: "h", color: "var(--tertiary)", change: false, data: series(health.history, days, clock.today, (r) => pick(r.sleepHours)) },
    { title: "Calories", partial: true, unit: "kcal", color: "#FFA726", change: false, data: series(health.history, days, clock.today, (r) => pick(r.calories), prefs.int("target_calories", DEFAULT_CALORIES)) },
    { title: "Protein", partial: true, unit: "g", color: "#E57373", change: false, data: series(health.history, days, clock.today, (r) => pick(r.protein), prefs.int("target_protein", 140)) },
    { title: "Water", partial: true, unit: "ml", color: "var(--secondary)", change: false, data: series(health.history, days, clock.today, (r) => pick(r.waterIntakeMl), prefs.int("water_daily_goal", 3000)) },
    {
      title: "Mood", unit: "/ 5", color: "var(--primary)", change: false,
      data: series(health.journal, days, clock.today, (j) => (j.mood > 0 ? j.mood : null)),
    },
  ]);
  const chips = $derived([
    ["Workout", s.workout], ["Water", s.water], ["Supplements", s.supplements],
    ["Skincare", s.skincare], ["Fasting", fast], ["Journal", journal],
  ] as [string, { current: number; best: number }][]);
  const prs = $derived(health.achievements.prsThisMonth);
</script>

<Card title="Trends & Streaks">
  <div class="chips">
    {#each chips as [label, st]}
      <div class="chip-box" aria-label="{label} streak {st.current} days, best {st.best}">
        <span class="small muted">{label}</span>
        <span><b class="num">{st.current > 0 ? "🔥 " : ""}{st.current}</b><span class="small unit">day{st.current === 1 ? "" : "s"}</span></span>
        <span class="small muted">Best {st.best}</span>
      </div>
    {/each}
  </div>
  <p class="small muted note">
    {s.workoutsLast7Days} workout day{s.workoutsLast7Days === 1 ? "" : "s"} in the last 7 days{prs > 0 ? ` · 🏅 ${prs} PR${prs === 1 ? "" : "s"} this month` : ""}
  </p>
  <div class="seg" role="radiogroup" aria-label="Period">
    {#each [7, 30, 90] as d}
      <button role="radio" aria-checked={days === d} class={{ on: days === d }} onclick={() => laptop.set("trend_days", "int", d)}>{d} days</button>
    {/each}
  </div>
  {#each charts as c (c.title)}
    <TrendChart title={c.title} series={c.data} unit={c.unit} color={c.color} showChange={c.change} partialToday={"partial" in c && !!c.partial} />
  {/each}
</Card>

<style>
  .chips {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .chip-box {
    display: flex;
    flex-direction: column;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--surface-container-high);
  }
  .num {
    font-size: 1.3rem;
  }
  .unit {
    margin-left: 4px;
  }
  .note {
    margin: 8px 0 16px;
  }
  .seg {
    display: flex;
    border: 1px solid var(--outline);
    border-radius: 20px;
    overflow: hidden;
    margin-bottom: 16px;
  }
  .seg button {
    flex: 1;
    min-height: 36px;
    border: none;
    background: transparent;
  }
  .seg button + button {
    border-left: 1px solid var(--outline);
  }
  .seg button.on {
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 600;
  }
</style>
