<script lang="ts">
  import { clock } from "../dates.svelte";
  import { prefs } from "../prefs.svelte";
  import { decodeList, uuid } from "../data/live.svelte";
  import { syncLinks } from "../data/links";
  import { editRecord } from "../data/records";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import { home } from "./homeData.svelte";

  interface WaterLog {
    id: string;
    containerName: string;
    emoji: string;
    amountMl: number;
    hydrationFactor: number;
    timestamp: number;
  }

  const increment = $derived(prefs.int("default_water_ml", 250));
  const goal = $derived(Math.max(1, prefs.int("water_daily_goal", 3000)));
  const intake = $derived(home.record.waterIntakeMl);
  const liters = (ml: number) => (Math.round(ml / 10) / 100).toString();

  async function addWater() {
    const ml = increment;
    const name = ml === 250 ? "Glass" : ml === 600 ? "Shaker" : ml === 1500 ? "Bottle" : `${ml}ml Drink`;
    const emoji = ml === 600 ? "LocalCafe" : ml === 1500 ? "WaterDrop" : "LocalDrink";
    const log: WaterLog = { id: uuid(), containerName: name, emoji, amountMl: ml, hydrationFactor: 1, timestamp: Date.now() };
    const rec = await editRecord(clock.today, (r) => ({
      ...r,
      waterLogsJson: JSON.stringify([...decodeList<WaterLog>(r.waterLogsJson), log]),
      waterIntakeMl: r.waterIntakeMl + ml,
    }));
    await syncLinks(rec, ["water"]);
  }

  /** Removes the last drink logged today, whatever its size. */
  async function removeWater() {
    const rec = await editRecord(clock.today, (r) => {
      const logs = decodeList<WaterLog>(r.waterLogsJson);
      const last = logs.at(-1);
      if (!last) return { ...r, waterIntakeMl: Math.max(0, r.waterIntakeMl - increment) };
      return {
        ...r,
        waterLogsJson: JSON.stringify(logs.slice(0, -1)),
        waterIntakeMl: Math.max(0, r.waterIntakeMl - Math.round(last.amountMl * last.hydrationFactor)),
      };
    });
    await syncLinks(rec, ["water"]);
  }
</script>

<Card title="Hydration">
  <div class="row">
    <div class="spacer">
      <p class="amount">{liters(intake)} / {liters(goal)} L</p>
      <p class="muted small">{intake >= goal ? "Goal reached 🎉" : `${liters(goal - intake)} L to go`}</p>
    </div>
    <button class="icon-btn" onclick={removeWater} disabled={intake <= 0} aria-label="Remove last drink" title="Remove last drink">
      <Icon name="remove" />
    </button>
    <button class="btn" onclick={addWater}>+ {increment}ml</button>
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
