<script lang="ts">
  // Countdown: days, hours, minutes and seconds to a moment (CountdownMeta in secondaryContent). When it
  // arrives, the chime plays, the taskbar button flashes and confetti falls.
  import { jalaliOf, type Block } from "../../data/spaces";
  import { dateIdOf, formatClock, parseDateId, yearDateLabel } from "../../dates.svelte";
  import DatePicker from "../../ui/DatePicker.svelte";
  import Dialog from "../../ui/Dialog.svelte";
  import DateSystemToggle from "../DateSystemToggle.svelte";
  import { useEditor } from "../editorState.svelte";
  import { countdownMeta, parts } from "../dataBlocks";
  import { schedule } from "../timers";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const meta = $derived(countdownMeta(block));
  let now = $state(Date.now());
  const set = $derived(meta.targetTimeMillis > 0);
  const done = $derived(set && now >= meta.targetTimeMillis);
  const [d, h, m, s] = $derived(parts(meta.targetTimeMillis - now));
  let party = $state(false);

  $effect(() => {
    if (!set || done) return;
    const id = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(id);
  });
  $effect(() => {
    if (set && !done) schedule(`cd:${block.id}`, meta.targetTimeMillis);
  });
  // Confetti only when it arrives while you watch
  let wasDone: boolean | null = null;
  $effect(() => {
    if (wasDone === false && done) {
      party = true;
      setTimeout(() => (party = false), 3200);
    }
    wasDone = done;
  });

  let renameOpen = $state(false);
  let name = $state("");
  let dateOpen = $state(false);
  const jalali = $derived(jalaliOf(block));
  const pickFrom = $derived(meta.targetTimeMillis > 0 ? meta.targetTimeMillis : Date.now() + 86400000);
  const whenText = (ms: number) => `${yearDateLabel(dateIdOf(new Date(ms)), jalali, true)}, ${formatClock(ms)}`;
  function setTarget(day: string, time: string | null) {
    const [h, m] = (time ?? "09:00").split(":").map(Number);
    const d = parseDateId(day);
    d.setHours(h || 0, m || 0, 0, 0);
    save({ targetTimeMillis: d.getTime() });
  }
  const save = (patch: Partial<typeof meta>) => ed.update(block.id, { secondaryContent: JSON.stringify({ ...meta, ...patch }) });
  const confetti = Array.from({ length: 60 }, (_, i) => ({
    x: (Math.random() - 0.5) * 600,
    y: (Math.random() - 0.5) * 300,
    r: 5 + Math.random() * 15,
    c: ["#F44336", "#4CAF50", "#2196F3", "#FFEB3B", "#E91E63"][i % 5],
  }));
</script>

<div class="countdown">
  <div class="top">
    <b dir="auto">{meta.title || "Countdown"}</b>
    {#if !locked}
      <span class="spacer"></span>
      <button type="button" class="btn text small-btn" onclick={() => ((name = meta.title), (renameOpen = true))}>Rename</button>
      {#if set}<button type="button" class="btn text small-btn" onclick={() => (dateOpen = true)}>Change Target Date</button>{/if}
    {/if}
    <DateSystemToggle {block} />
  </div>
  {#if !set}
    {#if !locked}<button type="button" class="btn tonal" onclick={() => (dateOpen = true)}>Set Target Date & Time</button>{:else}<p class="small muted">No date set.</p>{/if}
  {:else if done}
    <p class="arrived" role="status">🎉 Time's up!</p>
    <p class="small muted">{whenText(meta.targetTimeMillis)}</p>
  {:else}
    <div class="boxes" role="timer" aria-label="{d} days {h} hours {m} minutes {s} seconds left">
      {#each [[d, "Days"], [h, "Hours"], [m, "Minutes"], [s, "Seconds"]] as [v, l], i}
        {#if i}<span class="colon">:</span>{/if}
        <div class="box"><b>{String(v).padStart(2, "0")}</b><span class="small muted">{l}</span></div>
      {/each}
    </div>
    <p class="small muted">until {whenText(meta.targetTimeMillis)}</p>
  {/if}
  {#if party}
    <div class="confetti" aria-hidden="true">
      {#each confetti as p}<i style:--x="{p.x}px" style:--y="{p.y}px" style:width="{p.r}px" style:height="{p.r}px" style:background={p.c}></i>{/each}
    </div>
  {/if}
</div>

<Dialog bind:open={renameOpen} title="Countdown Name" confirmEnabled={!!name.trim()} onconfirm={() => {
  save({ title: name.trim() });
  renameOpen = false;
}}>
  <input class="field" style="width:100%" bind:value={name} dir="auto" />
</Dialog>
<DatePicker bind:open={dateOpen} title="Set Target Date & Time" {jalali} value={dateIdOf(new Date(pickFrom))} time={formatClock(pickFrom)} onpick={setTarget} />

<style>
  .countdown {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    margin: 8px 0;
    padding: 14px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--primary) 7%, transparent);
    overflow: hidden;
  }
  .top {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 4px;
  }
  .small-btn {
    min-height: 28px;
    font-size: 0.8rem;
  }
  .boxes {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .box {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 64px;
    padding: 8px 6px;
    border-radius: 12px;
    background: var(--surface);
  }
  .box b {
    font-size: 1.7rem;
    font-variant-numeric: tabular-nums;
  }
  .colon {
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--on-surface-variant);
  }
  .arrived {
    font-size: 1.5rem;
    font-weight: 800;
    margin: 4px 0;
  }
  .confetti {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .confetti i {
    position: absolute;
    left: 50%;
    top: 50%;
    border-radius: 50%;
    animation: burst 3s cubic-bezier(0.2, 0.7, 0.4, 1) forwards;
  }
  @keyframes burst {
    to {
      transform: translate(var(--x), calc(var(--y) + 150px)) scale(0.5);
      opacity: 0;
    }
  }
</style>
