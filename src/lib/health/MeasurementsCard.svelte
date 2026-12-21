<script lang="ts">
  // Body measurements: newest value per field with its change, today's log, and a history per field.
  import { clock, shortDateLabel } from "../dates.svelte";
  import { editRecord } from "../data/records";
  import { FIELDS, historyOf, latestMeasurements, measurementSeries, unitOf } from "../data/trends";
  import { amount, fmtWeight } from "../data/workouts";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import { health } from "./healthData.svelte";

  const history = $derived(historyOf(health.history));
  const latest = $derived(latestMeasurements(history));
  const changeText = (c: number, unit: string) => `${c > 0 ? "+" : c < 0 ? "−" : "±"}${fmtWeight(Math.abs(c))} ${unit}`;

  // ---- Log dialog: fill what you measured, leave the rest empty
  let logOpen = $state(false);
  let texts = $state<Record<string, string>>({});
  function openLog() {
    const today = history.find(([d]) => d === clock.today)?.[1] ?? {};
    texts = Object.fromEntries(FIELDS.map((f) => [f, today[f] ? fmtWeight(today[f]) : ""]));
    logOpen = true;
  }
  const valid = (f: string, t: string) => {
    if (!t.trim()) return true;
    const v = amount(t);
    return v !== null && v > 0 && v <= (f === "Body fat" ? 70 : 300);
  };
  const allValid = $derived(FIELDS.every((f) => valid(f, texts[f] ?? "")));
  async function save() {
    await editRecord(clock.today, (r) => {
      let cur: Record<string, number> = {};
      try {
        cur = JSON.parse(r.measurementsJson || "{}");
      } catch {
        /* start fresh */
      }
      for (const f of FIELDS) {
        const t = (texts[f] ?? "").trim();
        if (t) cur[f] = amount(t)!;
        else delete cur[f];
      }
      return { ...r, measurementsJson: JSON.stringify(cur) };
    });
    logOpen = false;
  }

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
    <button class="btn" onclick={openLog}>+ Log</button>
  {/snippet}
  {#if !latest.length}
    <p class="muted">Log your waist, chest and more to see how they change over time.</p>
  {:else}
    <div class="grid">
      {#each latest as m (m.field)}
        <div
          class="cell"
          aria-label="{m.field} {fmtWeight(m.value)} {unitOf(m.field)}{m.change !== null ? `, ${changeText(m.change, unitOf(m.field))} since ${shortDateLabel(m.previousDate!)}` : ''}">
          <span class="small muted">{m.field}</span>
          <b>{fmtWeight(m.value)} {unitOf(m.field)}</b>
          <span class="small muted">{m.change !== null ? changeText(m.change, unitOf(m.field)) : shortDateLabel(m.date)}</span>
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
</Card>

<Dialog bind:open={logOpen} title="Today's measurements" confirmEnabled={allValid} onconfirm={save}>
  <p class="small muted">Fill in what you measured. Leave the rest empty.</p>
  <div class="form">
    {#each FIELDS as f}
      {@const last = latest.find((l) => l.field === f)}
      <div>
        <label class="field-label" for="m-{f.replace(' ', '-')}">{f} ({unitOf(f)})</label>
        <input id="m-{f.replace(' ', '-')}" class="field" inputmode="decimal" placeholder={last ? `Last: ${fmtWeight(last.value)}` : ""} bind:value={texts[f]} />
        {#if !valid(f, texts[f] ?? "")}<p class="error-text">{f === "Body fat" ? "Up to 70 %" : "Up to 300 cm"}</p>{/if}
      </div>
    {/each}
  </div>
</Dialog>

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
      {#if prev}<span class="small muted">{changeText(Math.round((v - prev[1]) * 100) / 100, unitOf(field))}</span>{/if}
      <b class="small">{fmtWeight(v)} {unitOf(field)}</b>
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
  .form {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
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
