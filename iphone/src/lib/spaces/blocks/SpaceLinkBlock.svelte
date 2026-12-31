<script lang="ts">
  // A link to another space (its id in url): a card that opens it, or "Link a Space" to pick or create
  // one. A deleted or missing target says so and can be changed.
  import { normalize } from "../../data/journal";
  import type { Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { useEditor } from "../editorState.svelte";
  import SpaceIcon from "../SpaceIcon.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const target = $derived(block.url ? ed.spaces.find((s) => s.id === block.url && !s.isDeleted) : undefined);
  const choices = $derived(ed.spaces.filter((s) => !s.isDeleted && s.id !== ed.spaceId));
  let pickOpen = $state(false);
  let q = $state("");
  const shown = $derived(choices.filter((s) => normalize(s.title || "Untitled").includes(normalize(q.trim()))));
  async function createNew() {
    pickOpen = false;
    const s = await ed.createLinkedSpace();
    if (s) ed.update(block.id, { url: s.id });
  }
</script>

{#if !block.url}
  <button type="button" class="link empty" disabled={locked} onclick={() => ((q = ""), (pickOpen = true))}>
    <span aria-hidden="true">↗</span> Select or Create a Space to Link
  </button>
{:else if target}
  <div class="link-row">
    <button type="button" class="link" aria-label="Open {target.title || 'Untitled'}" onclick={() => ed.openSpace(target.id)}>
      <SpaceIcon icon={target.icon} size={22} />
      <b dir="auto">{target.title || "Untitled"}</b>
      <span class="go" aria-hidden="true">›</span>
    </button>
    {#if !locked}<button type="button" class="btn text small-btn" onclick={() => ed.update(block.id, { url: "" })}>Change</button>{/if}
  </div>
{:else}
  <div class="link-row">
    <span class="link missing">Space not found or deleted.</span>
    {#if !locked}<button type="button" class="btn text small-btn" onclick={() => ed.update(block.id, { url: "" })}>Change Space</button>{/if}
  </div>
{/if}

<Dialog bind:open={pickOpen} title="Link a Space" confirmText={null}>
  <input class="field" type="search" placeholder="Search spaces" aria-label="Search spaces" bind:value={q} />
  <div class="choices">
    <button type="button" class="choice new" onclick={createNew}>＋ New space</button>
    {#each shown as s (s.id)}
      <button
        type="button"
        class="choice"
        onclick={() => {
          ed.update(block.id, { url: s.id });
          pickOpen = false;
        }}><SpaceIcon icon={s.icon} size={20} /><span dir="auto">{s.title || "Untitled"}</span></button>
    {/each}
  </div>
</Dialog>

<style>
  .link-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
  }
  .link {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 3%, transparent);
    text-align: start;
    color: var(--on-surface);
  }
  button.link:hover {
    background: color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .link.empty {
    width: 100%;
    margin: 4px 0;
    color: var(--on-surface-variant);
    border-style: dashed;
  }
  .missing {
    color: var(--error);
  }
  .go {
    margin-left: auto;
    color: var(--on-surface-variant);
  }
  .small-btn {
    min-height: 30px;
    font-size: 0.8rem;
  }
  .choices {
    display: flex;
    flex-direction: column;
    max-height: 50vh;
    overflow-y: auto;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: none;
    border-radius: 10px;
    background: transparent;
    text-align: start;
  }
  .choice:hover {
    background: color-mix(in srgb, var(--on-surface) 7%, transparent);
  }
  .choice.new {
    color: var(--primary);
    font-weight: 600;
  }
</style>
