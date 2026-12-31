<script lang="ts">
  // One of Loom's own icons (uiIcons.ts), in the colour of what it means (water light blue, sleep lavender…),
  // or in `tone` when given ("muted": greyed, e.g. a locked medal; "plain": the text colour).
  import { UI_ICONS, UI_TONES } from "./uiIcons";

  let { name, size = 18, tone, label }: { name: string; size?: number; tone?: string; label?: string } = $props();
  const t = $derived(tone ?? UI_TONES[name] ?? "plain");
  const color = $derived(t === "plain" ? "currentColor" : t === "muted" ? "var(--on-surface-variant)" : `var(--tone-${t})`);
</script>

<svg class="ui-icon" viewBox="0 0 24 24" width={size} height={size} style:color role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}>
  {#if label}<title>{label}</title>{/if}
  <path d={UI_ICONS[name] ?? ""} fill="currentColor" />
</svg>

<style>
  .ui-icon {
    flex: none;
    display: inline-block;
    vertical-align: -0.2em;
  }
</style>
