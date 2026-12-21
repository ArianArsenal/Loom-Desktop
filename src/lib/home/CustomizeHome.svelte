<script lang="ts">
  import CustomizeCards from "../ui/CustomizeCards.svelte";
  import { pinned } from "../spaces/pinned.svelte";
  import { cardTitle, homeOrder } from "./cards";

  let { open = $bindable(false) }: { open?: boolean } = $props();
</script>

<CustomizeCards
  bind:open
  title="Customize Home"
  resolveOrder={() => homeOrder(pinned.homeIds())}
  cardTitle={(id) => (id.startsWith("pinned_") ? `Space card: ${pinned.byId(id)?.card.content || "Untitled"}` : cardTitle(id))}
  orderKey="home_card_order"
  hiddenKey="hidden_home_cards" />
