<script lang="ts">
  // Show, hide and drag to reorder a page's cards (same settings as the phone). The dragged row follows
  // the pointer; the others swap as it passes their middle. Arrow keys on the handle move it too.
  import { prefs } from "../prefs.svelte";
  import Dialog from "./Dialog.svelte";
  import Icon from "./Icon.svelte";

  let {
    open = $bindable(false),
    title,
    resolveOrder,
    cardTitle,
    orderKey,
    hiddenKey,
    normalizeHidden = (h: string[]) => h,
  }: {
    open?: boolean;
    title: string;
    /** The saved order with missing cards filled in */
    resolveOrder: () => string[];
    cardTitle: (id: string) => string;
    orderKey: string;
    hiddenKey: string;
    /** Old saved values (e.g. card titles) turned into ids */
    normalizeHidden?: (hidden: string[]) => string[];
  } = $props();

  let order = $state<string[]>([]);
  let dragging = $state<string | null>(null);
  let offset = $state(0); // px the dragged row is moved from its slot
  let list: HTMLUListElement | undefined = $state();
  let startY = 0;

  $effect(() => {
    if (open) order = resolveOrder();
  });
  const hidden = $derived(new Set(normalizeHidden(prefs.json<string[]>(hiddenKey, []))));

  function setVisible(id: string, visible: boolean) {
    const next = new Set(hidden);
    if (visible) next.delete(id);
    else next.add(id);
    prefs.setJson(hiddenKey, [...next]);
  }
  function move(id: string, by: number) {
    const from = order.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]);
    order = next;
    prefs.setJson(orderKey, next);
  }

  function down(e: PointerEvent, id: string) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging = id;
    startY = e.clientY;
    offset = 0;
  }
  function moveDrag(e: PointerEvent) {
    if (!dragging || !list) return;
    const rows = [...list.children] as HTMLElement[];
    const from = order.indexOf(dragging);
    const h = rows[from].offsetHeight + 6; // row + gap
    let dy = e.clientY - startY;
    // Swap with the neighbour once the row passes half of it
    if (dy > h / 2 && from < order.length - 1) {
      order = order.toSpliced(from, 1).toSpliced(from + 1, 0, dragging);
      startY += h;
      dy -= h;
    } else if (dy < -h / 2 && from > 0) {
      order = order.toSpliced(from, 1).toSpliced(from - 1, 0, dragging);
      startY -= h;
      dy += h;
    }
    offset = dy;
  }
  function up() {
    if (!dragging) return;
    dragging = null;
    offset = 0;
    prefs.setJson(orderKey, order);
  }
</script>

<Dialog bind:open {title} confirmText={null} dismissText="Done">
  <p class="muted small">Show, hide and drag to reorder</p>
  <ul bind:this={list}>
    {#each order as id (id)}
      <li class={{ dragging: dragging === id }} style:transform={dragging === id ? `translateY(${offset}px)` : undefined}>
        <label class="row spacer">
          <input type="checkbox" checked={!hidden.has(id)} onchange={(e) => setVisible(id, e.currentTarget.checked)} />
          <span>{cardTitle(id)}</span>
        </label>
        <button
          type="button"
          class="icon-btn handle"
          aria-label="Drag to reorder {cardTitle(id)} (arrow keys move it)"
          onpointerdown={(e) => down(e, id)}
          onpointermove={moveDrag}
          onpointerup={up}
          onpointercancel={up}
          onkeydown={(e) => {
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              move(id, e.key === "ArrowUp" ? -1 : 1);
            }
          }}><Icon name="drag" /></button>
      </li>
    {/each}
  </ul>
</Dialog>

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  li {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding: 0 4px 0 8px;
    border-radius: 12px;
    background: var(--surface-container);
    user-select: none;
  }
  li.dragging {
    position: relative;
    z-index: 1;
    background: var(--secondary-container);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
  }
  label {
    cursor: pointer;
  }
  input {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
  .handle {
    cursor: grab;
    touch-action: none;
  }
  li.dragging .handle {
    cursor: grabbing;
  }
</style>
