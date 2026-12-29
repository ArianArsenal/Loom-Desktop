<script lang="ts">
  // Kanban board: named columns of cards (title, description, priority 1–5, tags, subtasks). Drag a card
  // to another column or place; click it to edit. Saved in kanbanColumns, the phone's shape.
  import UiIcon from "../../ui/UiIcon.svelte";
  import type { Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { rightClick } from "../../ui/rightClick.svelte";
  import { useEditor } from "../editorState.svelte";
  import { kanbanColumns, moveCard, newCard, newColumn, PRIORITY_COLORS, type KanbanCard, type KanbanColumn } from "../dataBlocks";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  /** Locked: the cells can still be filled in, but rows and properties stay as they are */
  const use = $derived(ed.canUse(block.id));
  const cols = $derived(kanbanColumns(block));
  const save = (next: KanbanColumn[], group?: string) => ed.update(block.id, { kanbanColumns: next }, group);

  // ---- Dragging a card (pointer events; Tauri's file drop takes over HTML drag and drop)
  let dragging = $state<string | null>(null);
  let ghost = $state({ x: 0, y: 0 });
  let start = { x: 0, y: 0 };
  let target = $state<{ col: string; at: number } | null>(null);
  function down(e: PointerEvent, id: string) {
    if (!use || e.button !== 0 || (e.target as Element).closest("button")) return;
    start = { x: e.clientX, y: e.clientY };
    const t0 = Date.now();
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      dragging = id;
      ghost = { x: ev.clientX, y: ev.clientY };
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const col = el?.closest<HTMLElement>("[data-kcol]");
      if (!col) return (target = null);
      const cards = [...col.querySelectorAll<HTMLElement>("[data-kcard]")].filter((c) => c.dataset.kcard !== id);
      const at = cards.findIndex((c) => ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
      target = { col: col.dataset.kcol!, at: at < 0 ? cards.length : at };
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      if (dragging && target) save(moveCard(cols, dragging, target.col, target.at));
      // (a long press opens the card's menu instead)
      else if (!dragging && Date.now() - t0 < 450) editing = structuredClone($state.snapshot(cols.flatMap((c) => c.cards).find((k) => k.id === id)!)) as KanbanCard;
      dragging = null;
      target = null;
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }

  // ---- Editing a card
  let editing = $state<KanbanCard | null>(null);
  let tagDraft = $state("");
  let subDraft = $state("");
  function saveCard() {
    const c = editing!;
    c.text = c.text.trim();
    save(cols.map((col) => ({ ...col, cards: col.cards.map((k) => (k.id === c.id ? $state.snapshot(c) : k)) })));
    editing = null;
  }
  let askDelCard = $state<string | null>(null);
  let askDelCol = $state<string | null>(null);
  const openCard = (card: KanbanCard) => (editing = structuredClone($state.snapshot(card)) as KanbanCard);
  const moveItems = (card: KanbanCard, col: KanbanColumn) =>
    cols.filter((c) => c.id !== col.id).map((c) => ({ label: `Move to ${c.title || "untitled"}`, run: () => save(moveCard(cols, card.id, c.id, c.cards.length)) }));
  // Locked: cards can still move between columns, but not be edited or deleted
  const cardItems = (card: KanbanCard, col: KanbanColumn) =>
    !use
      ? []
      : locked
        ? moveItems(card, col)
        : [
            { label: "Edit", run: () => openCard(card) },
            ...moveItems(card, col),
            { label: "Delete", danger: true, run: () => (askDelCard = card.id) },
          ];
  const colItems = (col: KanbanColumn) =>
    locked
      ? []
      : [
          { label: "Add card", run: () => { const card = newCard("New task"); save(cols.map((c) => (c.id === col.id ? { ...c, cards: [...c.cards, card] } : c))); editing = structuredClone(card); } },
          { label: "Delete column", danger: true, run: () => (askDelCol = col.id) },
        ];
  const draggedCard = $derived(dragging ? cols.flatMap((c) => c.cards).find((k) => k.id === dragging) : null);
</script>

<div class="kanban">
  <div class="board">
    {#each cols as col (col.id)}
      <div class={["col", { over: target?.col === col.id }]} data-kcol={col.id} role="group" aria-label="Column {col.title || 'untitled'}">
        <div class="col-head" {@attach rightClick(() => colItems(col), `Column ${col.title || "untitled"} options`)}>
          <input class="col-title" aria-label="Column name" placeholder="COLUMN NAME" value={col.title} readonly={locked} dir="auto"
            oninput={(e) => save(cols.map((c) => (c.id === col.id ? { ...c, title: e.currentTarget.value } : c)), `kcol:${col.id}`)} />
          <span class="count">{col.cards.length}</span>
          {#if !locked}<button type="button" class="icon-btn" aria-label="Delete column {col.title}" title="Delete column" onclick={() => (askDelCol = col.id)}><UiIcon name="close" size={16} /></button>{/if}
        </div>
        {#each col.cards as card, i (card.id)}
          {#if target?.col === col.id && target.at === i && dragging}<div class="drop"></div>{/if}
          <div class={["kcard", { lifted: dragging === card.id }]} data-kcard={card.id} role="button" tabindex="0" aria-label="Card {card.text || 'Untitled'}" onpointerdown={(e) => down(e, card.id)}
            {@attach rightClick(() => cardItems(card, col), `Card ${card.text || "Untitled"} options`)}
            onkeydown={(e) => e.key === "Enter" && !locked && (editing = structuredClone($state.snapshot(card)) as KanbanCard)}>
            <span class="prio" style:background={PRIORITY_COLORS[card.priority] ?? PRIORITY_COLORS[1]} title="Priority {card.priority}"></span>
            <div class="spacer">
              <div class="ktext" dir="auto">{card.text || "Untitled"}</div>
              {#if card.description}<div class="small muted desc" dir="auto">{card.description}</div>{/if}
              <div class="meta">
                {#each card.tags as t}<span class="tag">{t}</span>{/each}
                {#if card.subtasks.length}<span class="small muted"><UiIcon name="checkbox-marked-outline" size={14} /> {card.subtasks.filter((s) => s.isChecked).length}/{card.subtasks.length}</span>{/if}
              </div>
            </div>
          </div>
        {/each}
        {#if target?.col === col.id && target.at >= col.cards.filter((k) => k.id !== dragging).length && dragging}<div class="drop"></div>{/if}
        {#if !locked}
          <button type="button" class="btn text add" onclick={() => {
            const card = newCard("New task");
            save(cols.map((c) => (c.id === col.id ? { ...c, cards: [...c.cards, card] } : c)));
            editing = structuredClone(card);
          }}>+ Add Card</button>
        {/if}
      </div>
    {/each}
    {#if !locked}<button type="button" class="col new-col" onclick={() => save([...cols, newColumn("New Column")])}>+ Add Column</button>{/if}
  </div>
</div>

{#if draggedCard}
  <div class="ghost" style:left="{ghost.x + 8}px" style:top="{ghost.y + 8}px">{draggedCard.text || "Untitled"}</div>
{/if}

{#if editing}
  <Dialog open title="Edit Task Card" onclose={() => (editing = null)} onconfirm={saveCard} width={500}>
    <div class="form">
      <label>Task Name<input class="field" bind:value={editing.text} dir="auto" /></label>
      <label>Description<textarea class="field" rows="3" bind:value={editing.description} dir="auto"></textarea></label>
      <span class="small">Priority (1-5)</span>
      <div class="prios">
        {#each [1, 2, 3, 4, 5] as p}
          <button type="button" class={{ on: editing.priority === p }} style:--c={PRIORITY_COLORS[p]} aria-label="Priority {p}" onclick={() => (editing!.priority = p)}>{p}</button>
        {/each}
      </div>
      <span class="small">Tags</span>
      <div class="meta">
        {#each editing.tags as t, i}<button type="button" class="tag" aria-label="Remove tag {t}" onclick={() => editing!.tags.splice(i, 1)}>{t} <UiIcon name="close" size={12} /></button>{/each}
      </div>
      <div class="row">
        <input class="field spacer" placeholder="Type tag and press Add..." bind:value={tagDraft} dir="auto" onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), tagDraft.trim() && (editing!.tags.push(tagDraft.trim()), (tagDraft = "")))} />
        <button type="button" class="btn tonal" disabled={!tagDraft.trim()} onclick={() => (editing!.tags.push(tagDraft.trim()), (tagDraft = ""))}>Add</button>
      </div>
      <span class="small">Subtasks</span>
      {#each editing.subtasks as s, i (s.id)}
        <div class="row">
          <input type="checkbox" aria-label="Done: {s.text}" bind:checked={s.isChecked} />
          <input class="field spacer" aria-label="Subtask {i + 1}" bind:value={s.text} dir="auto" />
          <button type="button" class="icon-btn" aria-label="Remove subtask {i + 1}" onclick={() => editing!.subtasks.splice(i, 1)}><UiIcon name="close" size={16} /></button>
        </div>
      {/each}
      <div class="row">
        <input class="field spacer" placeholder="New subtask" bind:value={subDraft} dir="auto" onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), subDraft.trim() && (editing!.subtasks.push({ id: crypto.randomUUID(), text: subDraft.trim(), isChecked: false }), (subDraft = "")))} />
        <button type="button" class="btn tonal" disabled={!subDraft.trim()} onclick={() => (editing!.subtasks.push({ id: crypto.randomUUID(), text: subDraft.trim(), isChecked: false }), (subDraft = ""))}>+ Add Subtask</button>
      </div>
    </div>
    {#snippet extra()}
      <button type="button" class="btn text danger" onclick={() => ((askDelCard = editing!.id), (editing = null))}>Delete</button>
    {/snippet}
  </Dialog>
{/if}

<Dialog open={!!askDelCard} title="Delete this card?" confirmText="Delete" destructive onclose={() => (askDelCard = null)} onconfirm={() => {
  save(cols.map((c) => ({ ...c, cards: c.cards.filter((k) => k.id !== askDelCard) })));
  askDelCard = null;
}}>
  <p>The page's Undo button can bring it back.</p>
</Dialog>
<Dialog open={!!askDelCol} title={cols.length === 1 ? "Delete the board?" : "Delete this column?"} confirmText="Delete" destructive onclose={() => (askDelCol = null)} onconfirm={() => {
  if (cols.length === 1) ed.remove(block.id);
  else save(cols.filter((c) => c.id !== askDelCol));
  askDelCol = null;
}}>
  <p>{cols.length === 1 ? "It's the last column, so the whole board goes." : "Its cards go with it."} The page's Undo button can bring it back.</p>
</Dialog>

<style>
  .kanban {
    margin: 6px 0;
    overflow-x: auto;
  }
  .board {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding-bottom: 6px;
  }
  /* Columns share the line (at least 200 px each) and a long one scrolls inside itself */
  .col {
    flex: 1 0 200px;
    max-height: 560px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .col.over {
    background: color-mix(in srgb, var(--primary) 12%, transparent);
  }
  .col-head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .col-title {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    font-weight: 700;
    font-size: 0.82rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--on-surface);
    outline: none;
  }
  .count {
    font-size: 0.78rem;
    color: var(--on-surface-variant);
  }
  .icon-btn {
    border: none;
    background: transparent;
    color: var(--on-surface-variant);
    width: 24px;
    height: 24px;
    border-radius: 6px;
  }
  .kcard {
    display: flex;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--surface);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
    cursor: grab;
    user-select: none;
    touch-action: none;
  }
  .kcard.lifted {
    opacity: 0.35;
  }
  .prio {
    width: 4px;
    border-radius: 4px;
    flex: none;
  }
  .ktext {
    font-weight: 600;
    word-break: break-word;
  }
  .desc {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 4px;
  }
  .tag {
    font-size: 0.72rem;
    padding: 1px 8px;
    border: none;
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary) 15%, transparent);
    color: var(--on-surface);
  }
  .drop {
    height: 3px;
    border-radius: 3px;
    background: var(--primary);
  }
  .add {
    justify-content: flex-start;
  }
  .new-col {
    flex: 0 0 160px;
    border: 1px dashed color-mix(in srgb, var(--on-surface) 25%, transparent);
    color: var(--on-surface-variant);
    min-height: 48px;
    justify-content: center;
  }
  .ghost {
    position: fixed;
    z-index: 60;
    pointer-events: none;
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--surface);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
    max-width: 220px;
    font-weight: 600;
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .form label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.85rem;
  }
  .row {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .prios {
    display: flex;
    gap: 6px;
  }
  .prios button {
    width: 36px;
    height: 32px;
    border-radius: 8px;
    border: 2px solid var(--c);
    background: transparent;
    font-weight: 700;
  }
  .prios .on {
    background: var(--c);
    color: #000;
  }
</style>
