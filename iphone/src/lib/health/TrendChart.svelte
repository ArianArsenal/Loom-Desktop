<script lang="ts">
  // A trend line (the phone's TrendChart): logged days joined, gaps bridged, dashed target line, a few
  // dates underneath and the value of the day under the pointer. Drawn at the card's real width, so
  // the dots stay round. `partialToday`: today isn't over (calories, water…), so it's drawn hollow and
  // left out of the average.
  import { shortDateLabel } from "../dates.svelte";
  import { first, latest, type TrendSeries } from "../data/trends";

  let {
    title,
    series,
    unit,
    color,
    showChange = false,
    partialToday = false,
  }: { title: string; series: TrendSeries; unit: string; color: string; showChange?: boolean; partialToday?: boolean } = $props();

  /** Thousands separators, one decimal under 100 */
  const fmt = (v: number | null) => (v === null ? "–" : v >= 100 ? Math.trunc(v).toLocaleString() : (Math.round(v * 10) / 10).toLocaleString());
  const values = $derived(series.points.map((p) => p.value).filter((v): v is number => v !== null));
  const lastIndex = $derived(series.points.length - 1);
  // The average leaves out today while it's still going
  const averaged = $derived(series.points.filter((p, i) => p.value !== null && !(partialToday && i === lastIndex)).map((p) => p.value as number));
  const summary = $derived.by(() => {
    if (!values.length) return "No data";
    if (showChange && values.length > 1) {
      const change = (latest(series) ?? 0) - (first(series) ?? 0);
      return `${fmt(latest(series))} ${unit} (${change >= 0 ? "+" : ""}${fmt(change)})`;
    }
    const avg = averaged.length ? averaged.reduce((a, b) => a + b, 0) / averaged.length : null;
    return `avg ${fmt(avg)} ${unit}` + (series.target !== null ? ` · target ${fmt(series.target)}` : "");
  });

  let width = $state(300);
  const H = 90;
  const PAD = 6;
  const geo = $derived.by(() => {
    const W = Math.max(60, width);
    const all = [...values, ...(series.target !== null ? [series.target] : [])];
    const min = Math.min(...all), max = Math.max(...all);
    const span = max - min || 1;
    const n = series.points.length;
    const x = (i: number) => (n <= 1 ? W / 2 : PAD + ((W - PAD * 2) * i) / (n - 1));
    const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);
    const pts = series.points.flatMap((p, i) => (p.value === null ? [] : [{ i, cx: x(i), cy: y(p.value), v: p.value, date: p.date }]));
    return { W, x, pts, targetY: series.target !== null ? y(series.target) : null, r: n > 40 ? 2 : 3.2 };
  });
  // Dates under the chart: the first day, the middle one and the last
  const ticks = $derived(series.points.length ? [0, Math.floor(lastIndex / 2), lastIndex].map((i) => ({ i, label: shortDateLabel(series.points[i].date) })) : []);

  // The day under the pointer
  let hover = $state<{ cx: number; cy: number; v: number; date: string } | null>(null);
  function onmove(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = geo.pts[0];
    for (const p of geo.pts) if (Math.abs(p.cx - px) < Math.abs(best.cx - px)) best = p;
    hover = best ?? null;
  }
</script>

<div class="trend">
  <div class="row">
    <b class="spacer">{title}</b>
    <span class="small muted">{summary}</span>
  </div>
  {#if values.length < 2}
    <p class="small muted dim">Log at least two days to see a chart.</p>
  {:else}
    <div class="plot" bind:clientWidth={width}>
      <svg width={geo.W} height={H} role="img" aria-label="{title} chart, {summary}" onpointermove={onmove} onpointerleave={() => (hover = null)}>
        {#if geo.targetY !== null}<line x1="0" x2={geo.W} y1={geo.targetY} y2={geo.targetY} class="target" />{/if}
        <polyline points={geo.pts.map((p) => `${p.cx},${p.cy}`).join(" ")} style:stroke={color} />
        {#each geo.pts as p (p.i)}
          {@const open = partialToday && p.i === lastIndex}
          <circle cx={p.cx} cy={p.cy} r={geo.r} style:fill={open ? "var(--surface-container)" : color} style:stroke={color} stroke-width={open ? 1.5 : 0} />
        {/each}
        {#if hover}
          <line x1={hover.cx} x2={hover.cx} y1="0" y2={H} class="cursor" />
          <circle cx={hover.cx} cy={hover.cy} r={geo.r + 2} style:fill={color} />
        {/if}
      </svg>
      {#if hover}
        <span class="tip small" style:left="{Math.min(Math.max(hover.cx, 50), geo.W - 50)}px">
          {shortDateLabel(hover.date)}: <b>{fmt(hover.v)} {unit}</b>{partialToday && hover.date === series.points[lastIndex].date ? " (so far)" : ""}
        </span>
      {/if}
      <div class="dates small muted" aria-hidden="true">
        {#each ticks as t (t.i)}<span style:left="{geo.x(t.i)}px">{t.label}</span>{/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .trend {
    margin-bottom: 16px;
  }
  .dim {
    opacity: 0.7;
  }
  .plot {
    position: relative;
    margin-top: 6px;
    padding-bottom: 18px;
  }
  svg {
    display: block;
    overflow: visible;
    touch-action: none;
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
  }
  .cursor {
    stroke: color-mix(in srgb, var(--on-surface) 25%, transparent);
    stroke-width: 1;
  }
  .tip {
    position: absolute;
    top: -6px;
    transform: translate(-50%, -100%);
    padding: 3px 8px;
    border-radius: 8px;
    background: var(--surface-container-highest);
    white-space: nowrap;
    pointer-events: none;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
  }
  .dates {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 16px;
  }
  .dates span {
    position: absolute;
    transform: translateX(-50%);
    white-space: nowrap;
    font-size: 0.7rem;
  }
  .dates span:first-child {
    transform: none;
  }
  .dates span:last-child {
    transform: translateX(-100%);
  }
</style>
