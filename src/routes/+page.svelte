<script lang="ts">
  // Home: greeting, week strip and the cards in the user's order, laid out in 1–3 columns.
  import { prefs } from "$lib/prefs.svelte";
  import CustomizeHome from "$lib/home/CustomizeHome.svelte";
  import HabitsCard from "$lib/home/HabitsCard.svelte";
  import HomeHeader from "$lib/home/HomeHeader.svelte";
  import HydrationCard from "$lib/home/HydrationCard.svelte";
  import NutritionCard from "$lib/home/NutritionCard.svelte";
  import SkincareCard from "$lib/home/SkincareCard.svelte";
  import TasksCard from "$lib/home/TasksCard.svelte";
  import TodayCard from "$lib/home/TodayCard.svelte";
  import { homeOrder } from "$lib/home/cards";
  import { home } from "$lib/home/homeData.svelte";

  home.track();

  let customizing = $state(false);
  const hidden = $derived(new Set(prefs.json<string[]>("hidden_home_cards", [])));
  const cards = $derived(homeOrder().filter((id) => !hidden.has(id) && !id.startsWith("pinned_")));
</script>

<div class="home">
  <HomeHeader oncustomize={() => (customizing = true)} />
  {#if cards.length === 0}
    <p class="muted">All cards are hidden. Use Customize Home (top right) to show them again.</p>
  {/if}
  <div class="grid">
    {#each cards as id (id)}
      {#if id === "Today"}<TodayCard />
      {:else if id === "Habits"}<HabitsCard />
      {:else if id === "Nutrition"}<NutritionCard />
      {:else if id === "Hydration"}<HydrationCard />
      {:else if id === "Skincare"}<SkincareCard />
      {:else if id === "Tasks"}<TasksCard />
      {/if}
    {/each}
  </div>
</div>

<CustomizeHome bind:open={customizing} />

<style>
  .home {
    padding: 24px 32px 48px;
    max-width: 1500px;
  }
  /* Cards flow top-to-bottom in columns, keeping the user's order within each column */
  .grid {
    column-gap: 16px;
    columns: 1;
  }
  @media (min-width: 900px) {
    .grid {
      columns: 2;
    }
  }
  @media (min-width: 1380px) {
    .grid {
      columns: 3;
    }
  }
</style>
