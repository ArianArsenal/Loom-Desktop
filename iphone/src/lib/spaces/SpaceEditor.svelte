<script lang="ts">
  // A space's blocks, editable: the block list, the "/" menu, the text style bar, and a click below the
  // last block to keep writing. Also the keyboard (Undo/Redo, Ctrl+A, copy, cut, paste, delete and
  // duplicate whole blocks) and picking whole blocks by dragging across them. With a timeline event's
  // canvas open, the same editor shows that event's blocks instead.
  import { backupApi } from "../api";
  import { newBlock, TEXT_TYPES } from "../data/spaces";
  import { snackbar } from "../ui/snackbar.svelte";
  import BlockList from "./BlockList.svelte";
  import { readBlocks, writeBlocks } from "./clipboard";
  import { provideEditor, type Editor } from "./editorState.svelte";
  import FormatBar from "./FormatBar.svelte";
  import SlashMenu from "./SlashMenu.svelte";
  import FindBar from "./FindBar.svelte";
  import { getCurrentWebview } from "@tauri-apps/api/webview";

  /** `compact`: no empty area below (a card on Home or Health) */
  let { editor, compact = false }: { editor: Editor; compact?: boolean } = $props();
  // svelte-ignore state_referenced_locally
  provideEditor(editor);
  let root: HTMLDivElement | undefined = $state();

  function writeAtEnd() {
    if (editor.readOnly || justSelected) return;
    const list = editor.shown;
    const last = list.at(-1);
    if (last && last.type === "TEXT" && !last.content) editor.focus(last.id, 0);
    else if (!last && editor.canvas) editor.insertChild(editor.canvas, newBlock("TEXT"));
    else editor.insertAfter(last?.id ?? null, newBlock("TEXT"));
  }

  // ---- Where keys and clipboard events belong
  const isField = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.closest("input, textarea, select, [contenteditable]") !== null);
  /** This editor's: inside it, or (for the Spaces page's editor) on the page's own fields or nowhere in particular */
  function mine(t: EventTarget | null): boolean {
    if (!(t instanceof Element)) return false;
    if (t.closest("dialog")) return false; // dialogs keep their own keys
    if (root?.contains(t)) return true;
    // A pinned card (Home, Health): after drag-picking blocks nothing has focus, so keys on the page go to the
    // card whose blocks are picked
    if (compact) return editor.selected.length > 0 && (t === document.body || t === document.documentElement);
    return t === document.body || !!t.closest("[data-space-page]");
  }
  const lineOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-block-text]")?.dataset.blockText : undefined) ?? null;
  const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-row-id]")?.dataset.rowId : undefined) ?? null;
  /** Whether the whole text of a field is already selected (a second Ctrl+A then picks every block) */
  function allSelected(t: HTMLElement): boolean {
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return !t.value || (t.selectionStart === 0 && t.selectionEnd === t.value.length);
    const text = t.textContent ?? "";
    const sel = getSelection();
    return !text || (!!sel && sel.toString().length >= text.length);
  }

  function onkeydown(e: KeyboardEvent) {
    if (!mine(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    // Undo / Redo: the page's history, in text, cells and code alike (the browser's own would fight it)
    if (mod && !e.altKey && (key === "z" || key === "y")) {
      e.preventDefault();
      if (editor.readOnly) return;
      if (key === "y" || e.shiftKey) editor.redo();
      else editor.undo();
      return;
    }
    if (mod && key === "a") {
      const t = e.target as HTMLElement;
      if (isField(t) && !t.closest("#space-title") && !allSelected(t)) return editor.clearSelection(); // first press: this line's text
      if (isField(t) && t.closest("#space-title")) return;
      e.preventDefault();
      getSelection()?.removeAllRanges();
      (document.activeElement as HTMLElement | null)?.blur?.();
      editor.selectAll();
      return;
    }
    if (!editor.selected.length || isField(e.target)) return;
    // Keys on picked blocks
    if (key === "escape") return editor.clearSelection();
    if ((key === "delete" || key === "backspace") && !editor.readOnly) {
      e.preventDefault();
      const n = editor.selected.length;
      snackbar.undo(n === 1 ? "Block deleted" : `${n} blocks deleted`, editor.deleteSelected());
      return;
    }
    if (mod && key === "d" && !editor.readOnly) {
      e.preventDefault();
      editor.duplicateSelected();
      return;
    }
    if (!mod && !["shift", "control", "alt", "meta"].includes(key)) editor.clearSelection();
  }

  // ---- Copy, cut and paste of whole blocks
  function oncopy(e: ClipboardEvent, cut = false) {
    if (!editor.selected.length || isField(e.target) || !mine(e.target) || !e.clipboardData) return;
    e.preventDefault();
    writeBlocks(e.clipboardData, editor.selectedBlocks());
    if (cut && !editor.readOnly) {
      const n = editor.selected.length;
      snackbar.undo(n === 1 ? "Block cut" : `${n} blocks cut`, editor.deleteSelected());
    } else snackbar.show(editor.selected.length === 1 ? "Block copied" : `${editor.selected.length} blocks copied`);
  }
  function onpaste(e: ClipboardEvent) {
    if (!mine(e.target) || editor.readOnly) return;
    const line = lineOf(e.target);
    // In a cell, code or another field (not a line): its own paste
    if (isField(e.target) && !line) return;
    // A picture (a screenshot, a copied image) on a line or the page: it becomes an image block there.
    // Blocks that take pictures themselves (an image, a gallery) keep their own paste.
    const img = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
    if (img && (line || !(e.target instanceof Element && e.target.closest("[data-row-id]")))) {
      const at = line ?? editor.selected.at(-1) ?? null;
      if (at && editor.isReadOnly(at)) return;
      e.preventDefault();
      e.stopPropagation();
      editor.clearSelection();
      pasteImage(img, at);
      return;
    }
    const blocks = readBlocks(e.clipboardData);
    if (!blocks) return; // plain text: the line pastes it as lines
    const after = line ?? editor.selected.at(-1) ?? null;
    if (after && editor.isReadOnly(after) && !editor.selected.length) return;
    e.preventDefault();
    e.stopPropagation();
    editor.clearSelection();
    editor.pasteBlocks(blocks, after);
  }

  async function pasteImage(f: File, after: string | null) {
    try {
      const ext = (f.type.split("/")[1] ?? "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
      const url = await backupApi.mediaAddKindBytes(await f.arrayBuffer(), ext, "image");
      editor.pasteBlocks([{ ...newBlock("IMAGE"), url }], after);
    } catch (err) {
      snackbar.show(String(err));
    }
  }

  // ---- Files dropped from Explorer: each becomes the right block where it's dropped
  const KIND: [string, string[]][] = [
    ["IMAGE", ["jpg", "jpeg", "png", "gif", "webp", "bmp"]],
    ["VIDEO", ["mp4", "webm", "mov", "m4v", "mkv", "3gp"]],
    ["AUDIO", ["mp3", "m4a", "aac", "wav", "ogg", "oga", "opus", "flac", "amr"]],
  ];
  let dropping = $state(false);
  $effect(() => {
    if (compact) return;
    let stop: (() => void) | undefined;
    let gone = false;
    getCurrentWebview()
      .onDragDropEvent(async (ev) => {
        const p = ev.payload;
        if (editor.readOnly || !root?.isConnected) return;
        if (p.type === "enter" || p.type === "over") dropping = true;
        else if (p.type === "leave") dropping = false;
        else if (p.type === "drop") {
          dropping = false;
          const x = p.position.x / devicePixelRatio, y = p.position.y / devicePixelRatio;
          const under = document.elementFromPoint(x, y);
          if (!under || !root.contains(under) && !under.closest("[data-space-page]")) return;
          let after = (under.closest<HTMLElement>("[data-row-id]")?.dataset.rowId ?? editor.shown.at(-1)?.id) || null;
          for (const path of p.paths) {
            const ext = (path.split(".").pop() ?? "").toLowerCase();
            const type = KIND.find(([, exts]) => exts.includes(ext))?.[0] ?? "FILE";
            try {
              const [url, name] = await backupApi.mediaAddKind(path, type.toLowerCase());
              const nb = { ...newBlock(type), url, ...(type === "AUDIO" || type === "FILE" ? { content: name } : {}) };
              editor.pasteBlocks([nb], after);
              after = nb.id;
            } catch (err) {
              snackbar.show(String(err));
            }
          }
        }
      })
      .then((u) => (gone ? u() : (stop = u)));
    return () => {
      gone = true;
      stop?.();
    };
  });

  // ---- Picking whole blocks by dragging across them
  // The first block is fixed when the drag starts (scrolling must not change it); the page scrolls by
  // itself near its top or bottom edge, and the wheel works too, so a pick can span the whole page.
  let drag: { from: string | null; x: number; y: number; inLine: boolean; on: boolean; lastX: number; lastY: number } | null = null;
  let justSelected = false;
  let scroller: HTMLElement | null = null;
  let autoFrame = 0;
  function scrollParent(el: Element | null): HTMLElement | null {
    for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  }
  function onpointerdown(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    if (e.button !== 0 || e.target instanceof Element && e.target.closest(".handle, .row-menu, .slash, .format-bar")) return;
    if (!e.shiftKey) editor.clearSelection();
    const t = e.target as Element;
    // Buttons, cells, code and other fields keep the mouse; lines and the margins can start a pick
    const inLine = !!lineOf(t);
    if (!inLine && t.closest("input, textarea, select, button:not(.below), a, [role=button], canvas, .kcard, .event")) return;
    drag = { from: rowOf(t) ?? rowAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY, inLine, on: false, lastX: e.clientX, lastY: e.clientY };
    scroller = scrollParent(root ?? null);
    addEventListener("pointermove", onmove);
    addEventListener("pointerup", onup, { once: true });
    scroller?.addEventListener("scroll", onscroll, { passive: true });
  }
  function rowAt(x: number, y: number): string | null {
    // The row under the pointer, or the nearest one above or below when it's in a margin
    const r = root?.getBoundingClientRect();
    if (!r) return null;
    const px = Math.min(Math.max(x, r.left + 40), r.right - 10);
    const el = document.elementFromPoint(px, y);
    const id = el && root!.contains(el) ? rowOf(el) : null;
    if (id) return id;
    const rows = [...root!.querySelectorAll<HTMLElement>("[data-row-id]")];
    let best: string | null = null;
    for (const row of rows) {
      const b = row.getBoundingClientRect();
      if (b.top <= y) best = row.dataset.rowId!;
    }
    return best ?? rows[0]?.dataset.rowId ?? null;
  }
  /** Picks from the first block to the one under the pointer */
  function extend(x: number, y: number) {
    if (!drag?.from) return;
    const here = rowAt(x, y);
    if (!here) return;
    // Inside one line, the mouse selects text as usual
    if (!drag.on && drag.inLine && here === drag.from) return;
    if (!drag.on) {
      drag.on = true;
      getSelection()?.removeAllRanges();
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    editor.selectRange(drag.from, here);
  }
  function onmove(e: PointerEvent) {
    if (!drag) return;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    extend(e.clientX, e.clientY);
    if (drag.on && !autoFrame) autoFrame = requestAnimationFrame(autoScroll);
  }
  // The page moved under a still pointer (the wheel, or the edge scrolling below): pick again
  function onscroll() {
    if (drag?.on) extend(drag.lastX, drag.lastY);
  }
  /** Near the top or bottom edge of the page, it scrolls by itself (faster the closer to the edge) */
  function autoScroll() {
    autoFrame = 0;
    if (!drag?.on || !scroller) return;
    const r = scroller.getBoundingClientRect();
    const EDGE = 48;
    const y = drag.lastY;
    const speed = y < r.top + EDGE ? -Math.ceil((r.top + EDGE - y) / 3) : y > r.bottom - EDGE ? Math.ceil((y - (r.bottom - EDGE)) / 3) : 0;
    if (speed) scroller.scrollTop += Math.max(-30, Math.min(30, speed));
    autoFrame = requestAnimationFrame(autoScroll);
  }
  function onup() {
    removeEventListener("pointermove", onmove);
    scroller?.removeEventListener("scroll", onscroll);
    cancelAnimationFrame(autoFrame);
    autoFrame = 0;
    scroller = null;
    justSelected = !!drag?.on;
    drag = null;
    setTimeout(() => (justSelected = false), 0);
  }
</script>

<svelte:window {onkeydown} />
<svelte:document oncopy={(e) => oncopy(e)} oncut={(e) => oncopy(e, true)} onpastecapture={onpaste} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
{#if !compact}<FindBar {editor} {root} />{/if}
{#if dropping && !editor.readOnly}<div class="drop-hint" aria-hidden="true">Drop to add the files here</div>{/if}
<div bind:this={root} class={["editor", { compact, picking: editor.selected.length > 0 }]} role="group" aria-label="Page content" {onpointerdown}>
  <BlockList blocks={editor.shown} />
  {#if !editor.readOnly && !compact}
    <button type="button" class="below" tabindex="-1" aria-label="Write at the end" onclick={writeAtEnd}></button>
  {/if}
</div>
<SlashMenu />
<FormatBar />

<style>
  .drop-hint {
    position: fixed;
    inset: 12px;
    z-index: 50;
    display: grid;
    place-items: center;
    border: 3px dashed var(--primary);
    border-radius: 20px;
    background: color-mix(in srgb, var(--primary) 8%, transparent);
    color: var(--primary);
    font-weight: 600;
    pointer-events: none;
  }
  .editor {
    display: flex;
    flex-direction: column;
    padding-left: 26px;
    min-height: 200px;
  }
  .editor.compact {
    min-height: 0;
  }
  .below {
    flex: 1;
    min-height: 140px;
    border: none;
    background: transparent;
    cursor: text;
  }
</style>
