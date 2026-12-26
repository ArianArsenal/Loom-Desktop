// What's new in each laptop version, in plain words, for Settings ▸ Updates. Newest first. The card shows
// the notes for the version you have, and the ones before it under "Earlier versions". A version not
// released yet stays hidden until Loom is that version.

export type ChangeGroup = { icon: string; title: string; items: string[] };
export type Release = { version: string; date: string; summary: string; groups: ChangeGroup[] };

export const RELEASES: Release[] = [
  {
    version: "0.5.4",
    date: "2026-12-26",
    summary: "One icon picker everywhere, a lighter festive look, and these notes.",
    groups: [
      {
        icon: "🎨",
        title: "Icons",
        items: [
          "Spaces and callouts now use the same icon picker as habits: Emojis, Doodles and 7,000+ Icons, all searchable.",
          "The picker shows the icon you have. Click a colour to recolour it, with no need to pick it again.",
        ],
      },
      {
        icon: "🎄",
        title: "Festive look",
        items: [
          "Much lighter on your computer: the lights, snow and fireplace now use only a little of the graphics card.",
          "Everything stands still while Loom isn't the window you're using.",
        ],
      },
      {
        icon: "📰",
        title: "What's new",
        items: ["This list: see what changed in your version any time in Settings ▸ Updates."],
      },
    ],
  },
  {
    version: "0.5.3",
    date: "2026-12-25",
    summary: "Right-click anything, tidier Spaces, new habit icons, English foods and a Christmas look.",
    groups: [
      {
        icon: "🖱️",
        title: "Right-click everything",
        items: [
          "Right-click (or press and hold) any item to edit or delete it: tasks, habits, meals, drinks, workouts, diary entries, space blocks and more.",
          "Text you've selected still gets the usual Copy and Paste menu.",
        ],
      },
      {
        icon: "🗂️",
        title: "Spaces",
        items: [
          "Spaces, Tasks and Diary each keep their own tags. Right-click a tag to rename, recolour or delete it.",
          "Group the list by tag, and click a group's heading to fold it.",
          "Hide a space from the list. A “Hidden” row next to Trash brings it back.",
          "Paste a screenshot straight into a space.",
        ],
      },
      {
        icon: "✅",
        title: "Habits",
        items: [
          "Choose any emoji, doodle or icon for a habit, in any colour.",
          "Delete a habit straight from its menu.",
        ],
      },
      {
        icon: "🍽️",
        title: "Food",
        items: ["5,400 English foods next to the Persian ones. Pick All, English or فارسی when you log a meal."],
      },
      {
        icon: "🎄",
        title: "Festive look",
        items: ["Settings ▸ Appearance ▸ Festive: Christmas colours, twinkling lights, snow, and a fireplace and tree on Home."],
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2026-12-23",
    summary: "Sync with your phone over Wi-Fi.",
    groups: [
      {
        icon: "🔄",
        title: "Phone sync",
        items: [
          "Settings ▸ Sync with your phone. Pair once with a 6-digit code, then press Sync on both.",
          "Changes go both ways. If the same thing changed on both, you choose which to keep.",
          "Only over your own Wi-Fi, encrypted. Needs the coming phone update.",
        ],
      },
      {
        icon: "📋",
        title: "Tasks",
        items: ["Deadlines in the Jalali or Gregorian calendar, tags on the list, and right-click to rename or delete a section."],
      },
    ],
  },
  {
    version: "0.4.1",
    date: "2026-12-22",
    summary: "Spaces shortcuts and fixes, and an app password.",
    groups: [
      {
        icon: "⌨️",
        title: "Spaces",
        items: [
          "Keyboard shortcuts: undo and redo, select, copy and paste whole blocks, bold, italic and underline.",
          "Callouts can have any emoji and colour. Each date block can use Jalali or Gregorian.",
        ],
      },
      { icon: "🔒", title: "Password", items: ["Settings ▸ Privacy: a password for private spaces and diary entries, and optionally when Loom starts."] },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-12-22",
    summary: "Updates from inside Loom.",
    groups: [{ icon: "⬇️", title: "Updates", items: ["Loom checks for a new version and installs it for you, right here in Settings ▸ Updates."] }],
  },
  {
    version: "0.3.0",
    date: "2026-12-22",
    summary: "Import a backup without losing your data.",
    groups: [{ icon: "📦", title: "Import", items: ["Add a backup to your data, choosing for each part: keep both, keep mine, or use the imported."] }],
  },
  {
    version: "0.2.0",
    date: "2026-12-22",
    summary: "Loom on the Mac.",
    groups: [
      { icon: "💻", title: "Mac", items: ["One app for every Mac, with the Mac menu bar and shortcuts."] },
      { icon: "🌱", title: "Starter data", items: ["A new install gets the built-in exercises, task sections, diary tags and skincare products, as on the phone."] },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-12-22",
    summary: "The first laptop version of Loom.",
    groups: [{ icon: "✨", title: "Everything from the phone", items: ["Home, Health, Calendar, Habits, Diary, Spaces and Settings, with the same data as the phone app."] }],
  },
];

/** -1, 0 or 1, comparing "0.5.3"-style versions */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** The notes up to the version you have (the newest first) */
export const releasesUpTo = (version: string) => RELEASES.filter((r) => compareVersions(r.version, version) <= 0);
