<script lang="ts">
  // Log a day's body measurements: fill what you measured, leave the rest empty (empty removes it).
  import { untrack } from "svelte";
  import { editRecord } from "../data/records";
  import { FIELDS, historyOf, latestMeasurements, shownMeasure, storedMeasure, unitOf } from "../data/trends";
  import { amount, fmtWeight } from "../data/workouts";
  import Dialog from "../ui/Dialog.svelte";
  import { health } from "./healthData.svelte";

  let { open = $bindable(false), dateId, title = "Today's measurements" }: { open?: boolean; dateId: string; title?: string } = $props();

  const history = $derived(historyOf(health.history));
  const latest = $derived(latestMeasurements(history));
  let texts = $state<Record<string, string>>({});
  // Filled from the day's values each time the dialog opens
  $effect(() => {
    if (!open) return;
    untrack(() => {
      const day = history.find(([d]) => d === dateId)?.[1] ?? {};
      texts = Object.fromEntries(FIELDS.map((f) => [f, day[f] ? fmtWeight(shownMeasure(f, day[f])) : ""]));
    });
  });
  const valid = (f: string, t: string) => {
    if (!t.trim()) return true;
    const v = amount(t);
    return v !== null && v > 0 && v <= (f === "Body fat" ? 70 : 300);
  };
  const allValid = $derived(FIELDS.every((f) => valid(f, texts[f] ?? "")));
  async function save() {
    await editRecord(dateId, (r) => {
      let cur: Record<string, number> = {};
      try {
        cur = JSON.parse(r.measurementsJson || "{}");
      } catch {
        /* start fresh */
      }
      for (const f of FIELDS) {
        const t = (texts[f] ?? "").trim();
        if (t) cur[f] = storedMeasure(f, amount(t)!);
        else delete cur[f];
      }
      return { ...r, measurementsJson: JSON.stringify(cur) };
    });
    open = false;
  }
</script>

<Dialog bind:open {title} confirmEnabled={allValid} onconfirm={save}>
  <p class="small muted">Fill in what you measured. Leave the rest empty.</p>
  <div class="form">
    {#each FIELDS as f}
      {@const last = latest.find((l) => l.field === f)}
      <div>
        <label class="field-label" for="m-{f.replace(' ', '-')}">{f} ({unitOf(f)})</label>
        <input id="m-{f.replace(' ', '-')}" class="field" inputmode="decimal" placeholder={last ? `Last: ${fmtWeight(shownMeasure(f, last.value))}` : ""} bind:value={texts[f]} />
        {#if !valid(f, texts[f] ?? "")}<p class="error-text">{f === "Body fat" ? "Up to 70 %" : "Up to 300 cm"}</p>{/if}
      </div>
    {/each}
  </div>
</Dialog>

<style>
  .form {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
