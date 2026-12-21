<script lang="ts">
  // A trend line (the phone's TrendChart): logged days joined, gaps bridged, dashed target line.
  import { average, first, latest, logged, type TrendSeries } from "../data/trends";

  let { title, series, unit, color, showChange = false }: { title: string; series: TrendSeries; unit: string; color: string; showChange?: boolean } = $props();

  const fmt = (v: number | null) => (v === null ? "–" : v >= 100 ? String(Math.trunc(v)) : v.toFixed(1));
  const values = $derived(logged(series));
  const summary = $derived.by(() => {
    if (!values.length) return "No data";
    if (showChange && values.length > 1) {
      const change = (latest(series) ?? 0) - (first(series) ?? 0);
      return `${fmt(latest(series))} ${unit} (${change >= 0 ? "+" : ""}${fmt(change)})`;
    }
    return `avg ${fmt(average(series))} ${unit}` + (series.target !== null ? ` · target ${fmt(series.target)}` : "");
  });
  const W = 300, H = 90;
  const geo = $derived.by(() => {
    const all = [...values, ...(series.target !== null ? [series.target] : [])];
    const min = Math.min(...all), max = Math.max(...all);
    const span = max - min || 1;
    const n = series.points.length;
    const x = (i: number) => (n <= 1 ? 0 : (W * i) / (n - 1));
    const y = (v: number) => H - ((v - min) / span) * H * 0.9 - H * 0.05;
    const pts = series.points.flatMap((p, i) => (p.value === null ? [] : [[x(i), y(p.value)] as [number, number]]));
    return { pts, targetY: series.target !== null ? y(series.target) : null, r: n > 40 ? 1.6 : 3 };
  });
</script>

<div class="trend">
  <div class="row">
    <b class="spacer">{title}</b>
    <span class="small muted">{summary}</span>
  </div>
  {#if values.length < 2}
    <p class="small muted dim">Log at least two days to see a chart.</p>
  {:else}
    <svg viewBox="-4 -4 {W + 8} {H + 8}" preserveAspectRatio="none" role="img" aria-label="{title} chart, {summary}">
      {#if geo.targetY !== null}<line x1="0" x2={W} y1={geo.targetY} y2={geo.targetY} class="target" />{/if}
      <polyline points={geo.pts.map((p) => p.join(",")).join(" ")} style:stroke={color} vector-effect="non-scaling-stroke" />
      {#each geo.pts as [cx, cy]}<circle {cx} {cy} r={geo.r} style:fill={color} />{/each}
    </svg>
  {/if}
</div>

<style>
  .trend {
    margin-bottom: 16px;
  }
  .dim {
    opacity: 0.7;
  }
  svg {
    width: 100%;
    height: 90px;
    margin-top: 6px;
    overflow: visible;
  }
  polyline {
    fill: none;
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .target {
    stroke: var(--outline-variant);
    stroke-width: 1;
    stroke-dasharray: 5 5;
    vector-effect: non-scaling-stroke;
  }
</style>
