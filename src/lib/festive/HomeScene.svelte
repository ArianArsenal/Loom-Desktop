<script lang="ts">
  // The festive theme's small cozy corner on Home: a fireplace with stockings, a garland, a little tree
  // with ornaments and a star, and red gifts. Drawn here (no pictures to load); the fire flickers and the
  // tree lights twinkle unless the system asks for reduced motion, and stand still while Loom isn't in use.
  const ornaments = [
    [50, 46, "#E53935"], [38, 62, "#FFD54A"], [62, 60, "#4FC3F7"], [44, 78, "#FF8AD8"],
    [58, 80, "#E53935"], [32, 92, "#FFD54A"], [50, 94, "#7CDB7C"], [68, 92, "#FFA94D"],
  ] as const;
  const garland: [number, number, string][] = [[22, 24, "#FF4D4D"], [45, 27, "#FFD54A"], [66, 24, "#4FC3F7"], [104, 24, "#FF8AD8"], [125, 27, "#7CDB7C"], [148, 24, "#FFA94D"]];
  const stockings: [number, string][] = [[30, "#C62828"], [140, "#2E7D32"]];
  const treeLights = [[44, 40], [57, 52], [36, 70], [64, 72], [40, 86], [54, 88], [28, 100], [72, 100], [47, 104]];
</script>

<div class="scene" aria-label="Merry Christmas" role="img">
  <!-- Fireplace. What moves (the fire, the lights) is drawn on its own layers on top, which only move or
       fade, so the drawing under them is never redrawn. -->
  <div class="layers">
  <svg class="fireplace" viewBox="0 0 170 120">
    <rect x="10" y="24" width="150" height="96" rx="3" fill="#8D3B2B" />
    {#each [0, 1, 2, 3, 4] as r}
      {#each [0, 1, 2, 3, 4, 5] as c}
        <rect x={12 + c * 25 + (r % 2 ? 12 : 0)} y={30 + r * 18} width="22" height="15" rx="1.5" fill="#A4483A" opacity="0.65" />
      {/each}
    {/each}
    <rect x="2" y="16" width="166" height="12" rx="3" fill="#5D4037" />
    <path d="M42 120 V66 Q85 40 128 66 V120 Z" fill="#1F1512" />
    <!-- logs and fire -->
    <rect x="58" y="108" width="54" height="8" rx="4" fill="#6D4C41" />
    <rect x="64" y="102" width="42" height="7" rx="3.5" fill="#795548" transform="rotate(-6 85 105)" />
    <!-- garland with lights -->
    <path d="M4 18 Q45 34 85 18 Q125 34 166 18" fill="none" stroke="#2E7D32" stroke-width="5" stroke-linecap="round" />
    {#each garland as [x, y, c]}
      <circle cx={x} cy={y} r="2.6" fill={c} opacity="0.5" />
    {/each}
    <!-- stockings -->
    {#each stockings as [x, c]}
      <g transform="translate({x} 28)">
        <rect x="-7" y="0" width="14" height="5" rx="1.5" fill="#FAFAFA" />
        <path d="M-6 5 H6 V22 Q6 30 -2 30 H-10 Q-14 30 -14 26 Q-14 22 -8 22 H-6 Z" fill={c} />
      </g>
    {/each}
  </svg>
  <svg class="over fire" viewBox="0 0 170 120">
    <path d="M68 106 Q66 86 78 74 Q76 88 85 92 Q84 76 94 66 Q92 84 102 88 Q104 98 100 106 Z" fill="#FF7043" />
    <path d="M74 106 Q74 92 82 86 Q82 96 88 98 Q88 88 94 82 Q96 96 96 106 Z" fill="#FFCA28" />
  </svg>
  {#each [0, 1] as set}
    <svg class="over glow" viewBox="0 0 170 120" style:animation-delay="{-set}s">
      {#each garland.filter((_, i) => i % 2 === set) as [x, y, c]}
        <circle cx={x} cy={y} r="2.6" fill={c} />
      {/each}
    </svg>
  {/each}
  </div>

  <p class="greeting">Merry Christmas <span aria-hidden="true">✨</span></p>

  <!-- Tree and gifts -->
  <div class="layers">
  <svg class="tree" viewBox="0 0 170 120">
    <rect x="46" y="104" width="10" height="12" fill="#6D4C41" />
    <path d="M51 22 L76 58 H62 L82 84 H66 L88 108 H14 L36 84 H20 L40 58 H26 Z" fill="#2E7D32" />
    <path d="M51 22 L76 58 H62 L82 84 H66 L88 108 H51 Z" fill="#1B5E20" opacity="0.35" />
    <path d="M51 10 l3 6.5 7 .8 -5.2 4.8 1.4 7 -6.2 -3.6 -6.2 3.6 1.4 -7 -5.2 -4.8 7 -.8 Z" fill="#FFD54A" class="star" />
    {#each ornaments as [x, y, c]}
      <circle cx={x} cy={y} r="3.6" fill={c} />
      <circle cx={x - 1.1} cy={y - 1.2} r="1" fill="#fff" opacity="0.7" />
    {/each}
    <!-- gifts -->
    <g transform="translate(92 86)">
      <rect x="0" y="6" width="32" height="26" rx="2" fill="#C62828" />
      <rect x="13" y="6" width="6" height="26" fill="#FFD54A" />
      <rect x="-2" y="2" width="36" height="7" rx="2" fill="#E53935" />
      <path d="M16 2 Q8 -8 4 0 Q8 4 16 2 Q24 -8 28 0 Q24 4 16 2" fill="#FFD54A" />
    </g>
    <g transform="translate(128 96)">
      <rect x="0" y="4" width="24" height="18" rx="2" fill="#2E7D32" />
      <rect x="10" y="4" width="4" height="18" fill="#FAFAFA" />
      <rect x="-1" y="1" width="26" height="5" rx="1.5" fill="#388E3C" />
      <path d="M12 1 Q6 -6 3 0 Q6 3 12 1 Q18 -6 21 0 Q18 3 12 1" fill="#FAFAFA" />
    </g>
    <g transform="translate(2 100)">
      <rect x="0" y="2" width="20" height="16" rx="2" fill="#B71C1C" />
      <rect x="8" y="2" width="4" height="16" fill="#FFD54A" />
    </g>
  </svg>
  {#each [0, 1] as set}
    <svg class="over glow" viewBox="0 0 170 120" style:animation-delay="{-set * 1.2}s">
      {#each treeLights.filter((_, i) => i % 2 === set) as [x, y]}
        <circle cx={x} cy={y} r="1.6" fill="#FFF3B0" />
      {/each}
    </svg>
  {/each}
  </div>
</div>

<style>
  .scene {
    display: flex;
    align-items: flex-end;
    gap: 16px;
    margin: 4px 0 16px;
    padding: 10px 18px 0;
    border-radius: 18px;
    background:
      radial-gradient(120px 80px at 14% 100%, rgb(255 152 0 / 0.18), transparent 70%),
      linear-gradient(180deg, color-mix(in srgb, var(--tertiary) 10%, transparent), color-mix(in srgb, var(--primary) 8%, transparent));
    border: 1px solid color-mix(in srgb, var(--tertiary) 30%, transparent);
    overflow: hidden;
  }
  svg {
    height: 110px;
    width: auto;
    flex: none;
    display: block;
  }
  .greeting {
    flex: 1;
    align-self: center;
    margin: 0 0 6px; /* the scene's top padding, so it sits in the middle of the card */
    text-align: center;
    font-size: 1.35rem;
    font-weight: 600;
    color: var(--primary);
    letter-spacing: 0.02em;
    font-family: Georgia, "Times New Roman", serif;
  }
  .layers {
    position: relative;
    flex: none;
  }
  .over {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  /* The fire's layer is scaled from the logs' middle (85,106 of 170×120) */
  .fire {
    transform-origin: 50% 88%;
    will-change: transform;
    animation: flicker 0.9s steps(9) infinite alternate;
  }
  @keyframes flicker {
    from { transform: scale(1, 1); opacity: 0.95; }
    to { transform: scale(1.06, 0.9); opacity: 1; }
  }
  .glow {
    will-change: opacity;
    animation: glow 2s steps(10) infinite;
  }
  :global(html[data-festive-still]) .fire,
  :global(html[data-festive-still]) .glow {
    animation-play-state: paused;
  }
  @keyframes glow {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  .star {
    filter: drop-shadow(0 0 4px rgb(255 213 74 / 0.9));
  }
  @media (max-width: 760px) {
    .greeting { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .fire, .glow { animation: none; }
  }
</style>
