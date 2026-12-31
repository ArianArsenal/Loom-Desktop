// The "/" menu: every block type, in groups, with the words that find it.
export interface BlockChoice {
  type: string;
  label: string;
  hint: string;
  icon: string;
  words: string;
  group: string;
}
const c = (group: string, type: string, label: string, icon: string, hint: string, words: string): BlockChoice => ({ type, label, hint, icon, words, group });

export const CHOICES: BlockChoice[] = [
  c("Text", "TEXT", "Text", "¶", "Plain writing", "text paragraph plain"),
  c("Text", "HEADING", "Heading", "H1", "A big section title", "heading title h1 header"),
  c("Text", "HEADING_2", "Heading 2", "H2", "A smaller section title", "heading h2 subtitle"),
  c("Text", "HEADING_3", "Heading 3", "H3", "A small heading", "heading h3"),
  c("Text", "HEADING_4", "Heading 4", "H4", "The smallest heading", "heading h4"),
  c("Text", "BULLET", "Bullet list", "•", "A simple list", "bullet list ul dot"),
  c("Text", "NUMBER", "Numbered list", "1.", "A list that counts", "number numbered list ol"),
  c("Text", "TODO", "To-do", "☐", "A box to tick", "todo to-do check task checkbox"),
  c("Text", "TOGGLE", "Toggle", "▸", "Folds the lines inside it", "toggle fold collapse dropdown"),
  c("Text", "QUOTE", "Quote", "❝", "A quoted line", "quote citation"),
  c("Text", "CALLOUT", "Callout", "💡", "A coloured box with an icon", "callout note tip info box"),
  c("Text", "DIVIDER", "Divider", "—", "A line between parts", "divider line separator hr rule"),
  c("Layout", "CARD", "Card", "▢", "A box of blocks, can be pinned to Home or Health", "card box container pin"),
  c("Layout", "SPACE", "Link to a space", "↗", "Opens another space", "space link page sub subpage"),
  c("Layout", "TOC", "Table of contents", "≡", "The page's headings, to jump to", "toc table of contents outline headings"),
  c("Media", "IMAGE", "Image", "🖼", "A photo", "image photo picture"),
  c("Media", "GALLERY", "Gallery", "▦", "Photos and colours in a grid", "gallery photos images grid"),
  c("Media", "VIDEO", "Video", "🎬", "A video to play", "video movie clip"),
  c("Media", "AUDIO", "Audio", "🎙", "Record or add a sound", "audio sound voice record music"),
  c("Media", "FILE", "File", "📎", "Any file, opened in its own app", "file attachment pdf document"),
  c("Media", "LINK", "Link", "🔗", "A web address", "link url web"),
  c("Media", "BOOKMARK", "Web bookmark", "🔖", "A website card", "bookmark website web"),
  c("Data", "TABLE", "Table", "▤", "Rows and columns", "table grid rows columns"),
  c("Data", "DATABASE", "Database", "🗃", "Rows with typed columns, sort, filter and totals", "database db rows properties"),
  c("Data", "KANBAN", "Kanban board", "▥", "Cards in columns", "kanban board columns cards"),
  c("Data", "CHART", "Chart", "📊", "Bars, lines or a pie from your numbers", "chart graph bar line pie"),
  c("Data", "PROGRESS", "Progress", "▰", "How far along, as a bar", "progress bar goal percent"),
  c("Time", "CALENDAR", "Calendar", "📅", "A month with cards on its days", "calendar month date days"),
  c("Time", "TIMELINE", "Timeline", "🗓", "A week of events by the hour", "timeline schedule week events"),
  c("Time", "TIMER", "Pomodoro timer", "⏲", "Focus and break sessions", "timer pomodoro focus"),
  c("Time", "COUNTDOWN", "Countdown", "⏳", "Days, hours and minutes to a moment", "countdown until deadline"),
  c("More", "CODE", "Code", "</>", "Code with its language", "code snippet program"),
  c("More", "MATH", "Math", "∑", "An equation, with ^ and _ for powers", "math equation formula latex"),
  c("More", "SKETCH", "Sketch", "✎", "Draw with the mouse or a pen", "sketch draw drawing paint"),
];
/** Types that are typed into straight away (the line itself changes type). */
export const LINE_TYPES = ["TEXT", "HEADING", "HEADING_2", "HEADING_3", "HEADING_4", "BULLET", "NUMBER", "TODO", "TOGGLE", "QUOTE", "CALLOUT"];

export const matching = (q: string) => {
  const s = q.trim().toLowerCase();
  return s ? CHOICES.filter((x) => x.label.toLowerCase().includes(s) || x.words.includes(s)) : CHOICES;
};
export const labelOf = (type: string) => CHOICES.find((x) => x.type === type)?.label ?? type;
