<script lang="ts">
  // Find & replace in a space (Ctrl+F): every match marked on the page, next / previous, replace one or
  // all (one Undo step). Looks in text blocks (headings, lists, to-dos, quotes, callouts, toggles).
  import UiIcon from "../ui/UiIcon.svelte";
  import { adjustFormats, flatten, TEXT_TYPES, update, type Block } from "../data/spaces";
  import { snackbar } from "../ui/snackbar.svelte";
  import type { Editor } from "./editorState.svelte";

  let { editor, root }: { editor: Editor; root: HTMLElement | undefined } = $props();
  let open = $state(false);
  let q = $state("");
  let rep = $state("");
  let matchCase = $state(false);
  let at = $state(0);
  let input: HTMLInputElement | undefined = $state();

  $effect(() => {
    const onFind = (e: Event) => {
      e.preventDefault();
      open = true;
      const sel = getSelection()?.toString().trim();
      if (sel && sel.length < 80 && !sel.includes("\n")) q = sel;
      requestAnimationFrame(() => input?.select());
    };
    window.addEventListener("loom:find", onFind);
    return () => window.removeEventListener("loom:find", onFind);
  });

  const norm = (t: string) => (matchCase ? t : t.toLowerCase());
  type Hit = { id: string; index: number };
  const hits = $derived.by((): Hit[] => {
    const needle = norm(q);
    if (!needle) return [];
    const out: Hit[] = [];
    for (const { block } of flatten(editor.blocks)) {
      if (!TEXT_TYPES.includes(block.type)) continue;
      const hay = norm(block.content);
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) out.push({ id: block.id, index: i });
    }
    return out;
  });
  $effect(() => {
    if (at >= hits.length) at = 0;
  });
  // Every block is drawn while finding, so all matches can be marked
  $effect(() => {
    editor.showAll = open;
  });

  // ---- Marks on the page (CSS highlights: nothing in the text changes)
  function textRange(el: HTMLElement, start: number, end: number): Range | null {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let pos = 0;
    const r = document.createRange();
    let started = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const len = n.textContent?.length ?? 0;
      if (!started && start <= pos + len) {
        r.setStart(n, start - pos);
        started = true;
      }
      if (started && end <= pos + len) {
        r.setEnd(n, end - pos);
        return r;
      }
      pos += len;
    }
    return null;
  }
  $effect(() => {
    const css = (globalThis as any).CSS?.highlights;
    if (!css) return;
    const all: Range[] = [];
    let current: Range | null = null;
    if (open && q) {
      hits.forEach((h, i) => {
        const el = root?.querySelector<HTMLElement>(`[data-block-text="${h.id}"]`);
        const r = el && textRange(el, h.index, h.index + q.length);
        if (!r) return;
        all.push(r);
        if (i === at) current = r;
      });
    }
    const H = (globalThis as any).Highlight;
    css.set("loom-find", new H(...all));
    css.set("loom-find-current", current ? new H(current) : new H());
    return () => {
      css.delete("loom-find");
      css.delete("loom-find-current");
    };
  });
  function go(by: number) {
    if (!hits.length) return;
    at = (at + by + hits.length) % hits.length;
    root?.querySelector(`[data-block-text="${hits[at].id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  // ---- Replacing (keeps the text's bold/italic/colour spans in place)
  function replaced(b: Block, picks: number[]): Block {
    let text = b.content;
    let spans = b.textFormats ?? [];
    for (const i of [...picks].sort((x, y) => y - x)) {
      const cut = text.slice(0, i) + text.slice(i + q.length);
      spans = adjustFormats(text, cut, spans, i);
      const next = cut.slice(0, i) + rep + cut.slice(i);
      spans = adjustFormats(cut, next, spans, i + rep.length);
      text = next;
    }
    return { ...b, content: text, textFormats: spans };
  }
  function apply(list: Hit[]) {
    if (!list.length || editor.readOnly) return;
    const byBlock = new Map<string, number[]>();
    for (const h of list) {
      if (editor.isReadOnly(h.id)) continue;
      byBlock.set(h.id, [...(byBlock.get(h.id) ?? []), h.index]);
    }
    let tree = editor.blocks;
    for (const [id, picks] of byBlock) tree = update(tree, id, (b) => replaced(b, picks));
    editor.set(tree);
    return [...byBlock.values()].reduce((a, p) => a + p.length, 0);
  }
  function replaceOne() {
    if (hits[at]) apply([hits[at]]);
  }
  function replaceAll() {
    const n = apply(hits);
    if (n) snackbar.undo(`Replaced ${n}`, () => editor.undo());
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      open = false;
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(e.shiftKey ? -1 : 1);
    }
  }
</script>

{#if open}
  <div class="find" role="search" aria-label="Find in this space">
    <input bind:this={input} class="field" placeholder="Find" aria-label="Find" bind:value={q} onkeydown={onkey} dir="auto" />
    <span class="small muted count" aria-live="polite">{q ? (hits.length ? `${at + 1} of ${hits.length}` : "No matches") : ""}</span>
    <button class="icon-btn" aria-label="Previous match" disabled={!hits.length} onclick={() => go(-1)}>↑</button>
    <button class="icon-btn" aria-label="Next match" disabled={!hits.length} onclick={() => go(1)}>↓</button>
    <label class="small"><input type="checkbox" bind:checked={matchCase} /> Aa</label>
    {#if !editor.readOnly}
      <input class="field" placeholder="Replace with" aria-label="Replace with" bind:value={rep} onkeydown={(e) => e.key === "Escape" && onkey(e)} dir="auto" />
      <button class="btn text" disabled={!hits.length} onclick={replaceOne}>Replace</button>
      <button class="btn text" disabled={!hits.length} onclick={replaceAll}>All</button>
    {/if}
    <button class="icon-btn" aria-label="Close find" onclick={() => (open = false)}><UiIcon name="close" size={16} /></button>
  </div>
{/if}

<style>
  .find {
    position: sticky;
    top: 0;
    z-index: 6;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    margin-bottom: 8px;
    border-radius: 14px;
    background: var(--surface-container-high);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
  }
  .find .field {
    width: 180px;
    min-height: 34px;
  }
  .count {
    min-width: 70px;
  }
  :global(::highlight(loom-find)) {
    background-color: color-mix(in srgb, #ffd54f 55%, transparent);
  }
  :global(::highlight(loom-find-current)) {
    background-color: #ff9800;
    color: #000;
  }
</style>
