<script lang="ts">
  // A goal tracker: its title, − / + by one, a bar to drag, and "Edit target & unit" (current, target,
  // unit such as Pages or kg). Stored like the phone: progress 0–1 plus {current, max, unit}.
  import { progressMeta, withProgress, type Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { useEditor } from "../editorState.svelte";
  import TextLine from "../TextLine.svelte";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const meta = $derived(progressMeta(block));
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));
  const label = $derived(meta.unit === "%" && meta.max === 100 ? `${Math.round(meta.current)}%` : `${fmt(meta.current)} / ${fmt(meta.max)} ${meta.unit}`.trim());
  const ratio = $derived(meta.max > 0 ? Math.min(1, Math.max(0, meta.current / meta.max)) : 0);
  const locked = $derived(ed.readOnly || block.isLocked);
  const set = (current: number) => ed.update(block.id, (b) => withProgress(b, { ...meta, current: Math.min(meta.max, Math.max(0, current)) }), `progress:${block.id}`);

  let editOpen = $state(false);
  let f = $state({ current: "", max: "", unit: "" });
  const num = (t: string) => {
    const v = Number(t.trim().replace(",", "."));
    return t.trim() && Number.isFinite(v) ? v : null;
  };
  const ok = $derived(num(f.current) !== null && (num(f.max) ?? 0) > 0 && num(f.current)! >= 0);
</script>

<div class="progress-block">
  <div class="head">
    <TextLine {block} placeholder="What are you tracking?" />
    {#if !locked}
      <button type="button" class="icon-btn mini" aria-label="One less" onclick={() => set(meta.current - 1)}>−</button>
    {/if}
    <b class="value" aria-live="polite">{label}</b>
    {#if !locked}
      <button type="button" class="icon-btn mini" aria-label="One more" onclick={() => set(meta.current + 1)}>+</button>
      <button
        type="button"
        class="btn text small-btn"
        onclick={() => {
          f = { current: fmt(meta.current), max: fmt(meta.max), unit: meta.unit };
          editOpen = true;
        }}>Edit</button>
    {/if}
  </div>
  <div class="bar" style:--p="{ratio * 100}%">
    <input
      type="range"
      min="0"
      max={meta.max}
      step={Number.isInteger(meta.max) ? 1 : 0.1}
      value={meta.current}
      disabled={locked}
      aria-label="Progress"
      aria-valuetext={label}
      oninput={(e) => set(Number(e.currentTarget.value))} />
  </div>
</div>

<Dialog
  bind:open={editOpen}
  title="Setup Goal Tracker"
  confirmText="Save Goal"
  confirmEnabled={ok}
  onconfirm={() => {
    const max = num(f.max)!;
    ed.update(block.id, (b) => withProgress(b, { current: Math.min(max, num(f.current)!), max, unit: f.unit.trim() }));
    editOpen = false;
  }}>
  <div class="two">
    <div>
      <label class="field-label" for="pg-cur">Current</label>
      <input id="pg-cur" class="field" inputmode="decimal" bind:value={f.current} />
    </div>
    <div>
      <label class="field-label" for="pg-max">Target</label>
      <input id="pg-max" class="field" inputmode="decimal" bind:value={f.max} />
    </div>
  </div>
  <label class="field-label" for="pg-unit">Unit Label (e.g., Pages, kg, $, %)</label>
  <input id="pg-unit" class="field" bind:value={f.unit} />
  {#if !ok}<p class="error-text">The target must be above 0, and the current amount 0 or more</p>{/if}
</Dialog>

<style>
  .progress-block {
    margin: 6px 0;
    padding: 10px 14px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--on-surface) 4%, transparent);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .head :global(.line) {
    font-weight: 600;
  }
  .value {
    color: var(--primary);
    font-size: 0.9rem;
    white-space: nowrap;
  }
  .icon-btn.mini {
    width: 28px;
    height: 28px;
    font-size: 1.1rem;
    color: var(--primary);
  }
  .small-btn {
    min-height: 28px;
    font-size: 0.8rem;
  }
  .bar {
    position: relative;
    height: 22px;
    margin-top: 4px;
  }
  .bar::before {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 7px;
    height: 8px;
    border-radius: 4px;
    background: linear-gradient(var(--primary), var(--primary)) left / var(--p) 100% no-repeat, color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .bar input {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .bar input:disabled {
    cursor: default;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
