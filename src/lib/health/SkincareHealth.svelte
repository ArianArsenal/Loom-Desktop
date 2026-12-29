<script lang="ts">
  // Skincare on Health: pinned routines with their steps, "Log another routine", and the routine
  // editor (name, show on Home, products in order from the library, each product's details).
  import { timeOfUseGlyph } from "../ui/emojiIcons";
  import Glyph from "../ui/Glyph.svelte";
  import { decodeList } from "../data/live.svelte";
  import { productNames, setRoutineDone, stepId, toggleStep } from "../data/routines";
  import { products as productsOf } from "../data/skincare";
  import Card from "../ui/Card.svelte";
  import Menu from "../ui/Menu.svelte";
  import { health } from "./healthData.svelte";
  import SkincareEditor from "./SkincareEditor.svelte";

  const steps = $derived(new Set(decodeList(health.record.completedSkincareStepsJson)));
  const doneNames = $derived(decodeList(health.record.completedSkincareRoutinesJson));
  // Shown: pinned routines, plus any other routine already logged today
  const shown = $derived(health.routines.filter((r) => r.isPinnedToHome || doneNames.includes(r.name)));
  const others = $derived(health.routines.filter((r) => !shown.includes(r)));

  let editor: SkincareEditor;
</script>

<Card title="Skincare">
  {#snippet action()}
    <button class="btn" onclick={() => editor.openEditor(null)}>+ Routine</button>
  {/snippet}
  {#if health.routines.length === 0}
    <p class="muted">No routines yet. Create one with the products you use, in order.</p>
  {:else if !shown.length}
    <p class="muted">No routines pinned to Home. Log one below or pin it in its settings.</p>
  {/if}
  {#each shown as r (r.id)}
    {@const products = productsOf(r.productsJson)}
    {@const names = productNames(r.productsJson)}
    {@const count = names.filter((n) => steps.has(stepId(r.name, n))).length}
    {@const allDone = names.length ? count === names.length : doneNames.includes(r.name)}
    <div class="routine">
      <div class="head" data-menu-row>
        <label class="check">
          <input type="checkbox" checked={allDone} onchange={(e) => setRoutineDone(r.name, names, e.currentTarget.checked)} aria-label="{r.name} done" />
          <span class={["rname", { done: allDone }]}>{r.name}</span>
        </label>
        {#if names.length}<span class="small muted">{count} of {names.length} steps</span>{/if}
        <Menu label="Options for {r.name}">
          {#snippet items(close)}
            <button
              onclick={() => {
                close();
                editor.openEditor(r);
              }}>Edit routine</button>
            <button
              class="danger"
              onclick={() => {
                close();
                editor.confirmDelete(r);
              }}>Delete routine</button>
          {/snippet}
        </Menu>
      </div>
      {#each products as pr, i (i)}
        <label class="step">
          <input type="checkbox" checked={steps.has(stepId(r.name, pr.name))} onchange={() => toggleStep(r.name, pr.name, names)} />
          <span class="emoji" aria-hidden="true"><Glyph value={timeOfUseGlyph(pr.timeOfUseEmoji)} size={18} /></span>
          <span class={{ done: steps.has(stepId(r.name, pr.name)) }} dir="auto">{pr.name}</span>
        </label>
      {/each}
    </div>
  {/each}
  {#if others.length}
    <Menu label="Log another routine" text="Log another routine">
      {#snippet items(close)}
        {#each others as r (r.id)}
          <button
            onclick={() => {
              close();
              setRoutineDone(r.name, productNames(r.productsJson), true);
            }}>{r.name}</button>
        {/each}
      {/snippet}
    </Menu>
  {/if}
</Card>

<SkincareEditor bind:this={editor} />

<style>
  .routine + .routine {
    margin-top: 10px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .check {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    cursor: pointer;
  }
  .rname {
    font-weight: 600;
  }
  .done {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .step {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    margin-left: 30px;
    cursor: pointer;
  }
  .emoji {
    font-size: 0.85rem;
  }
  input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
</style>
