<script lang="ts" module>
  export type { MenuItem } from "./rightClick.svelte";
</script>

<script lang="ts">
  // A small menu at a point on the screen (right-click or press and hold). Shown in the top layer, so it
  // sits above open dialogs too. Closes on a pick, an outside click, scrolling or Esc.
  import type { MenuItem } from "./rightClick.svelte";

  let { at, items, label = "Options", onclose }: { at: { x: number; y: number } | null; items: MenuItem[]; label?: string; onclose: () => void } = $props();
  let el: HTMLDivElement | undefined = $state();
  // An open dialog makes everything outside it unclickable, so the menu moves into the topmost open dialog
  // (or back to the page) each time it opens. The element always exists, so moving it is safe.
  $effect(() => {
    if (!el) return;
    if (!at) {
      if (el.matches(":popover-open")) el.hidePopover();
      return;
    }
    const host = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1) ?? document.body;
    if (el.parentElement !== host) host.appendChild(el);
    if (!el.matches(":popover-open")) el.showPopover();
    const down = (e: PointerEvent) => !el?.contains(e.target as Node) && onclose();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      onclose();
    };
    const wheel = (e: Event) => !el?.contains(e.target as Node) && onclose();
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    document.addEventListener("wheel", wheel, { capture: true, passive: true });
    requestAnimationFrame(() => el?.querySelector("button")?.focus());
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("wheel", wheel, true);
    };
  });
  // Gone with its owner (a page's own menu): take it out of wherever it was moved
  $effect(() => () => el?.remove());
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const bs = [...(el?.querySelectorAll("button") ?? [])];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus();
  }
</script>

<div bind:this={el} popover="manual" class="ctx-menu" role={at ? "menu" : undefined} aria-label={at ? label : undefined} aria-hidden={at ? undefined : "true"} tabindex="-1" {onkeydown}
  style:left="{Math.max(4, Math.min(at?.x ?? 0, innerWidth - 220))}px" style:top="{Math.max(4, Math.min(at?.y ?? 0, innerHeight - items.length * 38 - 12))}px">
  {#if at}
    {#each items as it}
      <button type="button" role="menuitem" class={{ danger: it.danger }} onclick={() => { const run = it.run; onclose(); run(); }}>{it.label}</button>
    {/each}
  {/if}
</div>

<style>
  .ctx-menu:not(:popover-open) {
    display: none;
  }
  .ctx-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    z-index: 60;
    min-width: 200px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border-radius: 10px;
    color: var(--on-surface);
    background: var(--surface-container-high, var(--surface));
    border: 1px solid var(--outline-variant, var(--outline));
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.25);
  }
  .ctx-menu button {
    padding: 8px 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--on-surface);
    text-align: left;
    font: inherit;
  }
  .ctx-menu button:hover,
  .ctx-menu button:focus-visible {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
    outline: none;
  }
  .ctx-menu .danger {
    color: var(--error);
  }
</style>
