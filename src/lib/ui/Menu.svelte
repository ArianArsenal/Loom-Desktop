<script lang="ts">
  // A small ⋮ menu: the button opens a list of actions next to it; clicking outside or Esc closes it.
  // Inside an element marked data-menu-row, right-click (or press and hold) on that row opens the same
  // menu at the pointer.
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import { holdMenu } from "./hold";

  /** `text`: show a text button instead of the ⋮ icon; `face` + `btnClass`: a button of your own look */
  let { label, items, text, face, btnClass }: { label: string; items: Snippet<[() => void]>; text?: string; face?: Snippet; btnClass?: string } = $props();

  let open = $state(false);
  let btn: HTMLButtonElement | undefined = $state();
  let pop: HTMLDivElement | undefined = $state();
  let pos = $state({ top: 0, left: 0 });

  function toggle() {
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    // Below the button, right-aligned, kept on screen
    pos = { top: Math.min(r.bottom + 4, innerHeight - 220), left: Math.max(8, r.right - 200) };
    open = !open;
  }
  const close = () => (open = false);
  function openAt(x: number, y: number) {
    pos = { top: Math.max(8, Math.min(y, innerHeight - 220)), left: Math.max(8, Math.min(x, innerWidth - 210)) };
    open = true;
  }
  // The row this menu belongs to answers right-click
  $effect(() => {
    const row = btn?.parentElement?.closest<HTMLElement>("[data-menu-row]");
    if (!row) return;
    return holdMenu((x, y) => openAt(x, y))(row);
  });

  $effect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!pop?.contains(e.target as Node) && !btn?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        btn?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    queueMicrotask(() => pop?.querySelector<HTMLElement>("button")?.focus());
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  });
</script>

<button
  bind:this={btn}
  type="button"
  class={btnClass ?? (text ? "btn text" : "icon-btn")}
  aria-label={label}
  title={text || face ? undefined : label}
  aria-haspopup="menu"
  aria-expanded={open}
  onclick={toggle}>
  {#if face}{@render face()}{:else if text}{text}{:else}<Icon name="more" />{/if}
</button>
{#if open}
  <div bind:this={pop} class="menu" role="menu" style:top="{pos.top}px" style:left="{pos.left}px">
    {@render items(close)}
  </div>
{/if}

<style>
  .menu {
    position: fixed;
    z-index: 50;
    min-width: 200px;
    padding: 6px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
  }
  .menu :global(button) {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 40px;
    padding: 0 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
    color: var(--on-surface);
  }
  .menu :global(button:hover),
  .menu :global(button:focus-visible) {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .menu :global(button.danger) {
    color: var(--error);
  }
</style>
