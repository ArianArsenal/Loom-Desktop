<script lang="ts">
  // Table of contents: every heading on the page, indented by level; click one to jump to it.
  import { flatten } from "../../data/spaces";
  import { useEditor } from "../editorState.svelte";

  const ed = useEditor();
  const LEVEL: Record<string, number> = { HEADING: 0, HEADING_2: 1, HEADING_3: 2, HEADING_4: 3 };
  const headings = $derived(flatten(ed.blocks).map((x) => x.block).filter((b) => b.type in LEVEL));
  function jump(id: string) {
    document.querySelector(`[data-row-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    ed.focus(id, "end");
  }
</script>

<nav class="toc" aria-label="Table of Contents">
  <b>Table of Contents</b>
  {#each headings as h (h.id)}
    <button type="button" style:padding-left="{LEVEL[h.type] * 16 + 4}px" onclick={() => jump(h.id)} dir="auto">{h.content || "Untitled heading"}</button>
  {:else}
    <p class="small muted">No headings found. Add H1, H2, H3, or H4 blocks.</p>
  {/each}
</nav>

<style>
  .toc {
    display: flex;
    flex-direction: column;
    margin: 6px 0;
    padding: 10px 14px;
    border-left: 3px solid var(--primary);
    border-radius: 4px 12px 12px 4px;
    background: color-mix(in srgb, var(--on-surface) 3%, transparent);
  }
  b {
    margin-bottom: 4px;
  }
  button {
    border: none;
    background: transparent;
    text-align: start;
    padding: 3px 4px;
    color: var(--primary);
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--primary) 35%, transparent);
    text-underline-offset: 3px;
  }
  button:hover {
    background: color-mix(in srgb, var(--primary) 8%, transparent);
  }
</style>
