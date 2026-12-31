<script lang="ts">
  // A medal: ribbon, ring and star in the tier's metal (the phone's MedalIcon). null = locked, grey.
  let { tier, size = 48 }: { tier: number | null; size?: number } = $props();
  const METALS: [string, string][] = [
    ["#E0A06A", "#8C5523"],
    ["#F2F2F2", "#8E9AA3"],
    ["#FFE082", "#C79A1E"],
    ["#E3F4FA", "#7FA3B5"],
    ["#B2F5FF", "#26A6C9"],
  ];
  const [light, dark] = $derived(tier === null ? ["#D6D6D6", "#9E9E9E"] : METALS[tier]);
  const uid = $props.id();
</script>

<svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" class={{ locked: tier === null }}>
  <defs>
    <linearGradient id="g{uid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color={light} />
      <stop offset="1" stop-color={dark} />
    </linearGradient>
  </defs>
  <path d="M14 2h8l4 14h-8z" fill={tier === null ? "#BDBDBD" : "#C0705A"} />
  <path d="M34 2h-8l-4 14h8z" fill={tier === null ? "#A8A8A8" : "#5B7FA6"} />
  <circle cx="24" cy="30" r="15" fill="url(#g{uid})" />
  <circle cx="24" cy="30" r="11" fill="none" stroke={dark} stroke-width="1.5" opacity="0.6" />
  <path
    d="M24 22.5l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z"
    fill={dark}
    opacity="0.85" />
</svg>

<style>
  svg {
    flex: none;
  }
  .locked {
    opacity: 0.55;
  }
</style>
