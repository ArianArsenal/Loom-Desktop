<script lang="ts">
  // Body measurements: newest value per field with its change, today's log, and a history per field.
  import { clock, shortDateLabel } from "../dates.svelte";
  import { historyOf, latestMeasurements, measurementSeries, shownMeasure, unitOf } from "../data/trends";
  import { fmtWeight } from "../data/workouts";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { health } from "./healthData.svelte";
  import MeasurementsDialog from "./MeasurementsDialog.svelte";
  import ProgressPhotos from "./ProgressPhotos.svelte";

  const history = $derived(historyOf(health.history));
  const latest = $derived(latestMeasurements(history));
  const changeText = (c: number, unit: string, f = "") => `${c > 0 ? "+" : c < 0 ? "−" : "±"}${fmtWeight(shownMeasure(f, Math.abs(c)))} ${unit}`;

  let logOpen = $state(false);

  // ---- History dialog
  let histOpen = $state(false);
  let field = $state("Waist");
  const available = $derived(latest.map((l) => l.field));
  const points = $derived(measurementSeries(history, field));
  const chart = $derived.by(() => {
    if (points.length < 2) return null;
    const vals = points.map((p) => p[1]);
    const min = Math.min(...vals), span = Math.max(...vals) - min || 1;
    return points.map((p, i) => `${(i / (points.length - 1)) * 300},${85 - ((p[1] - min) / span) * 80}`).join(" ");
  });
</script>

<Card title="Measurements">
  {#snippet action()}
    <button class="btn" onclick={() => (logOpen = true)}>+ Log</button>
  {/snippet}
  {#if !latest.length}
    <p class="muted">Log your waist, chest and more to see how they change over time.</p>
  {:else}
    <div class="grid">
      {#each latest as m (m.field)}
        <div
          class="cell"
          aria-label="{m.field} {fmtWeight(shownMeasure(m.field, m.value))} {unitOf(m.field)}{m.change !== null ? `, ${changeText(m.change, unitOf(m.field), m.field)} since ${shortDateLabel(m.previousDate!)}` : ''}">
          <span class="small muted">{m.field}</span>
          <b>{fmtWeight(shownMeasure(m.field, m.value))} {unitOf(m.field)}</b>
          <span class="small muted">{m.change !== null ? changeText(m.change, unitOf(m.field), m.field) : shortDateLabel(m.date)}</span>
        </div>
      {/each}
    </div>
    <button
      class="btn text pad0"
      onclick={() => {
        field = available.includes(field) ? field : available[0];
        histOpen = true;
      }}>History</button>
  {/if}
  <ProgressPhotos />
</Card>

<MeasurementsDialog bind:open={logOpen} dateId={clock.today} />

<Dialog bind:open={histOpen} title="Measurement history" confirmText={null} dismissText="Close" width={480}>
  <div class="chips">
    {#each available as f}<button type="button" class={["chip", { selected: f === field }]} onclick={() => (field = f)}>{f}</button>{/each}
  </div>
  {#if chart}
    <svg viewBox="-4 0 308 92" class="chart" aria-label="{field} over time"><polyline points={chart} /></svg>
  {/if}
  {#each [...points].reverse() as [d, v], i (d)}
    {@const prev = [...points].reverse()[i + 1]}
    <div class="row hist">
      <span class="spacer small">{shortDateLabel(d)}</span>
      {#if prev}<span class="small muted">{changeText(Math.round((v - prev[1]) * 100) / 100, unitOf(field), field)}</span>{/if}
      <b class="small">{fmtWeight(shownMeasure(field, v))} {unitOf(field)}</b>
    </div>
  {/each}
</Dialog>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    gap: 8px;
  }
  .cell {
    display: flex;
    flex-direction: column;
    padding: 10px;
    border-radius: 14px;
    background: var(--surface-container-high);
  }
  .cell b {
    color: var(--primary);
  }
  .pad0 {
    padding-left: 0;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chart {
    width: 100%;
    height: 96px;
  }
  .chart polyline {
    fill: none;
    stroke: var(--primary);
    stroke-width: 2.5;
  }
  .hist {
    min-height: 30px;
  }
</style>
