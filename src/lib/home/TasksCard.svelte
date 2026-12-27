<script lang="ts">
  // Tasks & Deadlines: quick add, sections (fold, delete), list or board, done tasks visible for the day.
  import { clock, shortDateLabel } from "../dates.svelte";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { untrack } from "svelte";
  import { prefs } from "../prefs.svelte";
  import { decodeList, remove, save } from "../data/live.svelte";
  import { deleteTask, quickAdd, restoreTask, setStatus, STATUSES, taskOrder, toggleDone, toggleSubtask, visibleToday, type SubTask, type Task, type TaskSection } from "../data/tasks";
  import { rightClick } from "../ui/rightClick.svelte";
  import Card from "../ui/Card.svelte";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { isRtl } from "../ui/rtl";
  import { snackbar } from "../ui/snackbar.svelte";
  import TaskEditor from "./TaskEditor.svelte";
  import { home } from "./homeData.svelte";

  // Priority 3 is a deeper amber than the phone's yellow, so it shows on the light theme too
  const PRIORITY_COLORS = ["var(--outline)", "#4CAF50", "#8BC34A", "#F9A825", "#FF9800", "#F44336"];
  const UNSECTIONED = -1;

  let editorOpen = $state(false);
  let editing = $state<Task | null>(null);
  let quick = $state("");
  let collapsed = $state<number[]>([]);
  let deleteSection = $state<TaskSection | null>(null);
  let deleteOpen = $state(false);

  // Ctrl+N on this page
  $effect(() => {
    const onNew = () => edit(null);
    window.addEventListener("loom:new", onNew);
    return () => window.removeEventListener("loom:new", onNew);
  });
  // /?task=ID (a task found with Ctrl+K) opens it in the editor
  $effect(() => {
    const id = Number(page.url.searchParams.get("task"));
    const t = id ? home.tasks.find((x) => x.id === id) : undefined;
    if (!t) return;
    untrack(() => {
      edit(t);
      goto("/", { replaceState: true, keepFocus: true, noScroll: true });
    });
  });

  const kanban = $derived(prefs.bool("tasks_kanban"));
  const hiddenDone = $derived(home.doneHidden);
  const showAllDone = $derived(home.showAllDone);
  const tasks = $derived(home.tasks.filter((t) => showAllDone || visibleToday(t)).sort(taskOrder));
  // A long section shows its first tasks; "Show more" adds the next ones (thousands of rows made Home slow)
  const STEP = 25;
  let more = $state<Record<number, number>>({});
  const limitOf = (id: number) => more[id] ?? STEP;
  const groups = $derived.by(() => {
    const known = new Set(home.sections.map((s) => s.id));
    const g = home.sections.map((s) => ({ section: s, tasks: tasks.filter((t) => t.sectionId === s.id) }));
    const orphans = tasks.filter((t) => !known.has(t.sectionId));
    if (orphans.length) g.push({ section: { id: UNSECTIONED, name: "Unsectioned", orderIndex: 1e9 }, tasks: orphans });
    return g.filter((x) => x.tasks.length);
  });

  function edit(t: Task | null) {
    editing = t;
    editorOpen = true;
  }
  async function submitQuick() {
    if (!quick.trim()) return;
    await quickAdd(quick);
    quick = "";
  }
  async function tick(t: Task) {
    const saved = await toggleDone(t);
    // Undo opens it again the same way "Mark not done" does (a recurring task's next copy goes)
    if (!t.isCompleted) snackbar.undo(`“${t.title}” done`, () => setStatus(saved, t.status));
  }
  async function confirmDeleteSection() {
    const gone = deleteSection;
    deleteOpen = false;
    if (!gone) return;
    await remove("task_sections", { id: gone.id });
    // Its tasks keep their section, so bringing the section back puts them all back under it
    snackbar.undo(`Section “${gone.name}” deleted`, () => save("task_sections", gone));
  }
  /** A status change from the board or a menu: finishing a task offers Undo, as ticking it does */
  async function moveTo(t: Task, status: string) {
    const saved = await setStatus(t, status);
    if (status === "DONE" && !t.isCompleted) snackbar.undo(`“${t.title}” done`, () => setStatus(saved, t.status));
  }
  // Subtasks stay folded under their task until its count is clicked
  let openSubs = $state<number[]>([]);
  const toggleSubs = (id: number) => (openSubs = openSubs.includes(id) ? openSubs.filter((x) => x !== id) : [...openSubs, id]);
  /** A task's tags with their colours (a tag deleted since shows grey) */
  const tagsOf = (task: Task) =>
    decodeList<string>(task.tagsJson).map((name) => ({ name, color: home.tags.find((g) => g.name === name)?.colorHex ?? "var(--outline)" }));
  // ---- Right-click (or hold) a task or a section
  async function removeTask(t: Task) {
    await deleteTask(t);
    snackbar.undo(`Deleted “${t.title}”`, () => restoreTask(t));
  }
  const taskItems = (t: Task) => [
    { label: "Edit", run: () => edit(t) },
    { label: t.isCompleted ? "Mark not done" : "Mark done", run: () => tick(t) },
    ...STATUSES.filter((s) => s !== t.status).map((s) => ({ label: `Move to ${s[0] + s.slice(1).toLowerCase()}`, run: () => moveTo(t, s) })),
    { label: "Duplicate", run: async () => { await save("tasks", { ...t, id: 0, title: `${t.title} (copy)` }); snackbar.show("Task duplicated"); } },
    { label: "Delete", danger: true, run: () => removeTask(t) },
  ];
  let renaming = $state<TaskSection | null>(null);
  let newName = $state("");
  const sectionItems = (s: TaskSection) => [
    { label: collapsed.includes(s.id) ? "Unfold" : "Fold", run: () => (collapsed = collapsed.includes(s.id) ? collapsed.filter((x) => x !== s.id) : [...collapsed, s.id]) },
    s.id !== UNSECTIONED && { label: "Rename", run: () => { newName = s.name; renaming = s; } },
    s.id !== UNSECTIONED && { label: "Delete", danger: true, run: () => { deleteSection = s; deleteOpen = true; } },
  ];
  const nextStatus = (s: string) => (s === "TO DO" ? "IN PROGRESS" : s === "IN PROGRESS" ? "DONE" : "TO DO");
</script>

<Card title="Tasks & Deadlines">
  {#snippet action()}
    <button
      class="icon-btn"
      style:color="var(--primary)"
      aria-label={kanban ? "Show as list" : "Show as board"}
      title={kanban ? "Show as list" : "Show as board"}
      onclick={() => prefs.set("tasks_kanban", "bool", !kanban)}><Icon name={kanban ? "list" : "kanban"} /></button>
    <button class="btn" onclick={() => edit(null)}>+ Add Task</button>
  {/snippet}

  <form
    class="row quick"
    onsubmit={(e) => {
      e.preventDefault();
      submitQuick();
    }}>
    <input class="field" placeholder="Add a task for today…" aria-label="Add a task for today" bind:value={quick} dir="auto" />
    <button class="icon-btn" type="submit" disabled={!quick.trim()} aria-label="Add task for today"><Icon name="add" /></button>
  </form>

  {#if groups.length === 0}
    <p class="muted">No tasks here yet.</p>
  {/if}
  {#each groups as { section, tasks: list } (section.id)}
    {@const folded = collapsed.includes(section.id)}
    <div class="section">
      <div class="section-head" {@attach rightClick(() => sectionItems(section), `Section ${section.name}`)}>
        <button
          class="fold"
          aria-expanded={!folded}
          onclick={() => (collapsed = folded ? collapsed.filter((x) => x !== section.id) : [...collapsed, section.id])}>
          <Icon name={folded ? "chevronRight" : "expand"} size={20} />
          <span class="name" dir="auto">{section.name}</span>
          <span class="small muted">{list.filter((t) => !t.isCompleted).length}</span>
        </button>
        <hr />
        {#if section.id !== UNSECTIONED}
          <button
            class="icon-btn del"
            aria-label="Delete section {section.name}"
            title="Delete section"
            onclick={() => {
              deleteSection = section;
              deleteOpen = true;
            }}><Icon name="delete" size={18} /></button>
        {/if}
      </div>
      {#if !folded}
        {#if kanban}
          <div class="board">
            {#each STATUSES as status}
              {@const col = list.filter((t) => t.status === status)}
              <div class="column">
                <p class="small muted col-title">{status}</p>
                {#each col.slice(0, limitOf(section.id)) as t (t.id)}
                  {@const ksubs = decodeList<SubTask>(t.subtasksJson)}
                  {@const overdue = !t.isCompleted && !!t.targetDate && t.targetDate < clock.today}
                  <!-- The same facts as the list: priority, overdue, repeating, subtasks, done -->
                  <div class={["kcard", { done: t.isCompleted }]} style:--prio={PRIORITY_COLORS[t.priority] ?? "var(--outline)"} {@attach rightClick(() => taskItems(t), "Task options")}>
                    <div class="khead">
                      <button class="ktitle" onclick={() => edit(t)} dir="auto">{t.title}</button>
                      <button class="icon-btn mini" role="checkbox" aria-checked={t.isCompleted} aria-label={t.isCompleted ? "Mark not done" : "Mark done"} onclick={() => tick(t)}>
                        <Icon name={t.isCompleted ? "checkCircle" : "circle"} size={18} />
                      </button>
                    </div>
                    <p class="small kmeta" class:overdue>
                      {#if t.targetDate}<span>{overdue ? "Overdue · " : ""}{shortDateLabel(t.targetDate)}</span>{/if}
                      {#if t.isRecurring}<span>↻</span>{/if}
                      {#if ksubs.length}<span>{ksubs.filter((x) => x.isCompleted).length}/{ksubs.length}</span>{/if}
                    </p>
                    {@render tagRow(t)}
                    <div class="row">
                      <button class="icon-btn" aria-label="Move back" disabled={status === "TO DO"} onclick={() => moveTo(t, STATUSES[STATUSES.indexOf(status) - 1])}
                        ><Icon name="chevronLeft" size={18} /></button>
                      <span class="spacer"></span>
                      <button class="icon-btn" aria-label="Move forward" disabled={status === "DONE"} onclick={() => moveTo(t, STATUSES[STATUSES.indexOf(status) + 1])}
                        ><Icon name="chevronRight" size={18} /></button>
                    </div>
                  </div>
                {/each}
                {#if col.length > limitOf(section.id)}
                  <button class="btn text more" onclick={() => (more[section.id] = limitOf(section.id) + STEP)}>Show more ({col.length - limitOf(section.id)})</button>
                {/if}
              </div>
            {/each}
          </div>
        {:else}
          {#each list.slice(0, limitOf(section.id)) as t (t.id)}
            {@const subs = decodeList<SubTask>(t.subtasksJson)}
            <div class={["task", { done: t.isCompleted }]} {@attach rightClick(() => taskItems(t), "Task options")}>
              <span class="prio" style:background={PRIORITY_COLORS[t.priority] ?? "var(--outline)"}></span>
              <button class="body" dir={isRtl(t.title) ? "rtl" : undefined} onclick={() => edit(t)}>
                <span class="title" dir="auto">{t.title}</span>
                <span class="meta small">
                  {#if t.targetDate}
                    <span style:color={!t.isCompleted && t.targetDate < clock.today ? "var(--error)" : undefined}>
                      {!t.isCompleted && t.targetDate < clock.today ? "Overdue · " : ""}{shortDateLabel(t.targetDate)}
                    </span>
                  {:else}<span>No Deadline</span>{/if}
                  {#if t.isRecurring}<span>↻</span>{/if}
                </span>
                {@render tagRow(t)}
              </button>
              {#if subs.length}
                <button class="subs-count small" aria-expanded={openSubs.includes(t.id)} aria-label="Subtasks {subs.filter((s) => s.isCompleted).length} of {subs.length}" title={openSubs.includes(t.id) ? "Fold subtasks" : "Show subtasks"} onclick={() => toggleSubs(t.id)}>
                  {subs.filter((s) => s.isCompleted).length}/{subs.length} <span class="caret" class:open={openSubs.includes(t.id)}>▾</span>
                </button>
              {/if}
              <button class="status chip" title="Change status" onclick={() => moveTo(t, nextStatus(t.status))}>{t.status}</button>
              <button class="icon-btn" role="checkbox" aria-checked={t.isCompleted} aria-label={t.isCompleted ? "Mark not done" : "Mark done"} onclick={() => tick(t)}>
                <Icon name={t.isCompleted ? "checkCircle" : "circle"} />
              </button>
            </div>
            {#if subs.length && !t.isCompleted && openSubs.includes(t.id)}
              <div class="subs">
                {#each subs as s (s.id)}
                  <label class="row small">
                    <input type="checkbox" checked={s.isCompleted} onchange={() => toggleSubtask(t.id, s.id)} />
                    <span class={{ struck: s.isCompleted }} dir="auto">{s.title}</span>
                  </label>
                {/each}
              </div>
            {/if}
          {/each}
          {#if list.length > limitOf(section.id)}
            <button class="btn text more" onclick={() => (more[section.id] = limitOf(section.id) + STEP)}>
              Show {Math.min(STEP, list.length - limitOf(section.id))} more of {list.length - limitOf(section.id)}
            </button>
          {/if}
        {/if}
      {/if}
    </div>
  {/each}
  {#if hiddenDone > 0 || showAllDone}
    <button class="btn text" onclick={() => (home.showAllDone = !showAllDone)}>
      {showAllDone ? "Hide older completed" : `Show completed (${hiddenDone})`}
    </button>
  {/if}
</Card>

{#snippet tagRow(task: Task)}
  {@const list = tagsOf(task)}
  {#if list.length}
    <span class="tags" aria-label="Tags">
      {#each list as g (g.name)}<span class="tag" style:--tag={g.color} dir="auto">{g.name}</span>{/each}
    </span>
  {/if}
{/snippet}

<TaskEditor bind:open={editorOpen} task={editing} />

{#if renaming}
  <Dialog open title="Rename section" confirmText="Save" confirmEnabled={!!newName.trim() && newName.trim() !== renaming.name} onclose={() => (renaming = null)}
    onconfirm={async () => { await save("task_sections", { ...renaming!, name: newName.trim() }); renaming = null; }} width={380}>
    <input class="field" aria-label="Section name" bind:value={newName} dir="auto" />
  </Dialog>
{/if}

<Dialog bind:open={deleteOpen} title="Delete section?" confirmText="Delete" destructive onconfirm={confirmDeleteSection}>
  <p>“{deleteSection?.name}” is removed. Its tasks are kept and show under “Unsectioned”.</p>
</Dialog>

<style>
  .quick {
    margin-bottom: 12px;
  }
  .section {
    margin-bottom: 10px;
  }
  .section-head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .fold {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 6px 0 0;
    border: none;
    background: transparent;
    color: var(--primary);
  }
  .fold .name {
    font-weight: 600;
  }
  hr {
    flex: 1;
    border: none;
    border-top: 1px solid var(--outline-variant);
  }
  .del {
    opacity: 0;
  }
  .section-head:hover .del,
  .del:focus-visible {
    opacity: 1;
  }
  .task {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 0;
  }
  .prio {
    width: 4px;
    height: 36px;
    border-radius: 2px;
    flex: none;
  }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    border: none;
    background: transparent;
    text-align: start;
    padding: 2px 0;
  }
  .title {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .meta {
    display: flex;
    gap: 10px;
    color: var(--on-surface-variant);
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 3px;
  }
  .tag {
    font-size: 0.72rem;
    line-height: 1;
    padding: 3px 8px;
    border-radius: 999px;
    color: var(--on-surface);
    background: color-mix(in srgb, var(--tag) 28%, transparent);
    border: 1px solid color-mix(in srgb, var(--tag) 60%, transparent);
  }
  .done .title {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .status {
    font-size: 0.72rem;
    min-height: 26px;
    padding: 0 8px;
  }
  .task .icon-btn {
    color: var(--primary);
  }
  .subs {
    margin: -2px 0 6px 18px;
  }
  .subs label {
    min-height: 28px;
    cursor: pointer;
  }
  .struck {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .board {
    display: grid;
    grid-template-columns: repeat(3, minmax(140px, 1fr));
    gap: 10px;
    overflow-x: auto;
  }
  .column {
    background: var(--surface-container-high);
    border-radius: 16px;
    padding: 8px;
  }
  .col-title {
    font-weight: 600;
    margin: 0 4px 6px;
  }
  .kcard {
    background: var(--surface);
    border-radius: 12px;
    border-left: 4px solid var(--prio);
    padding: 8px;
    margin-bottom: 8px;
    min-width: 0;
  }
  .khead {
    display: flex;
    align-items: flex-start;
    gap: 4px;
  }
  .ktitle {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    padding: 0;
    text-align: start;
    font-weight: 500;
    /* A long word or link wraps and stops after three lines, inside the card */
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .kcard.done .ktitle {
    text-decoration: line-through;
    color: var(--on-surface-variant);
  }
  .kcard .icon-btn.mini {
    width: 26px;
    height: 26px;
    color: var(--primary);
  }
  .kmeta {
    display: flex;
    gap: 8px;
    margin: 2px 0 0;
    color: var(--on-surface-variant);
  }
  .kmeta.overdue {
    color: var(--error);
  }
  .subs-count {
    border: none;
    background: transparent;
    color: var(--on-surface-variant);
    padding: 2px 6px;
    border-radius: 8px;
    white-space: nowrap;
  }
  .subs-count:hover {
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .subs-count .caret {
    display: inline-block;
    transition: transform 0.15s;
  }
  .subs-count .caret.open {
    transform: rotate(180deg);
  }
  input[type="checkbox"] {
    accent-color: var(--primary);
  }
</style>
