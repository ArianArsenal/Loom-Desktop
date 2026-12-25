<script lang="ts" module>
  // The icon pack is large: loaded once, the first time an icon from it shows.
  let pack: Promise<typeof import("./mdiIcons")> | null = null;
  export const loadMdi = () => (pack ??= import("./mdiIcons"));
  /** "mdi:name|#RRGGBB" = from the icon pack, "name|#RRGGBB" = a doodle (the space icons), else an emoji */
  export function glyphKind(v: string): "icon" | "doodle" | "emoji" {
    if (v.startsWith("mdi:") && v.includes("|")) return "icon";
    return v.includes("|") ? "doodle" : "emoji";
  }
</script>

<script lang="ts">
  // A habit's (or anything's) icon: an emoji, a doodle in its colour, or an icon from the pack in its colour.
  import SpaceIcon from "../spaces/SpaceIcon.svelte";

  let { value, size = 20 }: { value: string; size?: number } = $props();
  const kind = $derived(glyphKind(value));
  const parts = $derived(value.replace(/^mdi:/, "").split("|"));
  const color = $derived(/^#[0-9a-f]{6,8}$/i.test(parts[1] ?? "") ? parts[1] : "currentColor");
  let path = $state<string | null>(null);
  $effect(() => {
    if (kind !== "icon") return;
    const name = parts[0];
    loadMdi().then((m) => (path = m.MDI_ICONS[name] ?? null));
  });
</script>

{#if kind === "icon"}
  <svg class="glyph" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style:color><path d={path ?? ""} fill="currentColor" /></svg>
{:else if kind === "doodle"}
  <SpaceIcon icon={value} {size} />
{:else}
  <span class="glyph emoji" style:font-size="{Math.round(size * 0.9)}px" aria-hidden="true">{value}</span>
{/if}

<style>
  .glyph {
    flex: none;
    display: inline-block;
    vertical-align: middle;
  }
  .emoji {
    line-height: 1;
  }
</style>
