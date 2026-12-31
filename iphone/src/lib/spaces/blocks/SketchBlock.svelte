<script lang="ts">
  // Sketch: draw with the mouse or a pen. Strokes are saved the phone's way, as fractions of the canvas
  // ({color, width, points:[{x,y}]}, "ERASER" clears ink), so a drawing looks the same on both. The
  // canvas keeps the phone's shape (normal or tall) so nothing stretches; widths are phone pixels.
  import UiIcon from "../../ui/UiIcon.svelte";
  import type { Block } from "../../data/spaces";
  import Dialog from "../../ui/Dialog.svelte";
  import { useEditor } from "../editorState.svelte";

  interface Stroke {
    color: string;
    width: number;
    points: { x: number; y: number }[];
  }
  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const ERASER = "ERASER";
  const tall = $derived(block.secondaryContent === "tall");
  const strokes = $derived((block.sketchStrokes ?? []) as Stroke[]);
  /** The phone's canvas in pixels (300 or 520 dp at ~2.75 px each), the unit stroke widths use. */
  const phoneH = $derived(tall ? 1430 : 825);
  const COLORS = ["#000000", "#FFFFFF", "#F44336", "#FF9800", "#FFEB3B", "#4CAF50", "#2196F3", "#9C27B0", "#795548"];

  let color = $state("#000000");
  let width = $state(8);
  let canvas: HTMLCanvasElement | undefined = $state();
  let current: { x: number; y: number }[] | null = null;
  let clearAsk = $state(false);

  function draw() {
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const unit = h / phoneH;
    const all = current ? [...strokes, { color, width, points: current }] : strokes;
    for (const s of all) {
      if (!s.points?.length) continue;
      // Old phone sketches saved pixels, not fractions
      const px = (p: { x: number; y: number }) => (p.x > 1.5 || p.y > 1.5 ? [p.x * unit, p.y * unit] : [p.x * w, p.y * h]);
      ctx.globalCompositeOperation = s.color === ERASER ? "destination-out" : "source-over";
      ctx.strokeStyle = ctx.fillStyle = s.color === ERASER ? "#000" : s.color;
      ctx.lineWidth = Math.max(1, s.width * unit);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const [x0, y0] = px(s.points[0]);
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(x0, y0, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      for (const p of s.points.slice(1)) ctx.lineTo(...(px(p) as [number, number]));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }
  // Sharp on any display scale
  $effect(() => {
    if (!canvas) return;
    const fit = () => {
      const r = canvas!.getBoundingClientRect();
      canvas!.width = Math.round(r.width * devicePixelRatio);
      canvas!.height = Math.round(r.height * devicePixelRatio);
      draw();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  });
  $effect(() => {
    void strokes;
    void tall;
    draw();
  });

  const at = (e: PointerEvent) => {
    const r = canvas!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  function down(e: PointerEvent) {
    if (locked || e.button !== 0) return;
    canvas!.setPointerCapture(e.pointerId);
    current = [at(e)];
    draw();
  }
  function moveP(e: PointerEvent) {
    if (!current) return;
    for (const ev of e.getCoalescedEvents?.() ?? [e]) current.push(at(ev));
    draw();
  }
  function up() {
    if (!current) return;
    const round = (n: number) => Math.round(n * 10000) / 10000;
    const stroke: Stroke = { color, width, points: current.map((p) => ({ x: round(p.x), y: round(p.y) })) };
    current = null;
    ed.update(block.id, (b) => ({ ...b, sketchStrokes: [...(b.sketchStrokes ?? []), stroke] }));
  }
</script>

<div class="sketch">
  {#if !locked}
    <div class="tools" role="toolbar" aria-label="Sketch tools">
      {#each COLORS as c}
        <button type="button" class={["sw", { on: color === c }]} style:background={c} aria-label="Colour {c}" title={c} onclick={() => (color = c)}></button>
      {/each}
      <label class="sw custom" title="Custom colour">
        <input type="color" aria-label="Custom colour" value={color === ERASER ? "#000000" : color} oninput={(e) => (color = e.currentTarget.value.toUpperCase())} />
      </label>
      <button type="button" class={["tool", { on: color === ERASER }]} aria-label="Eraser" title="Eraser" onclick={() => (color = ERASER)}><UiIcon name="eraser" size={18} /></button>
      <label class="size" title="Brush size">
        <input type="range" min="2" max="40" step="1" aria-label="Brush size" bind:value={width} />
        <span class="dot" style:width="{4 + width / 2}px" style:height="{4 + width / 2}px" style:background={color === ERASER ? "#bbb" : color}></span>
      </label>
      <span class="spacer"></span>
      <button type="button" class="tool" aria-label="Undo stroke" title="Undo stroke" disabled={!strokes.length} onclick={() => ed.update(block.id, (b) => ({ ...b, sketchStrokes: b.sketchStrokes.slice(0, -1) }))}>↶</button>
      <button type="button" class="tool" aria-label={tall ? "Normal size" : "Tall canvas"} title={tall ? "Normal size" : "Tall canvas"} onclick={() => ed.update(block.id, { secondaryContent: tall ? "" : "tall" })}>{tall ? "▭" : "▯"}</button>
      <button type="button" class="tool" aria-label="Clear" title="Clear" disabled={!strokes.length} onclick={() => (clearAsk = true)}><UiIcon name="delete-outline" size={18} /></button>
    </div>
  {/if}
  <canvas
    bind:this={canvas}
    class={{ tall, locked }}
    aria-label="Drawing, {strokes.length} strokes"
    onpointerdown={down}
    onpointermove={moveP}
    onpointerup={up}
    onpointercancel={up}></canvas>
</div>

<Dialog bind:open={clearAsk} title="Clear the drawing?" confirmText="Clear" destructive onconfirm={() => {
  ed.update(block.id, { sketchStrokes: [] });
  clearAsk = false;
}}>
  <p>The page's Undo button can bring it back.</p>
</Dialog>

<style>
  .sketch {
    margin: 6px 0;
    max-width: 640px;
  }
  .tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: 6px;
  }
  .sw {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--on-surface) 25%, transparent);
    padding: 0;
    position: relative;
    overflow: hidden;
  }
  .sw.on,
  .tool.on {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .custom {
    background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
    cursor: pointer;
  }
  .custom input {
    opacity: 0;
    position: absolute;
    inset: 0;
    cursor: pointer;
  }
  .tool {
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 8px;
    background: color-mix(in srgb, var(--on-surface) 9%, transparent);
    color: var(--on-surface);
    font-size: 1.05rem;
  }
  .tool:disabled {
    opacity: 0.4;
  }
  .size {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .size input {
    width: 80px;
  }
  .dot {
    border-radius: 50%;
    display: inline-block;
  }
  canvas {
    display: block;
    width: 100%;
    aspect-ratio: 1.23;
    border: 1px solid color-mix(in srgb, var(--on-surface) 15%, transparent);
    border-radius: 12px;
    background: #fafafa;
    cursor: crosshair;
    touch-action: none;
  }
  canvas.tall {
    aspect-ratio: 0.71;
  }
  canvas.locked {
    cursor: default;
  }
</style>
