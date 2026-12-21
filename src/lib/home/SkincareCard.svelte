<script lang="ts">
  // Pinned routines with their steps; ticking the routine ticks every step.
  import { decodeList } from "../data/live.svelte";
  import { productNames, setRoutineDone, stepId, toggleStep } from "../data/routines";
  import Card from "../ui/Card.svelte";
  import CheckRow from "../ui/CheckRow.svelte";
  import { home } from "./homeData.svelte";

  const steps = $derived(new Set(decodeList(home.record.completedSkincareStepsJson)));
  const routinesDone = $derived(decodeList(home.record.completedSkincareRoutinesJson));
</script>

<Card title="Skincare Routines">
  {#if home.routines.length === 0}
    <p class="muted">No routines pinned to Home. Create one in Health ▸ Skincare.</p>
  {:else}
    {#each home.routines as r (r.id)}
      {@const products = productNames(r.productsJson)}
      {@const count = products.filter((p) => steps.has(stepId(r.name, p))).length}
      {@const done = products.length ? count === products.length : routinesDone.includes(r.name)}
      <div class="routine">
        <CheckRow
          emoji="🧴"
          title={r.name}
          subtitle={products.length ? `${count}/${products.length} steps` : ""}
          {done}
          ontoggle={() => setRoutineDone(r.name, products, !done)} />
        <div class="steps">
          {#each products as p (p)}
            <CheckRow title={p} done={steps.has(stepId(r.name, p))} ontoggle={() => toggleStep(r.name, p, products)} />
          {/each}
        </div>
      </div>
    {/each}
  {/if}
</Card>

<style>
  .routine + .routine {
    margin-top: 8px;
  }
  .steps {
    margin-left: 36px;
    border-left: 2px solid var(--outline-variant);
    padding-left: 4px;
  }
  .steps :global(.check-row) {
    min-height: 40px;
    font-size: 0.92rem;
  }
</style>
