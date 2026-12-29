<script lang="ts">
  // Ctrl+K: jump anywhere. Pages, and what the search finds in spaces, diary entries, tasks, habits and
  // foods (private ones left out). Arrow keys move, Enter opens.
  import UiIcon from "./UiIcon.svelte";
  import { goto } from "$app/navigation";
  import { invoke } from "@tauri-apps/api/core";
  import Dialog from "./Dialog.svelte";

  let { open = $bindable(false) }: { open?: boolean } = $props();
  type Hit = { kind: string; id: string | number; title: string; detail: string; date?: string; href?: string };
  const PAGES: Hit[] = [
    ["Home", "/"], ["Health", "/health"], ["Calendar", "/calendar"], ["Habits", "/habits"], ["Journal", "/diary"], ["Spaces", "/spaces"], ["Settings", "/settings"],
  ].map(([t, h]) => ({ kind: "page", id: h, title: t, detail: "Page", href: h }));
  let q = $state("");
  let hits = $state<Hit[]>([]);
  let at = $state(0);
  let input: HTMLInputElement | undefined = $state();
  $effect(() => {
    if (open) {
      q = "";
      at = 0;
      requestAnimationFrame(() => input?.focus());
    }
  });
  $effect(() => {
    const text = q.trim();
    const pages = PAGES.filter((p) => !text || p.title.toLowerCase().includes(text.toLowerCase()));
    if (text.length < 2) return void (hits = pages);
    const t = setTimeout(async () => {
      const found = await invoke<Hit[]>("search_all", { text }).catch(() => []);
      if (q.trim() === text) {
        hits = [...pages, ...found];
        at = 0;
      }
    }, 120);
    return () => clearTimeout(t);
  });
  const hrefOf = (h: Hit) =>
    h.href ?? (h.kind === "space" ? `/spaces?id=${h.id}` : h.kind === "diary" ? `/diary?date=${h.date}` : h.kind === "task" ? `/?task=${h.id}` : h.kind === "habit" ? `/habits?edit=${h.id}` : "/health");
  function go(h: Hit | undefined) {
    if (!h) return;
    open = false;
    goto(hrefOf(h));
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") (e.preventDefault(), (at = Math.min(hits.length - 1, at + 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), (at = Math.max(0, at - 1)));
    else if (e.key === "Enter") (e.preventDefault(), go(hits[at]));
  }
  const ICON: Record<string, string> = { page: "file-document-outline", space: "folder-outline", diary: "book-open-variant", task: "check-circle-outline", habit: "repeat", food: "silverware-fork-knife" };
</script>

<Dialog bind:open title="Go to…" confirmText={null} dismissText="Close" width={560}>
  <input bind:this={input} class="field" type="search" placeholder="Search pages, spaces, journal, tasks, habits, foods…" aria-label="Search everything" bind:value={q} onkeydown={onkey} dir="auto" />
  <div class="hits" role="listbox" aria-label="Results">
    {#each hits as h, i (h.kind + h.id)}
      <button type="button" role="option" aria-selected={i === at} class={{ on: i === at }} onmouseenter={() => (at = i)} onclick={() => go(h)}>
        {#if ICON[h.kind]}<UiIcon name={ICON[h.kind]} size={18} />{:else}<span aria-hidden="true">•</span>{/if}
        <span class="t" dir="auto">{h.title || "Untitled"}</span>
        <span class="small muted">{h.detail}</span>
      </button>
    {:else}
      <p class="muted small">Nothing found.</p>
    {/each}
  </div>
</Dialog>

<style>
  .hits {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 50vh;
    overflow-y: auto;
  }
  .hits button {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: var(--on-surface);
    text-align: start;
  }
  .hits button.on {
    background: color-mix(in srgb, var(--primary) 14%, transparent);
  }
  .t {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
