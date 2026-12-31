<script lang="ts">
  import { thisDevice } from "$lib/flavor";
  // A photo stored in Loom's media folder (a phone-style file:///…/media_x url), or a note when it isn't
  // on this computer.
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { backupApi } from "../api";

  let { url, alt = "", fit = "cover" }: { url: string; alt?: string; fit?: "cover" | "contain" } = $props();
  let src = $state<string | null>(null);
  let missing = $state(false);
  $effect(() => {
    const u = url;
    backupApi.mediaPath(u).then((p) => {
      if (u !== url) return;
      src = p ? convertFileSrc(p) : null;
      missing = !p;
    });
  });
</script>

{#if src}
  <img {src} {alt} style:object-fit={fit} draggable="false" />
{:else if missing}
  <span class="missing small">Photo not on {thisDevice}</span>
{/if}

<style>
  img {
    width: 100%;
    height: 100%;
    display: block;
  }
  .missing {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 8px;
    text-align: center;
    color: var(--on-surface-variant);
  }
</style>
