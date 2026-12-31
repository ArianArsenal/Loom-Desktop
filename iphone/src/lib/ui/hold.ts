// Right-click, or press and hold (as on the phone), calls `open` with where to show a menu. A hold doesn't
// also count as a click, and moving the pointer (a drag) cancels it. Text keeps the system's own
// Copy/Paste menu: in a text box or form field, and on selected text in an editable line.
export function nativeMenuWanted(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  // Parts that show their own menu (table cells) keep it
  if (target.closest("[data-own-menu]")) return true;
  if (target.closest("input, textarea, select")) return true;
  const editable = target.closest<HTMLElement>("[contenteditable]:not([contenteditable='false'])");
  if (editable) {
    const sel = getSelection();
    return !!sel && !sel.isCollapsed && editable.contains(sel.anchorNode);
  }
  return false;
}

export function holdMenu(open: (x: number, y: number, e: Event) => void) {
  return (node: HTMLElement) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    let start = { x: 0, y: 0 };
    const below = () => {
      const r = node.getBoundingClientRect();
      return [r.left + 12, r.bottom + 2] as const;
    };
    const ctx = (e: MouseEvent) => {
      if (nativeMenuWanted(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(timer);
      // From the keyboard (no pointer position): under the element
      if (e.clientX === 0 && e.clientY === 0) open(...below(), e);
      else open(e.clientX, e.clientY, e);
    };
    // Shift+F10 or the Menu key on something inside: the same menu, under it
    const key = (e: KeyboardEvent) => {
      if (!((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") || nativeMenuWanted(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      open(...below(), e);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || nativeMenuWanted(e.target)) return;
      // Pressing on text starts a selection, not a menu (on a phone, holding text is iOS's own selection and
      // Copy/Paste; a block's menu is its ⋮⋮ handle)
      if (e.target instanceof Element && e.target.closest("[contenteditable]:not([contenteditable='false'])")) return;
      held = false;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        held = true;
        open(...below(), e);
      }, 500);
    };
    const move = (e: PointerEvent) => {
      if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 8) clearTimeout(timer);
    };
    const up = () => clearTimeout(timer);
    const click = (e: MouseEvent) => {
      if (!held) return;
      held = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    node.addEventListener("contextmenu", ctx);
    node.addEventListener("keydown", key);
    node.addEventListener("pointerdown", down);
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    node.addEventListener("pointerleave", up);
    node.addEventListener("click", click, true);
    return () => {
      clearTimeout(timer);
      node.removeEventListener("contextmenu", ctx);
      node.removeEventListener("keydown", key);
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointerleave", up);
      node.removeEventListener("click", click, true);
    };
  };
}
