<script lang="ts">
  // Pomodoro timer: focus and break sessions with a ring, saved the phone's way (endsAt while running,
  // remainingSec when paused). At the end the phone's chime plays and the taskbar button flashes. An
  // ambient sound (the phone's lofi, airplane, rain or cafe) can play while it runs.
  import type { Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { useEditor } from "../editorState.svelte";
  import { timeLeft, timerMeta, type TimerMeta } from "../dataBlocks";
  import { cancel, schedule } from "../timers";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.readOnly || block.isLocked);
  const meta = $derived(timerMeta(block));
  const work = $derived(meta.mode !== "BREAK");
  const max = $derived((work ? meta.workMin : meta.breakMin) * 60);
  const running = $derived(meta.endsAt > 0);
  let now = $state(Date.now());
  const left = $derived(timeLeft(meta, now));
  const save = (m: TimerMeta) => ed.update(block.id, { secondaryContent: JSON.stringify(m) });

  $effect(() => {
    if (!running) return;
    const id = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(id);
  });
  // Ring at the end (also if this page is closed by then); here, the stored state becomes "finished"
  $effect(() => {
    if (running) schedule(block.id, meta.endsAt);
  });
  $effect(() => {
    if (running && now >= meta.endsAt) save({ ...meta, endsAt: 0, remainingSec: 0 });
  });

  function toggle() {
    now = Date.now();
    if (running) {
      cancel(block.id);
      save({ ...meta, endsAt: 0, remainingSec: left });
    } else {
      const from = left > 0 ? left : max;
      save({ ...meta, endsAt: Date.now() + from * 1000, remainingSec: -1 });
    }
  }
  function setMode(w: boolean) {
    cancel(block.id);
    save({ ...meta, mode: w ? "WORK" : "BREAK", endsAt: 0, remainingSec: -1 });
  }
  const reset = () => setMode(work);
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const R = 70;
  const C = 2 * Math.PI * R;

  // ---- Lengths
  let lengthsOpen = $state(false);
  let focusMin = $state(25);
  let breakMin = $state(5);
  const okLen = (n: number) => Number.isInteger(n) && n >= 1 && n <= 600;

  // ---- Ambient sound (only while running; one file at a time, loaded when picked)
  const SOUNDS = ["None", "Lofi", "Airplane", "Rain", "Cafe"];
  let ambient = $state("None");
  let volume = $state(0.5);
  let player: HTMLAudioElement | null = null;
  $effect(() => {
    const play = running && ambient !== "None";
    if (!play) {
      player?.pause();
      return;
    }
    const src = `/sounds/${ambient.toLowerCase()}.mp3`;
    if (!player || !player.src.endsWith(src)) {
      player?.pause();
      player = new Audio(src);
      player.loop = true;
    }
    player.volume = volume;
    player.play().catch(() => {});
  });
  $effect(() => () => {
    player?.pause();
    player = null;
  });
</script>

<div class={["timer", { brk: !work }]}>
  <div class="modes" role="radiogroup" aria-label="Session">
    <button type="button" role="radio" aria-checked={work} class={{ on: work }} disabled={locked} onclick={() => setMode(true)}>Focus</button>
    <button type="button" role="radio" aria-checked={!work} class={{ on: !work }} disabled={locked} onclick={() => setMode(false)}>Break</button>
  </div>
  <div class="ring" role="timer" aria-label="{work ? 'Focus' : 'Break'} {mmss(left)} left">
    <svg viewBox="0 0 160 160" aria-hidden="true">
      <circle cx="80" cy="80" r={R} class="track" />
      <circle cx="80" cy="80" r={R} class="fill" stroke-dasharray={C} stroke-dashoffset={C * (1 - (max ? left / max : 0))} />
    </svg>
    <div class="mid">
      <b class="time">{mmss(left)}</b>
      <span class="small muted">{left === 0 ? (work ? "Time for a break" : "Break is over") : work ? "Focus" : "Break"}</span>
    </div>
  </div>
  {#if !locked}
    <div class="ctrls">
      <button type="button" class="btn" onclick={toggle}>{running ? "Pause" : left === 0 ? "Restart" : left < max ? "Resume" : "Start"}</button>
      <button type="button" class="btn tonal" onclick={reset}>Reset</button>
      <button type="button" class="btn text" onclick={() => ((focusMin = meta.workMin), (breakMin = meta.breakMin), (lengthsOpen = true))}>Set lengths</button>
    </div>
    <div class="amb">
      <span class="small muted">Ambient</span>
      {#each SOUNDS as a}<button type="button" class={["pick", { on: ambient === a }]} onclick={() => (ambient = a)}>{a}</button>{/each}
      {#if ambient !== "None"}<input type="range" min="0" max="1" step="0.05" aria-label="Ambient volume" bind:value={volume} />{/if}
    </div>
  {/if}
</div>

<Dialog bind:open={lengthsOpen} title="Set lengths" confirmEnabled={okLen(focusMin) && okLen(breakMin)} onconfirm={() => {
  cancel(block.id);
  save({ ...meta, workMin: focusMin, breakMin: breakMin, endsAt: 0, remainingSec: -1 });
  lengthsOpen = false;
}}>
  <div class="len">
    <label>Focus minutes<input class="field" type="number" min="1" max="600" bind:value={focusMin} /></label>
    <label>Break minutes<input class="field" type="number" min="1" max="600" bind:value={breakMin} /></label>
  </div>
</Dialog>

<style>
  .timer {
    --c: var(--primary);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin: 8px 0;
    padding: 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--c) 7%, transparent);
  }
  .brk {
    --c: #4caf50;
  }
  .modes {
    display: flex;
    border-radius: 10px;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .modes button {
    border: none;
    background: transparent;
    padding: 6px 16px;
    border-radius: 10px;
  }
  .modes .on {
    background: var(--c);
    color: #fff;
  }
  .ring {
    position: relative;
    width: 170px;
    height: 170px;
  }
  svg {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  circle {
    fill: none;
    stroke-width: 10;
  }
  .track {
    stroke: color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .fill {
    stroke: var(--c);
    stroke-linecap: round;
    transition: stroke-dashoffset 0.25s linear;
  }
  .mid {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .time {
    font-size: 2rem;
    font-variant-numeric: tabular-nums;
  }
  .ctrls,
  .amb {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .pick {
    padding: 3px 10px;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 18%, transparent);
    background: transparent;
    font-size: 0.78rem;
  }
  .pick.on {
    background: var(--c);
    border-color: var(--c);
    color: #fff;
  }
  .amb input {
    width: 90px;
  }
  .len {
    display: flex;
    gap: 10px;
  }
  .len label {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.85rem;
  }
</style>
