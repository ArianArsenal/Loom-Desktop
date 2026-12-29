<script lang="ts">
  // The profile picture in a circle (Settings and the sidebar), or the name's first letter when there's none.
  // The picture is a photo in Loom's media folder; its address is the "profile_photo" setting.
  import { prefs } from "../prefs.svelte";
  import MediaImage from "../ui/MediaImage.svelte";

  let { size = 48 }: { size?: number } = $props();
  const photo = $derived(prefs.str("profile_photo"));
  const letter = $derived(([...prefs.str("user_name").trim()][0] ?? "?").toUpperCase());
</script>

<span class={["avatar", { photo: !!photo }]} style:width="{size}px" style:height="{size}px" style:font-size="{Math.round(size * 0.42)}px" aria-hidden="true">
  {#if photo}<MediaImage url={photo} alt="" />{:else}{letter}{/if}
</span>

<style>
  .avatar {
    flex-shrink: 0;
    border-radius: 50%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    background: var(--primary);
    color: var(--on-primary);
  }
  .avatar.photo {
    background: var(--surface-container-high);
  }
</style>
