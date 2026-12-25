// Colour roles from the phone's ui/theme/Theme.kt, as CSS variables on <html>.
import { laptop, prefs } from "./prefs.svelte";

const SAGE = "#6B8E76";
const ACCENT_WARM = "#DDBEA9";
const TEXT_DARK = "#2C362F";
const TEXT_MUTED = "#78857A";

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const lerp = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return hex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t));
};
const luminance = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The phone stores the accent as a signed ARGB Int; 0 = sage. */
export function accentHex(argb: number): string {
  if (!argb) return SAGE;
  return "#" + ((argb >>> 0) & 0xffffff).toString(16).padStart(6, "0").toUpperCase();
}
export const ACCENTS: [number, string][] = [
  [0, "Sage"], [0xff5b7fa6 | 0, "Blue"], [0xff8e6ba8 | 0, "Purple"],
  [0xffc0705a | 0, "Terracotta"], [0xffc49a3a | 0, "Gold"], [0xff4e9a9a | 0, "Teal"],
];

function light(p: string): Record<string, string> {
  return {
    primary: p, "on-primary": luminance(p) > 0.5 ? TEXT_DARK : "#FFFFFF",
    "primary-container": lerp(p, "#FFFFFF", 0.78), "on-primary-container": lerp(p, "#000000", 0.55),
    secondary: lerp(p, TEXT_MUTED, 0.45), "secondary-container": lerp(p, "#FFFFFF", 0.85), "on-secondary-container": TEXT_DARK,
    tertiary: ACCENT_WARM, "tertiary-container": lerp(ACCENT_WARM, "#FFFFFF", 0.6),
    background: "#F9F8F4", "on-background": TEXT_DARK, surface: "#FFFFFF", "on-surface": TEXT_DARK,
    "surface-variant": "#EDEBE4", "on-surface-variant": TEXT_MUTED,
    "surface-container-low": "#F6F5F0", "surface-container": "#F1F0EA",
    "surface-container-high": "#ECEAE3", "surface-container-highest": "#E6E4DC",
    outline: "#B4B9B0", "outline-variant": "#DCDDD5",
    error: "#B3261E", "error-container": "#FBE3E1", "on-error-container": "#7A1C17",
    scrim: "rgba(0,0,0,.32)",
  };
}
function dark(p: string, amoled: boolean): Record<string, string> {
  const surface = amoled ? "#000000" : "#181818";
  const container = amoled ? "#0E0E0E" : "#1E1E1E";
  return {
    primary: p, "on-primary": "#181818",
    "primary-container": lerp(p, "#000000", 0.55), "on-primary-container": lerp(p, "#FFFFFF", 0.7),
    secondary: lerp(p, "#FFFFFF", 0.35), "secondary-container": lerp(p, "#000000", 0.65), "on-secondary-container": "#E3E3E3",
    tertiary: ACCENT_WARM, "tertiary-container": lerp(ACCENT_WARM, "#000000", 0.6),
    background: amoled ? "#000000" : "#262626", "on-background": "#E3E3E3", surface, "on-surface": "#E3E3E3",
    "surface-variant": container, "on-surface-variant": "#A0A0A0",
    "surface-container-low": amoled ? "#080808" : "#1B1B1B", "surface-container": container,
    "surface-container-high": amoled ? "#151515" : "#242424", "surface-container-highest": amoled ? "#1C1C1C" : "#2C2C2C",
    outline: "#5E625C", "outline-variant": "#3A3C39",
    error: "#F2B8B5", "error-container": "#5C1D1A", "on-error-container": "#F9DEDC",
    scrim: "rgba(0,0,0,.5)",
  };
}

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

/** The Christmas look (a laptop setting, on top of Light/Dark): red, pine green and gold, warm backgrounds. */
export const festiveOn = () => laptop.bool("festive");
function festive(roles: Record<string, string>, isDark: boolean): Record<string, string> {
  const red = isDark ? "#E0605A" : "#B3261E";
  const pine = isDark ? "#5FA37A" : "#2E6B47";
  const gold = "#D9A441";
  return {
    ...roles,
    primary: red, "on-primary": "#FFFFFF",
    "primary-container": isDark ? "#4A1714" : "#F9DEDA", "on-primary-container": isDark ? "#FFDAD5" : "#5C110D",
    secondary: pine, "secondary-container": isDark ? "#1F3A2A" : "#DCEFE2", "on-secondary-container": isDark ? "#CDEBD7" : "#123222",
    tertiary: gold, "tertiary-container": isDark ? "#4A3812" : "#FBEBC8",
    ...(isDark
      ? {
          background: "#15201A", surface: "#1C2721", "surface-variant": "#223029",
          "surface-container-low": "#19241E", "surface-container": "#202C25", "surface-container-high": "#26332B", "surface-container-highest": "#2D3B32",
        }
      : {
          background: "#FBF5EC", surface: "#FFFDF9", "surface-variant": "#F1E8DA",
          "surface-container-low": "#FAF3E8", "surface-container": "#F5ECDF", "surface-container-high": "#F0E6D7", "surface-container-highest": "#EADFCD",
        }),
  };
}

export function applyTheme() {
  const mode = prefs.str("app_theme", "System");
  const isDark = mode === "Dark" || (mode === "System" && systemDark.matches);
  const p = accentHex(prefs.int("accent_color", 0));
  const base = isDark ? dark(p, prefs.bool("amoled_black")) : light(p);
  const roles = festiveOn() ? festive(base, isDark) : base;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(roles)) root.style.setProperty(`--${k}`, v);
  root.style.colorScheme = isDark ? "dark" : "light";
  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.festive = festiveOn() ? "on" : "off";
}
systemDark.addEventListener("change", applyTheme);
