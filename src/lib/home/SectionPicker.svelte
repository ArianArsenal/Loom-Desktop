<script lang="ts">
  // The task editor's section list: click to pick; right-click or press and hold a section to
  // rename or delete it.
  import { remove, save } from "../data/live.svelte";
  import type { TaskSection } from "../data/tasks";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { home } from "./homeData.svelte";

  let { value = $bindable(), onnew }: { value: number; onnew: () => void } = $props();

  let open = $state(false);
  let btn: HTMLButtonElement | undefined = $state();
  let list: HTMLDivElement | undefined = $state();
  /** The section whose Rename / Delete menu is open, and where */
  let menu = $state<{ s: TaskSection; x: number; y: number } | null>(null);
  let renaming = $state<TaskSection | null>(null);
  let newName = $state("");
  let deleting = $state<TaskSection | null>(null);

  const current = $derived(home.sections.find((s) => s.id === value));

  // Outside clicks and Esc close the list (and its menu)
  $effect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!list?.contains(e.target as Node) && !btn?.contains(e.target as Node)) {
        open = false;
        menu = null;
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      if (menu) menu = null;
      else {
        open = false;
        btn?.focus();
      }
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
    };
  });

  // Placed on the screen (the dialog around it scrolls, so nothing here is clipped by it)
  let at = $state({ top: 0, left: 0, width: 0 });
  function toggle() {
    const r = btn!.getBoundingClientRect();
    const below = innerHeight - r.bottom > 280;
    at = { top: below ? r.bottom + 4 : Math.max(8, r.top - 268), left: r.left, width: r.width };
    open = !open;
    menu = null;
  }
  function showMenu(s: TaskSection, el: HTMLElement, x?: number, y?: number) {
    const r = el.getBoundingClientRect();
    menu = { s, x: Math.min(x ?? r.right - 40, innerWidth - 180), y: Math.min(y ?? r.bottom, innerHeight - 100) };
  }

  // Press and hold (as on the phone) opens the menu too
  let hold: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  function press(s: TaskSection, e: PointerEvent) {
    if (e.button !== 0) return;
    held = false;
    const el = e.currentTarget as HTMLElement;
    hold = setTimeout(() => {
      held = true;
      showMenu(s, el);
    }, 500);
  }
  const release = () => clearTimeout(hold);

  function pick(s: TaskSection) {
    if (held) return;
    value = s.id;
    open = false;
  }
  function startRename(s: TaskSection) {
    menu = null;
    newName = s.name;
    renaming = s;
  }
  async function rename() {
    const s = renaming!;
    await save("task_sections", { ...s, name: newName.trim() });
    renaming = null;
  }
  async function del() {
    const s = deleting!;
    deleting = null;
    await remove("task_sections", { id: s.id });
    if (value === s.id) value = home.sections.find((x) => x.id !== s.id)?.id ?? 0;
    snackbar.undo(`Deleted section “${s.name}”`, () => save("task_sections", s));
  }
</script>

<div class="picker">
  <button bind:this={btn} type="button" id="section" class="field trigger" aria-haspopup="listbox" aria-expanded={open} onclick={toggle}>
    <span class="spacer" dir="auto">{current?.name ?? "Unsectioned"}</span>
    <Icon name="expand" size={18} />
  </button>
  {#if open}
    <div bind:this={list} class="list" role="listbox" aria-label="Section" style:top="{at.top}px" style:left="{at.left}px" style:width="{at.width}px">
      {#each home.sections as s (s.id)}
        <button
          type="button"
          role="option"
          aria-selected={s.id === value}
          class={["opt", { on: s.id === value }]}
          title="Right-click or hold to rename or delete"
          dir="auto"
          onclick={() => pick(s)}
          oncontextmenu={(e) => {
            e.preventDefault();
            clearTimeout(hold);
            showMenu(s, e.currentTarget, e.clientX, e.clientY);
          }}
          onpointerdown={(e) => press(s, e)}
          onpointerup={release}
          onpointerleave={release}>{s.name}</button>
      {/each}
      <button type="button" class="opt add" onclick={() => { open = false; onnew(); }}>+ New section</button>
      {#if menu}
        <div class="menu" role="menu" style:left="{menu.x}px" style:top="{menu.y}px">
          <button type="button" role="menuitem" onclick={() => startRename(menu!.s)}><Icon name="edit" size={18} /> Rename</button>
          <button
            type="button"
            role="menuitem"
            class="danger"
            onclick={() => {
              deleting = menu!.s;
              menu = null;
            }}><Icon name="delete" size={18} /> Delete</button>
        </div>
      {/if}
    </div>
  {/if}
</div>

{#if renaming}
  <Dialog open title="Rename section" confirmText="Save" confirmEnabled={!!newName.trim() && newName.trim() !== renaming.name} onclose={() => (renaming = null)} onconfirm={rename} width={380}>
    <input class="field" aria-label="Section name" bind:value={newName} dir="auto" />
  </Dialog>
{/if}
{#if deleting}
  <Dialog open title="Delete section?" confirmText="Delete" destructive onclose={() => (deleting = null)} onconfirm={del} width={400}>
    <p>“{deleting.name}” is removed. Its tasks are kept and show under “Unsectioned”.</p>
  </Dialog>
{/if}

<style>
  .picker {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    text-align: start;
    cursor: pointer;
  }
  .list {
    position: fixed;
    z-index: 20;
    max-height: 260px;
    overflow: auto;
    padding: 6px;
    border-radius: 12px;
    background: var(--surface-container-highest);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
  }
  .opt {
    min-height: 38px;
    padding: 0 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .opt:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .opt.on {
    background: color-mix(in srgb, var(--primary) 18%, transparent);
    font-weight: 600;
  }
  .opt.add {
    color: var(--primary);
  }
  .menu {
    position: fixed;
    z-index: 21;
    min-width: 160px;
    padding: 6px;
    border-radius: 12px;
    background: var(--surface-container-high);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
    display: flex;
    flex-direction: column;
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 38px;
    padding: 0 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    text-align: start;
  }
  .menu button:hover {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  .menu .danger {
    color: var(--error);
  }
</style>
