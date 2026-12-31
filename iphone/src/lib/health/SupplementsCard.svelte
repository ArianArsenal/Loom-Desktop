<script lang="ts">
  // Supplements: today's list by time of day (tick to take), the stack (on/off, suggestions), the
  // editor (dose, category, when, how, how often) and categories.
  import { clock } from "../dates.svelte";
  import { decodeList } from "../data/live.svelte";
  import { roster, supplementScheduled, toggleSupplement, type SupplementItem } from "../data/routines";
  import { deleteItem, restoreItem, SUPPLEMENT_TIMES, timeRank, toggleActive } from "../data/supplements";
  import Card from "../ui/Card.svelte";
  import Icon from "../ui/Icon.svelte";
  import Menu from "../ui/Menu.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { health } from "./healthData.svelte";
  import SupplementDialogs from "./SupplementDialogs.svelte";

  const items = $derived(roster());
  const today = $derived(items.filter((s) => supplementScheduled(s, clock.today)).sort((a, b) => timeRank(a.timeOfUse) - timeRank(b.timeOfUse)));
  const taken = $derived(new Set(decodeList(health.record.completedSupplementsJson)));
  const takenCount = $derived(today.filter((s) => taken.has(s.id)).length);

  async function del(item: SupplementItem) {
    const taken = await deleteItem(item.id);
    snackbar.undo(`Removed ${item.name}`, () => restoreItem(item, taken));
  }

  let dialogs: SupplementDialogs;
</script>

<Card title="Supplements">
  {#snippet action()}
    <button class="btn" onclick={() => dialogs.openEditor(null)}>+ Add</button>
    <Menu label="Supplement options">
      {#snippet items(close)}
        <button
          onclick={() => {
            close();
            dialogs.openStack();
          }}>My stack</button>
        <button
          onclick={() => {
            close();
            dialogs.openCategories();
          }}>Categories</button>
      {/snippet}
    </Menu>
  {/snippet}
  {#if today.length === 0}
    <p class="muted">{items.some((s) => s.isActive) ? "Nothing scheduled for today." : "Add the supplements you take and tick them off each day."}</p>
    {#if !items.some((s) => s.isActive)}<button class="btn text pad0" onclick={() => (dialogs.openStack())}>Open My stack</button>{/if}
  {:else}
    <div class="row"><b class="spacer">{takenCount} of {today.length} taken</b></div>
    <div class="progress top" aria-hidden="true"><span style:width="{(takenCount / today.length) * 100}%"></span></div>
    {#each SUPPLEMENT_TIMES as time}
      {@const rows = today.filter((s) => s.timeOfUse === time || (time === "Anytime" && !SUPPLEMENT_TIMES.includes(s.timeOfUse)))}
      {#if rows.length}
        <p class="time">{time}</p>
        {#each rows as s (s.id)}
          {@const done = taken.has(s.id)}
          <div class={["item", { done }]} data-menu-row>
            <button class="tick" role="checkbox" aria-checked={done} onclick={() => toggleSupplement(s.id)}>
              <Icon name={done ? "checkCircle" : "circle"} />
              <span class="text">
                <span class="name" dir="auto">{s.name}</span>
                {#if s.dosage || s.instruction !== "None"}
                  <span class="small muted">{[s.dosage, s.instruction !== "None" ? s.instruction : ""].filter(Boolean).join(" · ")}</span>
                {/if}
              </span>
            </button>
            <Menu label="Options for {s.name}">
              {#snippet items(close)}
                <button
                  onclick={() => {
                    close();
                    dialogs.openEditor(s);
                  }}>Edit</button>
                <button
                  onclick={() => {
                    close();
                    toggleActive(s);
                  }}>Pause (keep in stack)</button>
                <button
                  class="danger"
                  onclick={() => {
                    close();
                    del(s);
                  }}>Delete</button>
              {/snippet}
            </Menu>
          </div>
        {/each}
      {/if}
    {/each}
  {/if}
</Card>


<SupplementDialogs bind:this={dialogs} />

<style>
  .pad0 {
    padding-left: 0;
  }
  .top {
    margin: 6px 0 4px;
  }
  .time {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--primary);
    margin: 10px 0 2px;
  }
  .item {
    display: flex;
    align-items: center;
  }
  .tick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 4px 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
    color: var(--on-surface-variant);
  }
  .tick:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .done .tick {
    color: var(--primary);
  }
  .text {
    display: flex;
    flex-direction: column;
    color: var(--on-surface);
  }
  .name {
    font-weight: 600;
  }
  .done .name {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
</style>
