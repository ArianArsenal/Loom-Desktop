<script lang="ts">
  // A tickable row: emoji (or doodle / icon), title, optional subtitle (and an "auto" mark for habits that
  // complete themselves), circle check on the right.
  import UiIcon from "./UiIcon.svelte";
  import Glyph from "./Glyph.svelte";
  import { isRtl } from "./rtl";
  import { rightClick, type MenuItem } from "./rightClick.svelte";
  let {
    emoji,
    title,
    subtitle = "",
    auto = false,
    done,
    ontoggle,
    hint,
    menu,
  }: { emoji?: string; title: string; subtitle?: string; auto?: boolean; done: boolean; ontoggle?: () => void; hint?: string; menu?: () => (MenuItem | false | null | undefined)[] } = $props();
</script>

<!-- A Persian title mirrors the whole row, so the icon stays next to its text -->
<button class={["check-row", { done }]} dir={isRtl(title) ? "rtl" : undefined} role="checkbox" aria-checked={done} onclick={ontoggle} disabled={!ontoggle} title={hint} {@attach menu && rightClick(menu, `${title} options`)}>
  {#if emoji}<span class="emoji" aria-hidden="true"><Glyph value={emoji} size={22} /></span>{/if}
  <span class="text">
    <span class="title" dir="auto">{title}</span>
    {#if subtitle || auto}<span class="sub" dir="auto">{subtitle}{#if auto}{subtitle ? " · " : ""}<UiIcon name="link-variant" size={13} /> auto{/if}</span>{/if}
  </span>
  <span class="tick" aria-hidden="true">
    {#if done}
      <svg width="22" height="22" viewBox="0 0 24 24"
        ><circle cx="12" cy="12" r="11" fill="var(--primary)" /><path
          d="M9.5 16.2 5.8 12.5l1.4-1.4 2.3 2.3 6.3-6.3 1.4 1.4z"
          fill="var(--on-primary)" /></svg>
    {:else}
      <svg width="22" height="22" viewBox="0 0 24 24"
        ><circle cx="12" cy="12" r="10" fill="none" stroke="var(--outline)" stroke-width="2" /></svg>
    {/if}
  </span>
</button>

<style>
  .check-row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 48px;
    padding: 6px 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .check-row:hover:not(:disabled) {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .check-row:disabled {
    cursor: default;
  }
  .emoji {
    width: 28px;
    display: flex;
    justify-content: center;
    flex: none;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 0.2s;
  }
  .sub {
    font-size: 0.8rem;
    color: var(--on-surface-variant);
  }
  .done .title {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
</style>
