// Icon values used for habits, spaces and callouts: an emoji, "name|#RRGGBB" (a doodle, the phone's space
// drawings) or "mdi:name|#RRGGBB" (an icon from the Material Design pack).

// The icon pack is large: loaded once, the first time an icon from it shows.
let pack: Promise<typeof import("./mdiIcons")> | null = null;
export const loadMdi = () => (pack ??= import("./mdiIcons"));

export function glyphKind(v: string): "icon" | "doodle" | "emoji" {
  if (v.startsWith("mdi:") && v.includes("|")) return "icon";
  return v.includes("|") ? "doodle" : "emoji";
}
