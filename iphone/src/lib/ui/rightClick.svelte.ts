// One right-click menu for the whole app. Anything that can be edited or deleted gets
// {@attach rightClick(() => items)}: right-click (or press and hold) shows its actions there.
// Rows that already have a ⋮ menu just carry data-menu-row, and that menu opens at the pointer instead
// (see Menu.svelte), so both always offer the same actions.
import { holdMenu } from "./hold";

export type MenuItem = { label: string; run: () => void; danger?: boolean };

class ContextMenuState {
  at = $state<{ x: number; y: number } | null>(null);
  items = $state<MenuItem[]>([]);
  label = $state("Options");
  /** What had the keyboard focus when the menu opened: it gets it back when the menu closes */
  #opener: HTMLElement | null = null;
  open(x: number, y: number, items: MenuItem[], label = "Options") {
    if (!items.length) return;
    this.#opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    this.items = items;
    this.label = label;
    this.at = { x, y };
  }
  close = () => {
    this.at = null;
    const back = this.#opener;
    this.#opener = null;
    // Only when nothing else took the focus (a click elsewhere keeps its own)
    requestAnimationFrame(() => {
      const lost = !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest(".ctx-menu");
      if (back?.isConnected && lost) back.focus();
    });
  };
}
export const contextMenu = new ContextMenuState();

/** Right-click / hold on this element shows `items()` (read when it opens, so they're always current). */
export function rightClick(items: () => (MenuItem | false | null | undefined)[], label = "Options") {
  return holdMenu((x, y) => contextMenu.open(x, y, items().filter(Boolean) as MenuItem[], label));
}
