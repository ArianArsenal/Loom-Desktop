<script lang="ts">
  import CustomizeCards from "../ui/CustomizeCards.svelte";
  import { cardTitle, homeOrder } from "./cards";

  let { open = $bindable(false) }: { open?: boolean } = $props();
</script>

<CustomizeCards bind:open title="Customize Home" resolveOrder={homeOrder} {cardTitle} orderKey="home_card_order" hiddenKey="hidden_home_cards" />
