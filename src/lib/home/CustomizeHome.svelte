<script lang="ts">
  // Show, hide and drag to reorder Home's cards (same settings as the phone).
  import { prefs } from "../prefs.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { cardTitle, homeOrder } from "./cards";

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let order = $state<string[]>([]);
  let dragging = $state<string | null>(null);
  $effect(() => {
    if (open) order = homeOrder();
  });
  const hidden = $derived(new Set(prefs.json<string[]>("hidden_home_cards", [])));

  function setVisible(id: string, visible: boolean) {
    const next = new Set(hidden);
    if (visible) next.delete(id);
    else next.add(id);
    prefs.setJson("hidden_home_cards", [...next]);
  }
  function move(id: string, by: number) {
    const from = order.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]);
    order = next;
    prefs.setJson("home_card_order", next);
  }
  function dragOver(e: DragEvent, id: string) {
    e.preventDefault();
    if (!dragging || dragging === id) return;
    const from = order.indexOf(dragging);
    const to = order.indexOf(id);
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]);
    order = next;
  }
</script>

<Dialog bind:open title="Customize Home" confirmText={null} dismissText="Done">
  <p class="muted small">Show, hide and drag to reorder</p>
  <ul>
    {#each order as id (id)}
      <li
        draggable="true"
        class={{ dragging: dragging === id }}
        ondragstart={(e) => {
          dragging = id;
          e.dataTransfer?.setData("text/plain", id);
        }}
        ondragover={(e) => dragOver(e, id)}
        ondragend={() => {
          dragging = null;
          prefs.setJson("home_card_order", order);
        }}>
        <label class="row spacer">
          <input type="checkbox" checked={!hidden.has(id)} onchange={(e) => setVisible(id, e.currentTarget.checked)} />
          <span>{cardTitle(id)}</span>
        </label>
        <button
          type="button"
          class="icon-btn handle"
          aria-label="Drag to reorder {cardTitle(id)} (arrow keys move it)"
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
  }
  li {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding: 0 4px 0 8px;
    border-radius: 12px;
    background: var(--surface-container-high);
  }
  li.dragging {
    background: var(--secondary-container);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.15);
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
  }
</style>
