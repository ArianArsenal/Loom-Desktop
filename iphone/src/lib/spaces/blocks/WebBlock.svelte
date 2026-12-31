<script lang="ts">
  // Link and Web bookmark. Loom stays offline: the title and description are whatever was saved (by the
  // phone, or typed here), never fetched. Clicking opens the address in the browser.
  import UiIcon from "../../ui/UiIcon.svelte";
  import { backupApi } from "../../api";
  import type { Block } from "../../data/spaces";
  import { snackbar } from "../../ui/snackbar.svelte";
  import { useEditor } from "../editorState.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const full = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);
  const domain = (u: string) => u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0];
  const open = (u: string) => backupApi.openExternal(full(u)).catch((e) => snackbar.show(String(e)));

  // ---- Link: url empty = being typed into secondaryContent (the phone does the same)
  let draft = $state("");
  $effect(() => {
    if (!block.url) draft = block.secondaryContent;
  });
  function addLink() {
    const u = draft.trim();
    if (!u.includes(".")) return;
    ed.update(block.id, { url: full(u), secondaryContent: "" });
  }

  // ---- Bookmark: "url|||title|||description|||image" cached from the phone
  const cache = $derived.by(() => {
    const p = block.secondaryContent.split("|||");
    return p.length >= 4 && p[0] === block.url && p[1] !== "Preview unavailable" ? { title: p[1], desc: p[2] } : { title: "", desc: "" };
  });
  const setCache = (title: string, desc: string) => ed.update(block.id, { secondaryContent: `${block.url}|||${title}|||${desc}|||` }, `bm:${block.id}`);
</script>

{#if block.type === "LINK"}
  {#if !block.url}
    <div class="link-edit">
      <input class="field" placeholder="Paste web link here (e.g. https://google.com)" aria-label="Web link" bind:value={draft} readonly={locked}
        onkeydown={(e) => e.key === "Enter" && addLink()}
        oninput={() => ed.update(block.id, { secondaryContent: draft }, `link:${block.id}`)} />
      <button type="button" class="btn small-btn" disabled={!draft.trim().includes(".")} onclick={addLink}>Add</button>
    </div>
  {:else}
    <div class="row-wrap">
      <button type="button" class="link" aria-label="Open {block.url}" onclick={() => open(block.url)}>
        <span class="globe" aria-hidden="true"><UiIcon name="web" size={20} /></span>
        <span class="spacer texts">
          <b>{block.content.trim() || domain(block.url)}</b>
          <span class="small muted">{block.url}</span>
        </span>
      </button>
      {#if !locked}<button type="button" class="btn text small-btn" onclick={() => ed.update(block.id, { url: "", secondaryContent: block.url })}>Edit Link</button>{/if}
    </div>
  {/if}
{:else}
  <div class="bookmark">
    <span class="small label">Web Bookmark</span>
    <input class="addr" placeholder="e.g., github.com" aria-label="Website address" value={block.url} readonly={locked} oninput={(e) => ed.update(block.id, { url: e.currentTarget.value.trim() }, `bmu:${block.id}`)} />
    {#if block.url.includes(".")}
      <button type="button" class="card" aria-label="Open {block.url}" onclick={() => open(block.url)}>
        <span class="favicon" aria-hidden="true">{domain(block.url)[0]?.toUpperCase()}</span>
        <span class="spacer texts">
          <b>{cache.title || domain(block.url)}</b>
          {#if cache.desc}<span class="small muted desc">{cache.desc}</span>{/if}
          <span class="small muted">{domain(block.url)}</span>
        </span>
      </button>
      {#if !locked}
        <div class="two">
          <input class="field" placeholder="Title (optional)" aria-label="Bookmark title" value={cache.title} oninput={(e) => setCache(e.currentTarget.value, cache.desc)} dir="auto" />
          <input class="field" placeholder="Description (optional)" aria-label="Bookmark description" value={cache.desc} oninput={(e) => setCache(cache.title, e.currentTarget.value)} dir="auto" />
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .link-edit,
  .row-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
  }
  .link,
  .card {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 3%, transparent);
    text-align: start;
    color: var(--on-surface);
  }
  .link:hover,
  .card:hover {
    background: color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .texts {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .texts span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .desc {
    white-space: normal !important;
  }
  .small-btn {
    min-height: 30px;
    font-size: 0.8rem;
  }
  .bookmark {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 6px 0;
  }
  .label {
    font-weight: 700;
    color: var(--primary);
  }
  .addr {
    border: none;
    border-bottom: 1px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
    background: transparent;
    padding: 4px 0;
    color: var(--on-surface);
    outline: none;
  }
  .favicon {
    width: 40px;
    height: 40px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 800;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
</style>
