<script lang="ts" module>
  // Each "/" menu group has its own colour, readable on light and dark tiles
  export const GROUP_COLORS: Record<string, string> = {
    Text: "#5B7FD6",
    Layout: "#2E9E8F",
    Media: "#D0628F",
    Data: "#DD8A2C",
    Time: "#8C6CD3",
    More: "#5E9C5A",
  };
</script>

<script lang="ts">
  // A block type's icon on a tile tinted with its group's colour.
  import { BLOCK_ICONS } from "./blockIcons";
  import { CHOICES } from "./blockTypes";

  let { type, size = 32 }: { type: string; size?: number } = $props();
  const color = $derived(GROUP_COLORS[CHOICES.find((c) => c.type === type)?.group ?? ""] ?? "var(--on-surface-variant)");
</script>

<span class="tile" style:--c={color} style:width="{size}px" style:height="{size}px" aria-hidden="true">
  <svg viewBox="0 0 24 24" width={Math.round(size * 0.62)} height={Math.round(size * 0.62)}><path d={BLOCK_ICONS[type] ?? BLOCK_ICONS.UNKNOWN} /></svg>
</span>

<style>
  .tile {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: color-mix(in srgb, var(--c) 16%, transparent);
  }
  svg {
    fill: var(--c);
  }
</style>
