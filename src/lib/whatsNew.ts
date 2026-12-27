// What's new in each laptop version, in plain words, for Settings ▸ Updates. Newest first. The card shows
// the notes for the version you have, and the ones before it under "Earlier versions". A version not
// released yet stays hidden until Loom is that version.

export type ChangeGroup = { icon: string; title: string; items: string[] };
export type Release = { version: string; date: string; summary: string; groups: ChangeGroup[] };

export const RELEASES: Release[] = [
  {
    version: "1.0.0",
    date: "2026-12-27",
    summary: "Loom 1.0: faster, safer with your data, easier to use, and a lot of new things to do.",
    groups: [
      {
        icon: "⌨️",
        title: "Find and move faster",
        items: [
          "Ctrl+K finds anything: pages, spaces, diary entries, tasks, habits and foods.",
          "Ctrl+N makes something new on the page you're on, Ctrl+F finds, and ? lists every shortcut (with your recent messages).",
          "A message with Undo is never pushed away by the next one.",
          "Ctrl + and Ctrl − zoom, and Settings ▸ Appearance has a text size and any accent colour you like.",
        ],
      },
      {
        icon: "⏰",
        title: "Tasks and reminders",
        items: [
          "Give a task a due time and get a Windows notification at the time, or 15 minutes, an hour or a day before.",
          "Closing the window keeps Loom next to the clock, so reminders still come (Open, New task and Quit from there). You can turn this off in Settings ▸ Startup.",
          "More ways to repeat: the 2nd Monday or last Friday of the month, the next one counted from when you finish it, and an end date.",
        ],
      },
      {
        icon: "💪",
        title: "Health",
        items: [
          "Metric or Imperial (Settings ▸ Units): kg or lb, cm or feet and inches, also for measurements.",
          "Type your own calorie and macro targets, and add your birth date so your age keeps up by itself.",
          "Log when you went to bed and woke up; today's meals are grouped into breakfast, lunch, dinner and snacks.",
          "Fasting shows which stage you're in and tells you when you reach your goal.",
        ],
      },
      {
        icon: "📅",
        title: "Habits, birthdays and diary",
        items: [
          "Each habit has statistics: done % over a week, a month and a year, its longest streak, its best weekday and a month calendar.",
          "Import birthdays from your contacts (.vcf) or a calendar (.ics), with a notification on the day and the day before.",
          "Record voice notes in a diary entry, give photos captions, and show photos side by side.",
        ],
      },
      {
        icon: "🗂️",
        title: "Spaces",
        items: [
          "Find and replace in a space (Ctrl+F), with one Undo.",
          "Drop files from Explorer onto a space: pictures, video, audio or any file.",
          "Export a space as a Markdown file or a PDF, or print it.",
          "Spaces linked from another one are listed under it, with the way back at the top and Move to… to change where they belong.",
          "Database formulas can use round, min, max, sum, avg, abs, if, len and days between dates.",
          "The Pomodoro timer can go on to the next session by itself and counts your focus sessions.",
        ],
      },
      {
        icon: "🔒",
        title: "Your data",
        items: [
          "Many fixes so nothing is lost: edits are saved when you close, imports and erases keep a safety copy you can restore, and numbers are read the same everywhere.",
          "Private diary entries and spaces can be encrypted with your password (Settings ▸ Privacy). Read the warning first: a forgotten password can't be recovered, and the phone can't open them.",
        ],
      },
      {
        icon: "⚡",
        title: "Faster and smoother",
        items: [
          "Big spaces, long lists and search are much quicker, and Loom uses less memory while it's in the background.",
          "Loom opens without a flash of black and white, and Settings opens straight away.",
          "A first-run guide and a Getting started checklist on Home.",
        ],
      },
      {
        icon: "📱",
        title: "With the phone",
        items: [
          "Most of the new things live on this computer for now. Encrypted items, new formula functions and extra repeat rules aren't understood by the phone yet.",
        ],
      },
    ],
  },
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
