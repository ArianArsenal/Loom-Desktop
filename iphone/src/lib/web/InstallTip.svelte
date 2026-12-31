<script lang="ts">
  // On Home, when Loom is opened in Safari (not yet from the Home Screen): how to add it as an app. Shown until
  // it's added or "Not now" is tapped.
  import { laptop } from "../prefs.svelte";
  import Icon from "../ui/Icon.svelte";
  import { phone } from "./phone.svelte";

  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
  const show = $derived(phone.on && !phone.standalone && !laptop.bool("install_tip_hidden"));
</script>

{#if show}
  <section class="tip" aria-label="Add Loom to your Home Screen">
    <div class="text">
      <b>Use Loom like an app</b>
      {#if ios}
        <span class="small">Tap <b>Share</b>
          <svg class="share" viewBox="0 0 24 24" width="16" height="16" aria-label="(the square with an arrow)"><path fill="currentColor" d="M12 2l4 4h-3v9h-2V6H8l4-4zm-7 9h3v2H6v8h12v-8h-2v-2h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V12a1 1 0 0 1 1-1z" /></svg>
          then <b>Add to Home Screen</b>. It opens full screen and works offline.</span>
      {:else}
        <span class="small">In your browser's menu, choose <b>Install app</b> or <b>Add to Home screen</b>. It opens full screen and works offline.</span>
      {/if}
    </div>
    <button class="icon-btn" aria-label="Not now" title="Not now" onclick={() => laptop.set("install_tip_hidden", "bool", true)}><Icon name="close" size={20} /></button>
  </section>
{/if}

<style>
  .tip {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 4px 0 12px;
    padding: 12px 8px 12px 16px;
    border-radius: 18px;
    background: var(--secondary-container);
    color: var(--on-secondary-container);
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .share {
    vertical-align: -3px;
  }
</style>
