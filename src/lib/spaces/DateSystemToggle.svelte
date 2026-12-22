<script lang="ts">
  // A date block's own calendar: Jalali or Gregorian, whatever Settings says. Click to switch.
  import { jalaliOf, type Block } from "../data/spaces";
  import { useEditor } from "./editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const jalali = $derived(jalaliOf(block));
</script>

{#if !ed.isReadOnly(block.id)}
  <button
    type="button"
    class="date-system"
    aria-label="Calendar: {jalali ? 'Jalali' : 'Gregorian'}. Click for {jalali ? 'Gregorian' : 'Jalali'}"
    title="This block's dates: click to switch between Jalali and Gregorian"
    onclick={() => ed.update(block.id, { dateSystem: jalali ? "GREGORIAN" : "JALALI" })}>{jalali ? "Jalali" : "Gregorian"}</button>
{/if}

<style>
  .date-system {
    flex: none;
    min-height: 26px;
    padding: 0 10px;
    border-radius: 13px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 18%, transparent);
    background: transparent;
    color: var(--on-surface-variant);
    font-size: 0.75rem;
    font-weight: 600;
  }
  .date-system:hover {
    background: color-mix(in srgb, var(--primary) 12%, transparent);
    color: var(--primary);
  }
</style>
