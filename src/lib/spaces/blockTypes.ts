// The "/" menu: the block types that can be added on the laptop, with how they're found.
export interface BlockChoice {
  type: string;
  label: string;
  hint: string;
  icon: string;
  words: string;
}
export const CHOICES: BlockChoice[] = [
  { type: "TEXT", label: "Text", hint: "Plain writing", icon: "¶", words: "text paragraph plain" },
  { type: "HEADING", label: "Heading", hint: "A section title", icon: "H", words: "heading title h1 header" },
  { type: "BULLET", label: "Bullet list", hint: "A simple list", icon: "•", words: "bullet list ul dot" },
  { type: "TODO", label: "To-do", hint: "A box to tick", icon: "☐", words: "todo to-do check task checkbox" },
  { type: "TOGGLE", label: "Toggle", hint: "Folds the lines inside it", icon: "▸", words: "toggle fold collapse dropdown" },
  { type: "CARD", label: "Card", hint: "A box of blocks, can be pinned to Home or Health", icon: "▢", words: "card box container pin" },
  { type: "GALLERY", label: "Gallery", hint: "Photos and colours in a grid", icon: "🖼", words: "gallery photos images grid" },
  { type: "PROGRESS", label: "Progress", hint: "How far along, as a bar", icon: "▰", words: "progress bar goal percent" },
  { type: "SPACE", label: "Link to a space", hint: "Opens another space", icon: "↗", words: "space link page sub subpage" },
  { type: "TABLE", label: "Table", hint: "Rows and columns", icon: "▦", words: "table grid rows columns" },
  { type: "CALENDAR", label: "Calendar", hint: "A month with cards on its days", icon: "📅", words: "calendar month date days" },
];
/** Types that are typed into straight away (the line itself changes type). */
export const LINE_TYPES = ["TEXT", "HEADING", "BULLET", "TODO", "TOGGLE"];

export const matching = (q: string) => {
  const s = q.trim().toLowerCase();
  return s ? CHOICES.filter((c) => c.label.toLowerCase().includes(s) || c.words.includes(s)) : CHOICES;
};
/** Names for blocks made on the phone that open there for now. */
export const PHONE_ONLY: Record<string, string> = {
  HEADING_2: "Heading 2", HEADING_3: "Heading 3", HEADING_4: "Heading 4", NUMBER: "Numbered list", QUOTE: "Quote", CALLOUT: "Callout",
  DIVIDER: "Divider", IMAGE: "Image", AUDIO: "Audio", FILE: "File", CODE: "Code", LINK: "Link", SKETCH: "Sketch", KANBAN: "Kanban board",
  VIDEO: "Video", MATH: "Math", TOC: "Table of contents", CHART: "Chart", TIMER: "Timer", BOOKMARK: "Bookmark", COUNTDOWN: "Countdown",
  TIMELINE: "Timeline", TIMELINE_CARD: "Timeline card", DATABASE: "Database",
};
