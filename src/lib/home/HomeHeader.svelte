<script lang="ts">
  // Greeting, the (logical) date and this week's habit rings.
  import UiIcon from "../ui/UiIcon.svelte";
  import { clock, homeDateLabel, isJalali, parseDateId, persianWeekdayLetters, weekOf } from "../dates.svelte";
  import { fromGregorian, persianDigits } from "../jalali";
  import { prefs } from "../prefs.svelte";
  import { dayProgress } from "../data/habits";
  import { updates } from "../updates.svelte";
  import { home } from "./homeData.svelte";

  let { oncustomize }: { oncustomize: () => void } = $props();

  const greeting = $derived.by(() => {
    const name = prefs.str("user_name").trim();
    const h = clock.hour;
    const part = h >= 5 && h <= 11 ? "Morning" : h >= 12 && h <= 17 ? "Afternoon" : h >= 18 ? "Evening" : "Night";
    return `Good ${part}${name ? `, ${name}` : ""}`;
  });

  const week = $derived(
    weekOf(clock.today).map((id) => ({ id, ...dayProgress(home.habits, home.checks, id), isToday: id === clock.today })),
  );

  function dayLetter(id: string) {
    const d = parseDateId(id);
    return isJalali() ? persianWeekdayLetters[d.getDay()] : d.toLocaleDateString(undefined, { weekday: "narrow" });
  }
  function dayNumber(id: string) {
    return isJalali() ? persianDigits(String(fromGregorian(id).day)) : String(parseDateId(id).getDate());
  }
  // Ring: circumference of r=17
  const C = 2 * Math.PI * 17;
</script>

<header>
  <div class="top">
    <div class="titles">
      <div class="hello">
        <h1>{greeting}</h1>
        {#if updates.showOnHome}
          <span class="new-version" role="status">
            <a href="/settings#updates" title="Loom {updates.available?.version} is out: see what's new and update in Settings">New version available</a>
            <button type="button" aria-label="Not now" title="Hide until the next version" onclick={() => updates.dismiss()}><UiIcon name="close" size={16} /></button>
          </span>
        {/if}
      </div>
      <!-- The Jalali date reads right to left but stays under the greeting -->
      <p class="muted"><span dir={isJalali() ? "rtl" : "auto"}>{homeDateLabel(clock.today)}</span></p>
    </div>
    <button class="icon-btn round" onclick={oncustomize} aria-label="Customize Home" title="Customize Home">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"
        ><path
          d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z" /></svg>
    </button>
  </div>
  <ol class="week" aria-label="This week">
    {#each week as d (d.id)}
      <li class={{ today: d.isToday }}>
        <a href="/calendar?date={d.id}" title="Open in Calendar" aria-label="{homeDateLabel(d.id)}{d.total ? `, ${d.done} of ${d.total} habits` : ''}">
        <span class="letter">{dayLetter(d.id)}</span>
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="17" class="track" />
          {#if d.done > 0}
            <circle cx="20" cy="20" r="17" class="fill" stroke-dasharray="{(d.done / d.total) * C} {C}" />
          {/if}
          <text x="20" y="24.5" text-anchor="middle">{dayNumber(d.id)}</text>
        </svg>
        </a>
      </li>
    {/each}
  </ol>
</header>

<style>
  header {
    margin-bottom: 20px;
  }
  .top {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }
  .titles {
    flex: 1;
    min-width: 0;
  }
  .hello {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .hello h1 {
    min-width: 0;
  }
  .new-version {
    display: inline-flex;
    align-items: center;
    flex: none;
    border-radius: 14px;
    background: var(--primary-container, color-mix(in srgb, var(--primary) 18%, transparent));
    font-size: 0.8rem;
    font-weight: 600;
  }
  .new-version a {
    padding: 4px 4px 4px 12px;
    color: var(--on-primary-container, var(--on-surface));
    text-decoration: none;
  }
  .new-version a::before {
    content: "";
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 7px;
    border-radius: 50%;
    background: var(--error);
    vertical-align: 1px;
  }
  .new-version button {
    border: none;
    background: transparent;
    padding: 4px 10px 4px 6px;
    color: var(--on-surface-variant);
    font-size: 0.75rem;
  }
  h1 {
    font-size: 1.7rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .round {
    background: color-mix(in srgb, var(--surface-variant) 50%, transparent);
    width: 40px;
    height: 40px;
  }
  .week {
    display: flex;
    gap: 8px;
    list-style: none;
    padding: 0;
    margin: 16px 0 0;
    max-width: 420px;
    justify-content: space-between;
  }
  /* The smallest windows: the seven days share the width instead of scrolling sideways */
  @media (max-width: 500px) {
    .week {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 2px;
    }
    .week svg {
      width: 100%;
      height: auto;
      max-width: 40px;
    }
    li a {
      padding: 2px;
    }
  }
  li a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 4px;
    border-radius: 14px;
    color: inherit;
    text-decoration: none;
  }
  li a:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .letter {
    font-size: 0.8rem;
    color: var(--on-surface-variant);
  }
  .track {
    fill: none;
    stroke: var(--surface-container-highest);
    stroke-width: 3;
  }
  .fill {
    fill: none;
    stroke: var(--primary);
    stroke-width: 3;
    stroke-linecap: round;
    transform: rotate(-90deg);
    transform-origin: center;
  }
  text {
    font-size: 13px;
    fill: var(--on-surface);
  }
  .today .letter {
    color: var(--primary);
    font-weight: 700;
  }
  .today .track {
    fill: var(--primary-container);
  }
  .today text {
    font-weight: 700;
  }
</style>
