<script lang="ts">
  // Today's water on Home. "+" logs the container chosen in Health ▸ Hydration (its size and how much it
  // counts, e.g. coffee at 0.8), the same as the big button there; "−" takes the last drink off.
  import { clock } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import { effectiveMl, logContainer, selectedContainer, takeLastDrink } from "../data/hydration";
  import { goto } from "$app/navigation";
  import { snackbar } from "../ui/snackbar.svelte";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { home } from "./homeData.svelte";

  const container = $derived(selectedContainer());
  const increment = $derived(container ? effectiveMl(container) : prefs.int("default_water_ml", 250));
  const goal = $derived(Math.max(1, prefs.int("water_daily_goal", 3000)));
  const intake = $derived(home.record.waterIntakeMl);
  const liters = (ml: number) => (Math.round(ml / 10) / 100).toString();

  async function addWater() {
    const c = container ?? { id: "", name: "Glass", iconEmoji: "LocalDrink", volumeMl: increment, hydrationFactor: 1 };
    await logContainer(c, clock.today);
  }
  /** Removes the last drink logged today, whatever its size (with Undo, as on Health) */
  async function removeWater() {
    const { label, undo } = await takeLastDrink(clock.today, prefs.int("default_water_ml", 250));
    snackbar.undo(label, undo);
  }
  const menu = () => [
    { label: `Log ${container?.name ?? "a drink"} (${increment} ml)`, run: addWater },
    intake > 0 && { label: "Remove the last drink", run: removeWater },
    { label: "Change the goal or containers…", run: () => goto("/health") },
  ];
</script>

<Card title="Hydration" {menu}>
  <div class="row">
    <div class="spacer">
      <p class="amount">{liters(intake)} / {liters(goal)} L</p>
      <p class="muted small">{intake >= goal ? "Goal reached 🎉" : `${liters(goal - intake)} L to go`}</p>
    </div>
    <button class="icon-btn" onclick={removeWater} disabled={intake <= 0} aria-label="Remove last drink" title="Remove last drink">
      <Icon name="remove" />
    </button>
    <button class="btn" onclick={addWater} title={container ? `Log ${container.name}` : undefined}>+ {increment}ml</button>
  </div>
  <div class="progress bar" aria-hidden="true"><span style:width="{Math.min(100, (intake / goal) * 100)}%"></span></div>
</Card>

<style>
  .amount {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--primary);
  }
  .bar {
    margin-top: 12px;
  }
  .icon-btn:disabled {
    opacity: 0.4;
  }
</style>
