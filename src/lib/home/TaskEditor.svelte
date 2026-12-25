<script lang="ts">
  // New / Edit Task (the phone's task editor): details, deadline, status, priority, section, tags,
  // subtasks and repeat.
  import { untrack } from "svelte";
  import { clock, isJalali, shortDateLabel } from "../dates.svelte";
  import DatePicker from "../ui/DatePicker.svelte";
  import SectionPicker from "./SectionPicker.svelte";
  import { decodeList, save } from "../data/live.svelte";
  import { deleteTask, newSubtask, newTask, recurrenceWeekdays, restoreTask, saveEdited, STATUSES, type SubTask, type Task } from "../data/tasks";
  import Dialog from "../ui/Dialog.svelte";
  import Icon from "../ui/Icon.svelte";
  import { snackbar } from "../ui/snackbar.svelte";
  import { home } from "./homeData.svelte";
  import { createTag } from "../data/tags";
  import TagDialogs from "../diary/TagDialogs.svelte";
  import { rightClick } from "../ui/rightClick.svelte";
  import type { NoteTag } from "./homeData.svelte";

  let { open = $bindable(false), task = null }: { open?: boolean; task?: Task | null } = $props();

  let t = $state<Task>(newTask());
  let tags = $state<string[]>([]);
  let subtasks = $state<SubTask[]>([]);
  let newSub = $state("");
  let recCount = $state("1");
  let recType = $state("DAYS");
  let recDays = $state<number[]>([]);
  let confirmDelete = $state(false);
  let newSectionOpen = $state(false);
  let newSectionName = $state("");
  let newTagOpen = $state(false);
  let newTagName = $state("");
  let newTagColor = $state("#6B8E76");
  let pickDate = $state(false);

  // Fresh copy each time the editor opens (and only then: new tags or sections must not reset it)
  $effect(() => {
    if (!open) return;
    const base = untrack(() => (task ? { ...task } : newTask({ sectionId: home.sections[0]?.id ?? 1 })));
    t = base;
    tags = decodeList(base.tagsJson);
    subtasks = decodeList<SubTask>(base.subtasksJson);
    const parts = base.recurringInterval.split(" ");
    recCount = parts[0] && base.recurringInterval !== "NONE" ? parts[0] : "1";
    recType = parts[1] && parts[1] !== "DAILY" ? parts[1] : "DAYS";
    recDays = recurrenceWeekdays(base.recurringInterval);
    newSub = "";
  });

  const ISO_DAYS: [number, string][] = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]];
  const PRIORITY_COLORS = ["", "#4CAF50", "#8BC34A", "#FFEB3B", "#FF9800", "#F44336"];

  async function onSave() {
    if (!t.title.trim()) return;
    const count = Math.max(1, parseInt(recCount) || 1);
    const weekdays = recType === "WEEKS" && recDays.length ? " " + [...recDays].sort().join(",") : "";
    const done = t.status === "DONE";
    const edited: Task = {
      ...t,
      title: t.title.trim(),
      isCompleted: done,
      tagsJson: JSON.stringify(tags),
      subtasksJson: JSON.stringify(subtasks),
      recurringInterval: t.isRecurring ? `${count} ${recType}${weekdays}` : "NONE",
      // Re-saving an already-done task keeps its original completion time
      completionDateMillis: done ? (task?.isCompleted && task.completionDateMillis > 0 ? task.completionDateMillis : Date.now()) : 0,
    };
    await saveEdited(task, edited);
    open = false;
  }

  async function onDelete() {
    const old = task!;
    confirmDelete = false;
    open = false;
    await deleteTask(old);
    snackbar.undo(`Deleted “${old.title}”`, () => restoreTask(old));
  }

  async function addSection() {
    const s = await save<{ id: number }>("task_sections", { id: 0, name: newSectionName.trim(), orderIndex: home.sections.length });
    t.sectionId = s.id;
    newSectionOpen = false;
    newSectionName = "";
  }
  // Right-click or hold a tag to edit or delete it (Tasks keep their own tags)
  let tagDialogs: TagDialogs;
  const tagItems = (g: NoteTag) => [
    { label: "Edit", run: () => tagDialogs.openEdit(g, (to: string) => (tags = tags.map((x) => (x === g.name ? to : x)))) },
    { label: "Delete", danger: true, run: () => tagDialogs.confirmDelete(g, () => (tags = tags.filter((x) => x !== g.name))) },
  ];
  async function addTag() {
    const name = newTagName.trim();
    await createTag("task", name, newTagColor.toUpperCase());
    tags = [...tags, name];
    newTagOpen = false;
    newTagName = "";
  }
  function addSub() {
    if (!newSub.trim()) return;
    subtasks = [...subtasks, newSubtask(newSub.trim())];
    newSub = "";
  }
</script>

<Dialog bind:open title={task ? "Edit Task" : "New Task"} width={560} confirmEnabled={!!t.title.trim()} onconfirm={onSave}>
  {#snippet extra()}
    {#if task}<button type="button" class="btn text danger" onclick={() => (confirmDelete = true)}>Delete</button>{/if}
  {/snippet}
  <input class="field" placeholder="Title" bind:value={t.title} dir="auto" />
  <textarea class="field" rows="2" placeholder="Details (optional)" bind:value={t.description} dir="auto"></textarea>

  <div class="two">
    <div>
      <label class="field-label" for="deadline">Deadline</label>
      <div class="row">
        <button id="deadline" type="button" class="field date-btn" onclick={() => (pickDate = true)}>
          <span class="spacer">{t.targetDate ? shortDateLabel(t.targetDate) : "No deadline"}</span>
          <Icon name="calendar" size={18} />
        </button>
        {#if t.targetDate}<button type="button" class="btn text" onclick={() => (t.targetDate = "")}>Clear</button>{/if}
      </div>
      {#if t.targetDate}<p class="muted small">{shortDateLabel(t.targetDate, !isJalali())}</p>{/if}
    </div>
    <div>
      <label class="field-label" for="section">Section</label>
      <div class="row">
        <SectionPicker bind:value={t.sectionId} onnew={() => (newSectionOpen = true)} />
        <button type="button" class="icon-btn" aria-label="New section" title="New section" onclick={() => (newSectionOpen = true)}><Icon name="add" /></button>
      </div>
    </div>
  </div>

  <div>
    <span class="field-label">Status</span>
    <div class="chips">
      {#each STATUSES as s}
        <button type="button" class={["chip", { selected: t.status === s }]} onclick={() => (t.status = s)}>{s}</button>
      {/each}
    </div>
  </div>

  <div>
    <span class="field-label">Priority (1-5)</span>
    <div class="chips">
      {#each [1, 2, 3, 4, 5] as p}
        <button type="button" class={["chip", { selected: t.priority === p }]} onclick={() => (t.priority = p)}>
          <span class="dot" style:background={PRIORITY_COLORS[p]}></span>{p}
        </button>
      {/each}
    </div>
  </div>

  <div>
    <span class="field-label">Tags</span>
    <div class="chips">
      {#each home.tags as g (g.name)}
        <button
          type="button"
          class={["chip", { selected: tags.includes(g.name) }]}
          title="Right-click or hold to edit or delete"
          {@attach rightClick(() => tagItems(g), `Tag ${g.name}`)}
          onclick={() => (tags = tags.includes(g.name) ? tags.filter((x) => x !== g.name) : [...tags, g.name])}>
          <span class="dot" style:background={g.colorHex}></span>{g.name}
        </button>
      {/each}
      <button type="button" class="chip" onclick={() => (newTagOpen = true)}>+ New tag</button>
    </div>

  </div>

  <div>
    <span class="field-label">Subtasks</span>
    {#each subtasks as s, i (s.id)}
      <div class="row sub">
        <input type="checkbox" bind:checked={subtasks[i].isCompleted} aria-label="Done" />
        <span class="spacer" dir="auto">{s.title}</span>
        <button type="button" class="icon-btn" aria-label="Remove subtask" onclick={() => (subtasks = subtasks.filter((x) => x.id !== s.id))}>✕</button>
      </div>
    {/each}
    <div class="row">
      <input
        class="field"
        placeholder="Add a subtask"
        bind:value={newSub}
        dir="auto"
        onkeydown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addSub();
          }
        }} />
      <button type="button" class="btn tonal" onclick={addSub} disabled={!newSub.trim()}>Add</button>
    </div>
  </div>

  <label class="row repeat">
    <input type="checkbox" bind:checked={t.isRecurring} />
    <span>Repeat</span>
  </label>
  {#if t.isRecurring}
    <div class="row">
      <span>Every</span>
      <input class="field count" inputmode="numeric" bind:value={recCount} />
      <select class="field" bind:value={recType}>
        <option value="DAYS">days</option>
        <option value="WEEKS">weeks</option>
        <option value="MONTHS">months</option>
      </select>
    </div>
    {#if recType === "WEEKS"}
      <div class="chips">
        {#each ISO_DAYS as [n, label]}
          <button
            type="button"
            class={["chip", { selected: recDays.includes(n) }]}
            onclick={() => (recDays = recDays.includes(n) ? recDays.filter((d) => d !== n) : [...recDays, n])}>{label}</button>
        {/each}
      </div>
    {/if}
  {/if}
</Dialog>

<DatePicker
  bind:open={pickDate}
  title="Deadline"
  jalali={isJalali()}
  switchable
  value={t.targetDate}
  min={task?.targetDate && task.targetDate < clock.today ? task.targetDate : clock.today}
  onpick={(d) => (t.targetDate = d)} />

<Dialog bind:open={confirmDelete} title="Delete task?" confirmText="Delete" destructive onconfirm={onDelete}>
  <p>“{task?.title}” will be deleted.</p>
</Dialog>

<Dialog bind:open={newSectionOpen} title="New Section" confirmText="Add" confirmEnabled={!!newSectionName.trim()} onconfirm={addSection}>
  <input class="field" placeholder="Section name" bind:value={newSectionName} dir="auto" />
</Dialog>

<Dialog bind:open={newTagOpen} title="Create Tag" confirmText="Create" confirmEnabled={!!newTagName.trim()} onconfirm={addTag}>
  <input class="field" placeholder="Tag name" bind:value={newTagName} dir="auto" />
  <label class="row">Colour <input type="color" bind:value={newTagColor} /></label>
</Dialog>

<TagDialogs scope="task" bind:this={tagDialogs} />

<style>
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .date-btn {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
    text-align: start;
    cursor: pointer;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .sub {
    min-height: 36px;
  }
  .repeat {
    cursor: pointer;
  }
  .count {
    width: 70px;
  }
  input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
</style>
