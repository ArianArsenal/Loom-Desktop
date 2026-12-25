<script lang="ts">
  // The festive theme's string of twinkling lights along the top of the window, and soft falling snow.
  // Both are pure CSS, never catch the mouse, and stand still when the system asks for reduced motion.
  let { snow = true }: { snow?: boolean } = $props();

  const COLORS = ["#FF4D4D", "#FFD54A", "#4FC3F7", "#7CDB7C", "#FF8AD8", "#FFA94D"];
  const SEGMENTS = 6; // the wire hangs from 7 points
  const PER = 6; // bulbs in each dip
  const bulbs = Array.from({ length: SEGMENTS * PER }, (_, i) => {
    const seg = Math.floor(i / PER);
    const t = ((i % PER) + 0.5) / PER; // 0..1 within the dip
    return {
      x: ((seg + t) / SEGMENTS) * 100,
      y: 4 + 14 * 4 * t * (1 - t), // a parabola: 4px at the hooks, 18px at the bottom
      color: COLORS[i % COLORS.length],
      delay: ((i * 7) % 11) * 0.23,
    };
  });
  const wire = Array.from({ length: SEGMENTS }, (_, s) => {
    const a = (s / SEGMENTS) * 1000, b = ((s + 1) / SEGMENTS) * 1000;
    return `M${a},4 Q${(a + b) / 2},32 ${b},4`;
  }).join(" ");

  // Flakes: a fixed, random-looking spread (the same each time, so nothing jumps on re-render)
  const flakes = Array.from({ length: 42 }, (_, i) => ({
    left: (i * 37.3) % 100,
    size: 3 + ((i * 13) % 5),
    duration: 9 + ((i * 7) % 9),
    delay: -((i * 5.7) % 17),
    drift: ((i % 5) - 2) * 18,
    opacity: 0.45 + ((i * 3) % 5) / 10,
  }));
</script>

<div class="festive" aria-hidden="true">
  <div class="lights">
    <svg viewBox="0 0 1000 30" preserveAspectRatio="none"><path d={wire} /></svg>
    {#each bulbs as b}
      <span class="bulb" style:left="{b.x}%" style:top="{b.y}px" style:--c={b.color} style:animation-delay="{b.delay}s"></span>
    {/each}
  </div>
  {#if snow}
    <div class="snow">
      {#each flakes as f}
        <span
          class="flake"
          style:left="{f.left}%"
          style:width="{f.size}px"
          style:height="{f.size}px"
          style:opacity={f.opacity}
          style:--drift="{f.drift}px"
          style:animation-duration="{f.duration}s"
          style:animation-delay="{f.delay}s"></span>
      {/each}
    </div>
  {/if}
</div>

<style>
  .festive {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 40;
    overflow: hidden;
  }
  .lights {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 34px;
  }
  .lights svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 30px;
  }
  .lights path {
    fill: none;
    stroke: #2f3b2f;
    stroke-width: 1.6;
    vector-effect: non-scaling-stroke;
  }
  :global(html[data-theme="dark"]) .lights path {
    stroke: #7d8f7d;
  }
  .bulb {
    position: absolute;
    width: 7px;
    height: 11px;
    margin-left: -3.5px;
    border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%;
    background: var(--c);
    box-shadow: 0 0 6px 2px color-mix(in srgb, var(--c) 70%, transparent);
    animation: twinkle 2.6s ease-in-out infinite;
  }
  .bulb::before {
    content: "";
    position: absolute;
    top: -3px;
    left: 1.5px;
    width: 4px;
    height: 3px;
    border-radius: 1px;
    background: #4a4f45;
  }
  @keyframes twinkle {
    0%, 100% { opacity: 1; filter: brightness(1.1); }
    50% { opacity: 0.45; filter: brightness(0.8); box-shadow: 0 0 2px 0 color-mix(in srgb, var(--c) 40%, transparent); }
  }
  .flake {
    position: absolute;
    top: -12px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 0 3px rgb(255 255 255 / 0.8);
    animation-name: fall;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }
  :global(html[data-theme="light"]) .flake {
    background: #dfe9f3;
    box-shadow: 0 0 2px rgb(120 150 180 / 0.6);
  }
  @keyframes fall {
    from { transform: translate(0, 0); }
    50% { transform: translate(var(--drift), 52vh); }
    to { transform: translate(0, 105vh); }
  }
  @media (prefers-reduced-motion: reduce) {
    .bulb { animation: none; }
    .snow { display: none; }
  }
</style>
