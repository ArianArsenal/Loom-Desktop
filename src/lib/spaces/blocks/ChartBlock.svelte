<script lang="ts">
  import { rightClick } from "../../ui/rightClick.svelte";
  // Chart: bars, a line or a pie from "Label: value" lines (the block's text, as on the phone), with a
  // list of data points to edit below. Drawn as SVG.
  import type { Block } from "../../data/spaces";
  import { number } from "../../data/workouts";
  import { useEditor } from "../editorState.svelte";
  import { chartText, fmt, parseChart } from "../dataBlocks";

  let { block }: { block: Block } = $props();
  const ed = useEditor();
  const locked = $derived(ed.isReadOnly(block.id));
  const type = $derived(block.secondaryContent || "BAR");
  const points = $derived(parseChart(block.content));
  const PALETTE = ["#2196F3", "#4CAF50", "#FF9800", "#E91E63", "#9C27B0", "#00BCD4", "#FFC107", "#795548", "#607D8B", "#F44336"];
  const max = $derived(Math.max(1, ...points.map((p) => p[1])));
  const min = $derived(Math.min(0, ...points.map((p) => p[1])));
  const W = 520;
  const H = 220;
  const P = 28; // room for labels
  const x = (i: number) => P + ((W - P * 2) * (points.length === 1 ? 0.5 : i / (points.length - 1)));
  const y = (v: number) => H - P - ((H - P * 2) * (v - min)) / (max - min || 1);
  const save = (next: [string, number][]) => ed.update(block.id, { content: chartText(next) }, `chart:${block.id}`);
  const total = $derived(points.reduce((a, p) => a + Math.max(0, p[1]), 0));
  const slices = $derived.by(() => {
    let a = -Math.PI / 2;
    return points.map(([l, v], i) => {
      const share = total ? Math.max(0, v) / total : 0;
      const from = a;
      a += share * Math.PI * 2;
      return { l, v, i, from, to: a, share };
    });
  });
  const arc = (from: number, to: number) => {
    const r = 90;
    const cx = W / 2;
    const cy = H / 2;
    if (to - from >= Math.PI * 2 - 1e-6) return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
    const p = (t: number) => `${cx + r * Math.cos(t)} ${cy + r * Math.sin(t)}`;
    return `M ${cx} ${cy} L ${p(from)} A ${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${p(to)} Z`;
  };
</script>

<div class="chart-block">
  <div class="bar">
    <div class="types" role="radiogroup" aria-label="Chart type">
      {#each [["BAR", "Bars"], ["LINE", "Line"], ["PIE", "Pie"]] as [t, label]}
        <button type="button" role="radio" aria-checked={type === t} class={{ on: type === t }} disabled={locked} onclick={() => ed.update(block.id, { secondaryContent: t })}>{label}</button>
      {/each}
    </div>
  </div>
  {#if !points.length}
    <p class="small muted">Add data below to see the chart</p>
  {:else}
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="{type.toLowerCase()} chart of {points.length} points">
      {#if type === "PIE"}
        {#each slices as s}
          <path d={arc(s.from, s.to)} fill={PALETTE[s.i % PALETTE.length]}><title>{s.l}: {fmt(s.v)}</title></path>
        {/each}
      {:else}
        <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} class="axis" />
        {#if type === "BAR"}
          {@const bw = Math.min(48, ((W - P * 2) / points.length) * 0.6)}
          {#each points as [l, v], i}
            {@const cx = P + ((W - P * 2) * (i + 0.5)) / points.length}
            <rect x={cx - bw / 2} y={Math.min(y(v), y(0))} width={bw} height={Math.abs(y(0) - y(v))} rx="4" fill={PALETTE[i % PALETTE.length]}><title>{l}: {fmt(v)}</title></rect>
            <text x={cx} y={H - 8} class="lbl">{l}</text>
            <text x={cx} y={Math.min(y(v), y(0)) - 4} class="val">{fmt(v)}</text>
          {/each}
        {:else}
          <polyline points={points.map(([, v], i) => `${x(i)},${y(v)}`).join(" ")} class="line" />
          {#each points as [l, v], i}
            <circle cx={x(i)} cy={y(v)} r="4" class="pt"><title>{l}: {fmt(v)}</title></circle>
            <text x={x(i)} y={H - 8} class="lbl">{l}</text>
            <text x={x(i)} y={y(v) - 8} class="val">{fmt(v)}</text>
          {/each}
        {/if}
      {/if}
    </svg>
    {#if type === "PIE"}
      <div class="legend">
        {#each slices as s}<span><i style:background={PALETTE[s.i % PALETTE.length]}></i>{s.l} · {Math.round(s.share * 100)}%</span>{/each}
      </div>
    {/if}
  {/if}
  <p class="small muted head">Data Points</p>
  {#each points as [l, v], i}
    <div class="pointrow" {@attach rightClick(() => locked ? [] : [{ label: "Remove point", danger: true, run: () => save(points.filter((_, j) => j !== i)) }], `Point ${i + 1} options`)}>
      <input class="field" aria-label="Label {i + 1}" value={l} readonly={locked} dir="auto" oninput={(e) => save(points.map((p, j) => (j === i ? [e.currentTarget.value.replace(/[:,\n]/g, " "), p[1]] : p)))} />
      <input class="field num" aria-label="Value {i + 1}" inputmode="decimal" value={fmt(v)} readonly={locked} oninput={(e) => {
        const n = number(e.currentTarget.value);
        if (n !== null) save(points.map((p, j) => (j === i ? [p[0], n] : p)));
      }} />
      {#if !locked}<button type="button" class="btn text x" aria-label="Remove point {i + 1}" onclick={() => save(points.filter((_, j) => j !== i))}>✕</button>{/if}
    </div>
  {/each}
  {#if !locked}<button type="button" class="btn text" onclick={() => save([...points, [`Item ${points.length + 1}`, 0]])}>+ Add Data Point</button>{/if}
</div>

<style>
  .chart-block {
    margin: 6px 0;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--on-surface) 14%, transparent);
    border-radius: 12px;
  }
  .types {
    display: inline-flex;
    border-radius: 8px;
    background: color-mix(in srgb, var(--on-surface) 6%, transparent);
  }
  .types button {
    border: none;
    background: transparent;
    padding: 5px 12px;
    border-radius: 8px;
  }
  .types .on {
    background: var(--primary);
    color: var(--on-primary);
  }
  svg {
    display: block;
    width: 100%;
    max-width: 620px;
    margin: 8px auto;
  }
  .axis {
    stroke: color-mix(in srgb, var(--on-surface) 25%, transparent);
  }
  .line {
    fill: none;
    stroke: var(--primary);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .pt {
    fill: var(--primary);
  }
  .lbl,
  .val {
    font-size: 11px;
    text-anchor: middle;
    fill: var(--on-surface-variant);
  }
  .val {
    fill: var(--on-surface);
    font-weight: 600;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    justify-content: center;
    font-size: 0.82rem;
  }
  .legend i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 3px;
    margin-right: 5px;
  }
  .head {
    margin: 10px 0 4px;
  }
  .pointrow {
    display: flex;
    gap: 6px;
    margin-bottom: 4px;
  }
  .pointrow .field {
    flex: 1;
    min-height: 32px;
  }
  .pointrow .num {
    flex: 0 0 100px;
  }
  .x {
    min-height: 32px;
  }
</style>
