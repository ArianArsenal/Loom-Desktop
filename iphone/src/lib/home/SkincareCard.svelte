<script lang="ts">
  // Pinned routines; ticking a routine ticks every step. Each routine's steps fold away behind a
  // dropdown button (what's open is remembered on this computer).
  import { decodeList } from "../data/live.svelte";
  import { productNames, setRoutineDone, stepId, toggleStep } from "../data/routines";
  import { laptop } from "../prefs.svelte";
  import Card from "../ui/Card.svelte";
  import CheckRow from "../ui/CheckRow.svelte";
  import Icon from "../ui/Icon.svelte";
  import { home } from "./homeData.svelte";
  import { save } from "../data/live.svelte";
  import SkincareEditor from "../health/SkincareEditor.svelte";
  import { snackbar } from "../ui/snackbar.svelte";

  let skincare: SkincareEditor;

  const steps = $derived(new Set(decodeList(home.record.completedSkincareStepsJson)));
  const routinesDone = $derived(decodeList(home.record.completedSkincareRoutinesJson));
  const open = $derived(new Set(laptop.json<string[]>("skincare_open", [])));

  function toggleOpen(name: string) {
    const next = new Set(open);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    laptop.setJson("skincare_open", [...next]);
  }
</script>

<Card title="Skincare Routines">
  {#if home.routines.length === 0}
    <p class="muted">No routines pinned to Home. Create one in Health ▸ Skincare.</p>
  {:else}
    {#each home.routines as r (r.id)}
      {@const products = productNames(r.productsJson)}
      {@const count = products.filter((p) => steps.has(stepId(r.name, p))).length}
      {@const done = products.length ? count === products.length : routinesDone.includes(r.name)}
      {@const isOpen = open.has(r.name)}
      <div class="routine">
        <div class="head">
          <div class="spacer">
            <CheckRow
              emoji="ui:lotion-outline"
              title={r.name}
              subtitle={products.length ? `${count}/${products.length} steps` : ""}
              {done}
              menu={() => [
                { label: done ? "Mark not done" : "Mark done", run: () => setRoutineDone(r.name, products, !done) },
                { label: "Edit routine", run: () => skincare.openEditor(r) },
                { label: "Unpin from Home", run: async () => { await save("skincare_routines", { ...r, isPinnedToHome: false }); snackbar.undo(`“${r.name}” unpinned`, () => save("skincare_routines", { ...r })); } },
                { label: "Delete routine", danger: true, run: () => skincare.confirmDelete(r) },
              ]}
              ontoggle={() => setRoutineDone(r.name, products, !done)} />
          </div>
          {#if products.length}
            <button
              class={["icon-btn", "fold", { open: isOpen }]}
              aria-expanded={isOpen}
              aria-label="{isOpen ? 'Hide' : 'Show'} steps of {r.name}"
              title={isOpen ? "Hide steps" : "Show steps"}
              onclick={() => toggleOpen(r.name)}><Icon name="expand" size={22} /></button>
          {/if}
        </div>
        {#if isOpen}
          <div class="steps">
            {#each products as p, i (i)}
              <CheckRow title={p} done={steps.has(stepId(r.name, p))} ontoggle={() => toggleStep(r.name, p, products)} />
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  {/if}
</Card>

<SkincareEditor bind:this={skincare} />

<style>
  .routine + .routine {
    margin-top: 4px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .fold :global(svg) {
    transition: transform 0.15s ease;
  }
  .fold.open :global(svg) {
    transform: rotate(180deg);
  }
  .steps {
    margin: 0 38px 6px 36px;
    border-left: 2px solid var(--outline-variant);
    padding-left: 4px;
  }
  .steps :global(.check-row) {
    min-height: 40px;
    font-size: 0.92rem;
  }
</style>
