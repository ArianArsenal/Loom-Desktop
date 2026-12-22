// Text boxes grow with their text. Windows' engine does it in CSS (field-sizing: content); a Mac's
// engine doesn't have that yet, so there the height follows the text after each change.
import type { Action } from "svelte/action";

const native = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

export const autosize: Action<HTMLTextAreaElement, unknown> = (el) => {
  if (native) return;
  const fit = () => {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  el.style.overflowY = "hidden";
  el.addEventListener("input", fit);
  const ro = new ResizeObserver(() => fit());
  ro.observe(el);
  requestAnimationFrame(fit);
  return {
    // The value changed from outside (Undo, another device): fit again
    update: () => requestAnimationFrame(fit),
    destroy: () => {
      el.removeEventListener("input", fit);
      ro.disconnect();
    },
  };
};
