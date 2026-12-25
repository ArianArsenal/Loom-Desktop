<script lang="ts">
  // "Choose a Blueprint": start a space from a layout (the app's or your own). Layouts can be moved to
  // the trash, restored, or deleted for good.
  import type { Block } from "../data/spaces";
  import { templates } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  import { activeLayouts, deleteLayoutForever, layoutBlocks, restoreLayout, trashedLayouts, trashLayout, type Layout } from "./layouts";

  let { open = $bindable(false), onpick }: { open?: boolean; onpick: (blocks: Block[], layout: Layout) => void } = $props();
  const lists = $derived.by(() => {
    void templates.values;
    return { ...activeLayouts(), trash: trashedLayouts() };
  });
  let showTrash = $state(false);
  async function trash(l: Layout) {
    await trashLayout(l);
    snackbar.undo(`“${l.name}” moved to the trash`, () => restoreLayout(l));
  }
</script>

<Dialog bind:open title="Choose a Blueprint" confirmText={null} width={560}>
  {#each [["App Layouts", lists.app], ["Your Layouts", lists.mine]] as [label, group]}
    {#if (group as Layout[]).length}
      <p class="group">{label}</p>
      {#each group as Layout[] as l (l.id + l.name)}
        <div class="layout" {@attach rightClick(() => [
          { label: "Use this layout", run: () => { open = false; onpick(layoutBlocks(l), l); } },
          l.id !== "empty" && { label: "Move to Trash", danger: true, run: () => trash(l) },
        ], `${l.name} options`)}>
          <button
            type="button"
            class="pick"
            onclick={() => {
              open = false;
              onpick(layoutBlocks(l), l);
            }}>
            <span class="ic" aria-hidden="true">{l.icon}</span>
            <span><b>{l.name}</b><span class="small muted block">{layoutBlocks(l).length} block{layoutBlocks(l).length === 1 ? "" : "s"}</span></span>
          </button>
          {#if l.id !== "empty"}<button type="button" class="icon-btn" aria-label="Move {l.name} to the trash" onclick={() => trash(l)}><Icon name="delete" size={18} /></button>{/if}
        </div>
      {/each}
    {/if}
  {/each}
  {#if !lists.mine.length}<p class="small muted">Save one of your spaces as a layout from its ⋮ menu.</p>{/if}
  <button type="button" class="btn text" aria-expanded={showTrash} onclick={() => (showTrash = !showTrash)}>Trashed Layouts ({lists.trash.length})</button>
  {#if showTrash}
    {#each lists.trash as l (l.id + l.name)}
      <div class="layout" {@attach rightClick(() => [
        { label: "Restore", run: () => restoreLayout(l) },
        { label: "Delete forever", danger: true, run: () => deleteLayoutForever(l) },
      ], `${l.name} options`)}>
        <span class="ic" aria-hidden="true">{l.icon}</span>
        <span class="spacer">{l.name}</span>
        <button type="button" class="btn text tiny" onclick={() => restoreLayout(l)}>Restore</button>
        <button type="button" class="btn text tiny danger" onclick={() => deleteLayoutForever(l)}>Delete</button>
      </div>
    {:else}
      <p class="small muted">Trash is empty.</p>
    {/each}
  {/if}
</Dialog>

<style>
  .group {
    font-weight: 700;
    color: var(--primary);
    margin: 8px 0 2px;
  }
  .layout {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
  }
  .pick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .pick:hover {
    background: color-mix(in srgb, var(--primary) 12%, transparent);
  }
  .ic {
    font-size: 1.4rem;
  }
  .block {
    display: block;
  }
  .tiny {
    min-height: 28px;
    font-size: 0.8rem;
  }
</style>
