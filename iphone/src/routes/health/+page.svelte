<script lang="ts">
  // Health: the phone's cards in the user's order and the same multi-column layout as Home.
  import { prefs } from "$lib/prefs.svelte";
  import BodyCard from "$lib/health/BodyCard.svelte";
  import WorkoutsCard from "$lib/health/WorkoutsCard.svelte";
  import NutritionHealth from "$lib/health/NutritionHealth.svelte";
  import SupplementsCard from "$lib/health/SupplementsCard.svelte";
  import SkincareHealth from "$lib/health/SkincareHealth.svelte";
  import HydrationHealth from "$lib/health/HydrationHealth.svelte";
  import SleepCard from "$lib/health/SleepCard.svelte";
  import TrendsCard from "$lib/health/TrendsCard.svelte";
  import MeasurementsCard from "$lib/health/MeasurementsCard.svelte";
  import FastingCard from "$lib/health/FastingCard.svelte";
  import { healthCardTitle, healthOrder, migrateHidden } from "$lib/health/cards";
  import { health } from "$lib/health/healthData.svelte";
  import CustomizeCards from "$lib/ui/CustomizeCards.svelte";
  import Icon from "$lib/ui/Icon.svelte";
  import Masonry from "$lib/ui/Masonry.svelte";
  // The card embeds the Spaces editor: loaded only when a card is pinned
  const loadPinnedCard = () => import("$lib/spaces/PinnedCard.svelte");
  import { pinned } from "$lib/spaces/pinned.svelte";

  health.track();
  pinned.track();

  let customizing = $state(false);
  const hidden = $derived(new Set(migrateHidden(prefs.json<string[]>("hidden_health_cards", []))));
  const cards = $derived(healthOrder(pinned.healthIds()).filter((id) => !hidden.has(id)));
</script>

<div class="health">
  <header>
    <h1>Health</h1>
    <button class="icon-btn round" aria-label="Customize Health" title="Customize Health" onclick={() => (customizing = true)}><Icon name="tune" size={20} /></button>
  </header>
  {#if cards.length === 0}
    <p class="muted">All cards are hidden. Use Customize Health (top right) to show them again.</p>
  {/if}
  <!-- Two columns down to a 1024 px window; in one column the long Trends card comes last -->
  <Masonry items={cards} key={(id) => id} fill minWidth={330} lastWhenSingle={["trends"]}>
    {#snippet item(id)}
      {#if id === "workout"}<WorkoutsCard />
      {:else if id === "bio"}<BodyCard />
      {:else if id === "nutrition"}<NutritionHealth />
      {:else if id === "supplements"}<SupplementsCard />
      {:else if id === "skincare"}<SkincareHealth />
      {:else if id === "hydration"}<HydrationHealth />
      {:else if id === "sleep"}<SleepCard />
      {:else if id === "trends"}<TrendsCard />
      {:else if id === "measurements"}<MeasurementsCard />
      {:else if id === "fasting"}<FastingCard />
      {:else if pinned.byId(id)}{#await loadPinnedCard() then m}<m.default pin={pinned.byId(id)!} />{/await}
      {/if}
    {/snippet}
  </Masonry>
</div>

<CustomizeCards
  bind:open={customizing}
  title="Customize Health"
  resolveOrder={() => healthOrder(pinned.healthIds())}
  cardTitle={(id) => (id.startsWith("space_") ? `Space card: ${pinned.byId(id)?.card.content || "Untitled"}` : healthCardTitle(id))}
  orderKey="health_card_order"
  hiddenKey="hidden_health_cards"
  normalizeHidden={migrateHidden} />

<style>
  /* Full window height: the card columns reach its bottom */
  .health {
    box-sizing: border-box;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    padding: 24px 32px;
  }
  header {
    display: flex;
    align-items: center;
    margin-bottom: 20px;
  }
  h1 {
    flex: 1;
    font-size: 1.7rem;
    font-weight: 700;
  }
  .round {
    background: color-mix(in srgb, var(--surface-variant) 50%, transparent);
    width: 40px;
    height: 40px;
  }
</style>
