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
  import Masonry from "$lib/ui/Masonry.svelte";
  // The card embeds the Spaces editor: loaded only when a card is pinned
  const loadPinnedCard = () => import("$lib/spaces/PinnedCard.svelte");
  import { pinned } from "$lib/spaces/pinned.svelte";
  import HomeScene from "$lib/festive/HomeScene.svelte";
  import GettingStarted from "$lib/home/GettingStarted.svelte";
  import { festiveOn } from "$lib/theme";
  import InstallTip from "$lib/web/InstallTip.svelte";

  home.track();
  pinned.track();

  let customizing = $state(false);
  const hidden = $derived(new Set(prefs.json<string[]>("hidden_home_cards", [])));
  const cards = $derived(homeOrder(pinned.homeIds()).filter((id) => !hidden.has(id)));
</script>

<div class="home">
  <HomeHeader oncustomize={() => (customizing = true)} />
  {#if festiveOn()}<HomeScene />{/if}
  <InstallTip />
  <GettingStarted />
  {#if cards.length === 0}
    <p class="muted">All cards are hidden. Use Customize Home (top right) to show them again.</p>
  {/if}
  <Masonry items={cards} key={(id) => id} fill>
    {#snippet item(id)}
      {#if id === "Today"}<TodayCard />
      {:else if id === "Habits"}<HabitsCard />
      {:else if id === "Nutrition"}<NutritionCard />
      {:else if id === "Hydration"}<HydrationCard />
      {:else if id === "Skincare"}<SkincareCard />
      {:else if id === "Tasks"}<TasksCard />
      {:else if pinned.byId(id)}{#await loadPinnedCard() then m}<m.default pin={pinned.byId(id)!} />{/await}
      {/if}
    {/snippet}
  </Masonry>
</div>

<CustomizeHome bind:open={customizing} />

<style>
  /* Full window height: the card columns reach its bottom */
  .home {
    box-sizing: border-box;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    padding: 24px 32px;
  }
</style>
