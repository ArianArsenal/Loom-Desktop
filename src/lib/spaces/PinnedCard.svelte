<script lang="ts">
  // A Space card pinned to Home or Health: its title and lines, editable right here (tick a to-do, add a
  // line), saved back into its space; locked cards are read-only. "Open in Spaces" goes to the space.
  import { goto } from "$app/navigation";
  import { untrack } from "svelte";
  import { loadBlocks, saveBlocks, saveSpace, update, type Block } from "../data/spaces";
  import Card from "../ui/Card.svelte";
  import { Editor } from "./editorState.svelte";
  import SpaceEditor from "./SpaceEditor.svelte";
  import type { PinnedCard as Pinned } from "./pinned.svelte";

  let { pin }: { pin: Pinned } = $props();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // One editor for the card's lines; its changes go back into the space's tree
  const editor = untrack(
    () =>
      new Editor(pin.card.children, (children) => {
        clearTimeout(timer);
        const snapshot = $state.snapshot(children) as Block[];
        timer = setTimeout(async () => {
          const blocks = await loadBlocks(pin.space.id);
          await saveBlocks(pin.space.id, update(blocks, pin.card.id, { children: snapshot }));
          await saveSpace({ ...pin.space, updatedAt: Date.now() });
        }, 400);
      }),
  );
  editor.spaceId = untrack(() => pin.space.id);
  editor.openSpace = (sid) => goto(`/spaces?id=${sid}`);
  editor.openCanvas = (cid) => cid && goto(`/spaces?id=${pin.space.id}&canvas=${cid}`);
  // Changed in Spaces (or another copy of this card): show the new lines unless one is being typed in
  $effect(() => {
    const kids = pin.card.children;
    untrack(() => {
      if (!document.activeElement?.closest?.(`[data-pinned="${pin.card.id}"]`)) editor.blocks = kids;
    });
  });
  $effect(() => {
    editor.readOnly = pin.card.isLocked;
  });
  async function unpin() {
    const blocks = await loadBlocks(pin.space.id);
    await saveBlocks(pin.space.id, update(blocks, pin.card.id, { pinnedTab: "" }));
    await saveSpace({ ...pin.space, updatedAt: Date.now() });
  }
</script>

<div class="pinned" data-pinned={pin.card.id}>
  <Card title={pin.card.content || "Untitled"} menu={() => [
    { label: "Open in Spaces", run: () => goto(`/spaces?id=${pin.space.id}`) },
    { label: `Unpin from ${pin.card.pinnedTab || "Home"}`, run: unpin },
  ]}>
    {#snippet action()}
      <a class="btn text small-btn" href="/spaces?id={pin.space.id}" title="Open “{pin.space.title || 'Untitled'}”">Open in Spaces</a>
    {/snippet}
    <SpaceEditor {editor} compact />
  </Card>
</div>

<style>
  .small-btn {
    min-height: 30px;
    font-size: 0.8rem;
    padding: 0 8px;
    text-decoration: none;
  }
</style>
