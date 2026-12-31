<script lang="ts">
  // A block made on the phone that this app can't edit yet: shown as a note, kept exactly as it is.
  import type { Block } from "../../data/spaces";
  let { block, name }: { block: Block; name: string } = $props();
</script>

<div class="phone-only" role="note">
  <b>{name}</b>
  <span class="small muted">{block.content.trim() ? `“${block.content.trim().slice(0, 80)}” · ` : ""}Opens on your phone for now. It's kept as it is.</span>
</div>

<style>
  .phone-only {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 4px 0;
    padding: 10px 14px;
    border: 1px dashed color-mix(in srgb, var(--on-surface) 25%, transparent);
    border-radius: 12px;
  }
</style>
