<script lang="ts" module>
  // The phone's icon drawings are a large file: loaded once, the first time a space icon shows.
  let library: Promise<typeof import("./icons")> | null = null;
  export const loadIcons = () => (library ??= import("./icons"));
  let uid = 0;
</script>

<script lang="ts">
  // A space's icon: an emoji, "iconName|#RRGGBB" (one of the phone's drawings in that colour) or
  // "mdi:name|#RRGGBB" (an icon from the Material Design pack, laptop only for now).
  import { glyphKind, loadMdi } from "../ui/glyphs";

  let { icon, size = 24 }: { icon: string; size?: number } = $props();
  const mdi = $derived(glyphKind(icon) === "icon");
  const parts = $derived(icon.includes("|") ? icon.replace(/^mdi:/, "").split("|") : null);
  let path = $state<string | null>(null);
  $effect(() => {
    if (!mdi || !parts) return;
    const name = parts[0];
    loadMdi().then((m) => (path = m.MDI_ICONS[name] ?? null));
  });
  let svg = $state<[string, string] | null>(null);
  const id = `si${++uid}`;
  $effect(() => {
    const name = parts?.[0];
    if (!name || mdi) return;
    loadIcons().then((m) => {
      const found = m.ICONS[name];
      // Clip ids made unique, so two icons on one page don't share them
      svg = found ? [found[0], found[1].replace(/id="c(\d+)"/g, `id="${id}c$1"`).replace(/url\(#c(\d+)\)/g, `url(#${id}c$1)`)] : null;
    });
  });
  const color = $derived(parts && /^#[0-9a-f]{6,8}$/i.test(parts[1] ?? "") ? parts[1] : "#808080");
</script>

{#if mdi}
  <span class="space-icon" style:width="{size}px" style:height="{size}px" style:color aria-hidden="true">
    <svg viewBox="0 0 24 24" width={size} height={size}><path d={path ?? ""} fill="currentColor" /></svg>
  </span>
{:else if parts}
  <span class="space-icon" style:width="{size}px" style:height="{size}px" style:color aria-hidden="true">
    {#if svg}
      <!-- The whole drawing at once, so it's parsed as SVG -->
      {@html `<svg viewBox="${svg[0]}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet">${svg[1]}</svg>`}
    {/if}
  </span>
{:else}
  <span class="space-icon emoji" style:font-size="{size * 0.85}px" style:width="{size}px" style:height="{size}px" aria-hidden="true">{icon || "📄"}</span>
{/if}

<style>
  .space-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    line-height: 1;
  }
</style>
