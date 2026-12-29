<script lang="ts" module>
  export { glyphKind, loadMdi } from "./glyphs";
</script>

<script lang="ts">
  // A habit's (or anything's) icon: an emoji, a doodle in its colour, an icon from the pack in its colour, or
  // one of Loom's own icons ("ui:name", in the colour of what it means).
  import SpaceIcon from "../spaces/SpaceIcon.svelte";
  import UiIcon from "./UiIcon.svelte";
  import { glyphKind, loadMdi } from "./glyphs";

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

{#if value.startsWith("ui:")}
  <UiIcon name={value.slice(3)} {size} />
{:else if kind === "icon"}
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
