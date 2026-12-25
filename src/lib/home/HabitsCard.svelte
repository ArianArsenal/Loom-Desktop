<script lang="ts">
  import { clock } from "../dates.svelte";
  import { habitsToday, TIMES } from "../data/habits";
  import { LINK_LABELS, linkOf } from "../data/links";
  import { remove, save } from "../data/live.svelte";
  import Card from "../ui/Card.svelte";
  import CheckRow from "../ui/CheckRow.svelte";
  import { home } from "./homeData.svelte";
  import { habitItems } from "./itemMenus";

  const today = $derived(habitsToday(home.habits, home.checks, clock.today));
  const done = $derived(today.filter((h) => h.done).length);

  async function toggle(habitId: number, isDone: boolean) {
    if (isDone) await remove("habit_checks", { habitId, dateId: clock.today });
    else await save("habit_checks", { habitId, dateId: clock.today });
  }
</script>

<Card title="Habits">
  {#snippet action()}
    <a class="btn" href="/habits">{home.habits.length ? "Manage" : "+ Add Habit"}</a>
  {/snippet}
  {#if today.length === 0}
    <p class="muted">{home.habits.length ? "No habits scheduled today." : "No habits yet. Add your first one."}</p>
  {:else}
    <div class="row summary">
      <span class="small muted">{done}/{today.length} done</span>
    </div>
    <div class="progress" aria-hidden="true"><span style:width="{(done / today.length) * 100}%"></span></div>
    {#each TIMES as time}
      {@const rows = today.filter((h) => (TIMES.includes(h.habit.timeOfDay) ? h.habit.timeOfDay : "Anytime") === time)}
      {#if rows.length}
        <h3>{time}</h3>
        {#each rows as h (h.habit.id)}
          <CheckRow
            emoji={h.habit.emoji}
            title={h.habit.name}
            subtitle={[
              h.streak.current > 0 ? `🔥 ${h.streak.current} day${h.streak.current === 1 ? "" : "s"}` : "",
              linkOf(h.habit.id) ? "🔗 auto" : "",
            ]
              .filter(Boolean)
              .join(" · ")}
            hint={linkOf(h.habit.id) ? LINK_LABELS[linkOf(h.habit.id)!] : undefined}
            done={h.done}
            menu={() => habitItems(h.habit, h.done, () => toggle(h.habit.id, h.done))}
            ontoggle={() => toggle(h.habit.id, h.done)} />
        {/each}
      {/if}
    {/each}
  {/if}
</Card>

<style>
  a.btn {
    text-decoration: none;
  }
  .summary {
    margin-bottom: 6px;
  }
  h3 {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--on-surface-variant);
    margin: 12px 8px 2px;
  }
</style>
