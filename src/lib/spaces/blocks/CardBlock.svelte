<script lang="ts">
  // A card: a framed box with a title and its own lines. It can be locked (read-only) and pinned to
  // Home and/or Health ("Home,Health" in pinnedTab), where it shows as one of their cards.
  import UiIcon from "../../ui/UiIcon.svelte";
  import { newBlock, type Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import Icon from "../../ui/Icon.svelte";
  import BlockList from "../BlockList.svelte";
  import { useEditor } from "../editorState.svelte";
  import TextLine from "../TextLine.svelte";

  let { block, depth = 0 }: { block: Block; depth?: number } = $props();
  const ed = useEditor();
  const tabs = $derived(block.pinnedTab.split(",").map((t) => t.trim()).filter(Boolean));
  function togglePin(tab: string) {
    const next = tabs.includes(tab) ? tabs.filter((t) => t !== tab) : [...tabs, tab];
    ed.update(block.id, { pinnedTab: next.join(",") });
  }
  let pinOpen = $state(false);
  let confirmOpen = $state(false);
  $effect(() => {
    if (ed.cardToDelete === block.id) {
      confirmOpen = true;
      ed.cardToDelete = null;
    }
  });
  /** Enter on the title goes to the first line inside (adding one when it's empty). */
  function enterBody() {
    const first = block.children[0];
    if (first) ed.focus(first.id, 0);
    else ed.insertChild(block.id, newBlock("TEXT"));
  }
</script>

<div class={["card-block", { locked: block.isLocked }]} aria-label="Card {block.content}">
  <div class="head">
    <TextLine {block} placeholder="Card title" onenter={enterBody} />
    {#if !ed.isFixed(block.id)}
      <button
        type="button"
        class={["icon-btn", "mini", "lock-btn", { on: block.isLocked }]}
        aria-label={block.isLocked ? "Unlock card" : "Lock card"}
        title={block.isLocked ? "Locked: click to edit" : "Lock (read-only)"}
        onclick={() => ed.update(block.id, { isLocked: !block.isLocked })}><Icon name="lock" size={16} /></button>
      <div class="pin-wrap">
        <button
          type="button"
          class={["icon-btn", "mini", { on: tabs.length }]}
          aria-label="Pin card"
          aria-expanded={pinOpen}
          title={tabs.length ? `Pinned to ${tabs.join(" and ")}` : "Pin to Home or Health"}
          onclick={() => (pinOpen = !pinOpen)}><Icon name="pin" size={16} /></button>
        {#if pinOpen}
          <div class="pin-menu" role="menu">
            {#each ["Home", "Health"] as t}
              <button type="button" role="menuitemcheckbox" aria-checked={tabs.includes(t)} onclick={() => togglePin(t)}>
                <span class="check">{#if tabs.includes(t)}<UiIcon name="check" size={16} />{/if}</span>{t}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
  <div class="inside">
    {#if block.children.length}
      <BlockList blocks={block.children} depth={depth + 1} />
    {:else if !ed.isReadOnly(block.id)}
      <button type="button" class="empty small muted" onclick={enterBody}>Empty card. Click to add a line.</button>
    {/if}
  </div>
</div>

<Dialog bind:open={confirmOpen} title="Delete card?" confirmText="Delete" destructive onconfirm={() => { confirmOpen = false; ed.remove(block.id); }}>
  <p>This card and everything inside it will be deleted.</p>
</Dialog>

<style>
  .card-block {
    margin: 6px 0;
    padding: 12px 16px 12px 32px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 16px;
    background: color-mix(in srgb, var(--surface-variant) 30%, transparent);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: -16px;
  }
  .head :global(.line) {
    font-weight: 700;
    font-size: 1.05rem;
  }
  .icon-btn.mini {
    width: 30px;
    height: 30px;
    color: var(--on-surface-variant);
    opacity: 0.6;
  }
  .icon-btn.mini.on {
    color: var(--primary);
    opacity: 1;
  }
  .pin-wrap {
    position: relative;
  }
  .pin-menu {
    position: absolute;
    right: 0;
    top: 32px;
    z-index: 20;
    min-width: 140px;
    padding: 4px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .pin-menu button {
    display: flex;
    gap: 8px;
    width: 100%;
    padding: 8px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
  }
  .pin-menu button:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .check {
    width: 14px;
    color: var(--primary);
  }
  .inside {
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
    margin-top: 8px;
    padding-top: 6px;
  }
  .empty {
    border: none;
    background: transparent;
    padding: 4px 0;
  }
</style>
