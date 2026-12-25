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
  open(x: number, y: number, items: MenuItem[], label = "Options") {
    if (!items.length) return;
    this.items = items;
    this.label = label;
    this.at = { x, y };
  }
  close = () => {
    this.at = null;
  };
}
export const contextMenu = new ContextMenuState();

/** Right-click / hold on this element shows `items()` (read when it opens, so they're always current). */
export function rightClick(items: () => (MenuItem | false | null | undefined)[], label = "Options") {
  return holdMenu((x, y) => contextMenu.open(x, y, items().filter(Boolean) as MenuItem[], label));
}
