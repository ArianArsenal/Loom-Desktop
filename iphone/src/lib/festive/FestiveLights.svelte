<script lang="ts">
  // The festive theme's string of twinkling lights along the top of the window, and soft falling snow.
  // Both are pure CSS and never catch the mouse. Kept light on the graphics card: nothing is repainted
  // while it moves (the bulbs twinkle in 3 sets that only fade, and the snowflakes are
  // tiny dots that only slide), and it all stands still while Loom isn't the window in use, is minimised,
  // nobody has touched it for a while, or when the system asks for reduced motion.
  let { snow = true }: { snow?: boolean } = $props();

  const COLORS = ["#FF4D4D", "#FFD54A", "#4FC3F7", "#7CDB7C", "#FF8AD8", "#FFA94D"];
  const SEGMENTS = 6; // the wire hangs from 7 points
  const PER = 6; // bulbs in each dip
  const SETS = 3; // bulbs twinkle in turns, a set at a time
  const bulbs = Array.from({ length: SEGMENTS * PER }, (_, i) => {
    const seg = Math.floor(i / PER);
    const t = ((i % PER) + 0.5) / PER; // 0..1 within the dip
    return {
      x: ((seg + t) / SEGMENTS) * 100,
      y: 4 + 14 * 4 * t * (1 - t), // a parabola: 4px at the hooks, 18px at the bottom
      color: COLORS[i % COLORS.length],
      set: (i * 7) % SETS,
    };
  });
  const wire = Array.from({ length: SEGMENTS }, (_, s) => {
    const a = (s / SEGMENTS) * 1000, b = ((s + 1) / SEGMENTS) * 1000;
    return `M${a},4 Q${(a + b) / 2},32 ${b},4`;
  }).join(" ");

  // Flakes: a fixed, random-looking spread (the same each time, so nothing jumps on re-render). Each is a
  // tiny layer that only slides, so the graphics card moves a few small dots, never the whole window.
  const flakes = Array.from({ length: 20 }, (_, i) => ({
    left: (i * 37.3) % 100,
    size: 3 + ((i * 13) % 5),
    duration: 9 + ((i * 7) % 9),
    delay: -((i * 5.7) % 17),
    drift: ((i % 5) - 2) * 18,
    opacity: 0.5 + ((i * 3) % 5) / 10,
  }));

  // Stand still while Loom is in the background or minimised (no frames are drawn then), and after
  // 45 s without the mouse or keyboard (it starts again with the next touch)
  const IDLE_MS = 45_000;
  let away = $state(typeof document !== "undefined" && (document.hidden || !document.hasFocus()));
  let minimized = $state(false);
  let idle = $state(false);
  const still = $derived(away || minimized || idle);
  $effect(() => {
    const update = () => (away = document.hidden || !document.hasFocus());
    let last = Date.now();
    const touched = () => {
      last = Date.now();
      if (idle) idle = false;
    };
    const tick = setInterval(() => {
      if (!idle && Date.now() - last > IDLE_MS) idle = true;
    }, 5000);
    const inputs = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    for (const e of inputs) window.addEventListener(e, touched, { passive: true });
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    // Windows doesn't always tell the page it's minimised: the app does
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/event")
      .then(({ listen }) => listen<boolean>("loom://minimized", (e) => (minimized = e.payload)))
      .then((u) => (unlisten = u))
      .catch(() => {});
    return () => {
      clearInterval(tick);
      for (const e of inputs) window.removeEventListener(e, touched);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
      unlisten?.();
    };
  });
  // Home's fireplace scene follows it too
  $effect(() => {
    document.documentElement.toggleAttribute("data-festive-still", still);
    return () => document.documentElement.removeAttribute("data-festive-still");
  });
</script>

<div class={["festive", { still }]} aria-hidden="true">
  <div class="lights">
    <svg viewBox="0 0 1000 30" preserveAspectRatio="none"><path d={wire} /></svg>
    <!-- The sockets and the lit bulbs that stay -->
    {#each bulbs as b}
      <span class="bulb" style:left="{b.x}%" style:top="{b.y}px" style:--c={b.color}></span>
    {/each}
    <!-- The glow, in sets that fade in turn -->
    {#each Array.from({ length: SETS }, (_, s) => s) as s}
      <div class="set" style:animation-delay="{-s * 0.9}s">
        {#each bulbs.filter((b) => b.set === s) as b}
          <span class="halo" style:left="{b.x}%" style:top="{b.y}px" style:--c={b.color}></span>
        {/each}
      </div>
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
  .still .set {
    animation-play-state: paused;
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
  .bulb,
  .halo {
    position: absolute;
    width: 7px;
    height: 11px;
    margin-left: -3.5px;
    border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%;
  }
  .bulb {
    background: color-mix(in srgb, var(--c) 70%, #000);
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
  .halo {
    background: var(--c);
    box-shadow: 0 0 6px 2px color-mix(in srgb, var(--c) 70%, transparent);
  }
  /* Each set is one layer that only fades: the graphics card blends it, nothing is redrawn */
  .set {
    position: absolute;
    inset: 0;
    will-change: opacity;
    animation: twinkle 2.7s steps(14) infinite; /* 10 changes a second: smooth enough for a fade */
  }
  @keyframes twinkle {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.3; }
  }

  .snow {
    position: absolute;
    inset: 0;
  }
  .flake {
    position: absolute;
    top: -12px;
    border-radius: 50%;
    background: radial-gradient(circle, #fff 55%, rgb(255 255 255 / 0) 72%);
    will-change: transform;
    animation-name: fall;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }
  :global(html[data-theme="light"]) .flake {
    background: radial-gradient(circle, #c9d8e6 55%, rgb(201 216 230 / 0) 72%);
  }
  .still .flake {
    animation-play-state: paused;
  }
  @keyframes fall {
    from { transform: translate3d(0, 0, 0); }
    50% { transform: translate3d(var(--drift), 52vh, 0); }
    to { transform: translate3d(0, 105vh, 0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .set { animation: none; }
    .snow { display: none; }
  }
</style>
