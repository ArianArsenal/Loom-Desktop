// Rich text for a block's line: the text plus the phone's TextFormatSpans drawn as HTML, and the caret
// measured in characters of the plain text (what the spans' offsets count).
import type { TextFormatSpan } from "../data/spaces";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const safeColor = (v?: string) => (v && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v) ? v : null);

/** The text with its styles as HTML: every boundary starts a new <span> carrying the styles over it. */
export function toHtml(text: string, spans: TextFormatSpan[]): string {
  if (!spans.length) return escape(text);
  const cuts = new Set([0, text.length]);
  for (const f of spans) {
    cuts.add(Math.max(0, Math.min(text.length, f.start)));
    cuts.add(Math.max(0, Math.min(text.length, f.end)));
  }
  const points = [...cuts].sort((a, b) => a - b);
  let html = "";
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a === b) continue;
    const on = spans.filter((f) => f.start <= a && f.end >= b);
    const style: string[] = [];
    const deco: string[] = [];
    for (const f of on) {
      if (f.type === "BOLD") style.push("font-weight:700");
      if (f.type === "ITALIC") style.push("font-style:italic");
      if (f.type === "UNDERLINE") deco.push("underline");
      if (f.type === "STRIKE") deco.push("line-through");
      if (f.type === "COLOR" && safeColor(f.value)) style.push(`color:${safeColor(f.value)}`);
      if (f.type === "HIGHLIGHT" && safeColor(f.value)) style.push(`background:${safeColor(f.value)}`);
    }
    if (deco.length) style.push(`text-decoration:${deco.join(" ")}`);
    const part = escape(text.slice(a, b));
    html += style.length ? `<span style="${style.join(";")}">${part}</span>` : part;
  }
  return html;
}

/** Characters before the caret (or a selection's ends) inside `el`. */
export function selectionOffsets(el: HTMLElement): [number, number] | null {
  const sel = getSelection();
  if (!sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
  const count = (node: Node, offset: number) => {
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(node, offset);
    return pre.toString().length;
  };
  return [count(r.startContainer, r.startOffset), count(r.endContainer, r.endOffset)];
}

/** Puts the caret (or a selection) at character offsets inside `el`. */
export function setSelection(el: HTMLElement, start: number, end = start) {
  const at = (target: number): [Node, number] => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = target;
    let node: Node | null;
    let last: Node | null = null;
    while ((node = walker.nextNode())) {
      const len = node.textContent?.length ?? 0;
      if (left <= len) return [node, left];
      left -= len;
      last = node;
    }
    return last ? [last, last.textContent?.length ?? 0] : [el, 0];
  };
  const [sn, so] = at(start);
  const [en, eo] = at(end);
  const r = document.createRange();
  r.setStart(sn, so);
  r.setEnd(en, eo);
  const sel = getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

/** The plain text of an editable line (no stray line breaks the browser adds). */
export const plainText = (el: HTMLElement) => (el.textContent ?? "").replace(/\n/g, "");
