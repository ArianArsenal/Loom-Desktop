// Layouts: ready-made spaces (port of util/TemplateManager.kt). Ten built-in ones (2026-12: full examples of
// what a space can do) plus the
// user's own, kept in the phone's "templates" store (custom_templates, trashed_custom_templates,
// deleted_app_templates, perm_deleted_app_templates) so they travel in backups both ways.
import { newBlock, normalizeBlock, reId, type Block, type CalendarEvent } from "../data/spaces";
import { templates } from "../prefs.svelte";

export interface Layout {
  id: string;
  name: string;
  icon: string;
  blocksJson: string;
  isAppDefault: boolean;
}
const b = (type: string, content = "", p: Partial<Block> = {}) => newBlock(type, { content, ...p });
const app = (id: string, name: string, icon: string, blocks: Block[]): Layout => ({ id, name, icon, blocksJson: JSON.stringify(blocks), isAppDefault: true });

// ---- Building blocks for the layouts (each layout shows what a space can do, with believable examples)
const uid = () => crypto.randomUUID();
const h1 = (t: string) => b("HEADING", t);
const h2 = (t: string) => b("HEADING_2", t);
const txt = (t: string) => b("TEXT", t);
const bullet = (t: string) => b("BULLET", t);
const num = (t: string) => b("NUMBER", t);
const todo = (t: string, done = false) => b("TODO", t, { isChecked: done });
const quote = (t: string) => b("QUOTE", t);
const divider = () => b("DIVIDER");
const callout = (t: string, icon: string, color: string) => b("CALLOUT", t, { icon, secondaryContent: color });
const toggle = (t: string, children: Block[], open = false) => b("TOGGLE", t, { children, isExpanded: open });
const timer = (work: number, rest: number) => b("TIMER", "", { secondaryContent: JSON.stringify({ workMin: work, breakMin: rest, mode: "WORK", endsAt: 0, remainingSec: -1 }) });
const DAY = 86_400_000;
const countdown = (title: string, days: number) => b("COUNTDOWN", "", { secondaryContent: JSON.stringify({ targetTimeMillis: Date.now() + days * DAY, title }) });
const progress = (label: string, current: number, max: number, unit: string) =>
  b("PROGRESS", label, { progress: Math.min(1, current / max), secondaryContent: JSON.stringify({ current, max, unit }) });
const chart = (type: "BAR" | "LINE" | "PIE", points: [string, number][]) => b("CHART", points.map(([l, v]) => `${l}: ${v}`).join("\n"), { secondaryContent: type });
const table = (rows: string[][]) => b("TABLE", "", { tableData: rows, isChecked: true });
const bookmark = (url: string, title: string, desc: string) => b("BOOKMARK", "", { url, secondaryContent: `${url}|||${title}|||${desc}|||` });
const gallery = (title: string, items: [string, string, string][]) =>
  b("GALLERY", title, { secondaryContent: JSON.stringify({ showDate: false }), galleryItems: items.map(([url, t, comment]) => ({ id: uid(), url, title: t, comment, timestamp: Date.now() })) });
type Col = [name: string, type: string, options?: Record<string, string>];
const database = (title: string, cols: Col[], rows: string[][], sums: number[] = []) =>
  b("DATABASE", title, {
    secondaryContent: JSON.stringify({
      properties: cols.map(([name, type, options]) => ({ id: uid(), name, type, options: options ?? {} })),
      calculations: Object.fromEntries(sums.map((i) => [String(i), "SUM"])),
    }),
    tableData: rows,
  });
const kanban = (cols: [string, [text: string, priority: number, tags: string[]][]][]) =>
  b("KANBAN", "", { kanbanColumns: cols.map(([title, cards]) => ({ id: uid(), title, cards: cards.map(([text, priority, tags]) => ({ id: uid(), text, description: "", priority, subtasks: [], tags })) })) });
type Ev = [title: string, day: number, startHour: number, hours: number, color: string];
const timeline = (events: Ev[], settings: Record<string, unknown> = {}) =>
  b("TIMELINE", "", {
    secondaryContent: JSON.stringify({ mode: "WEEKDAYS", startDayOfWeek: 2, granularityMin: 30, startHour: 7, endHour: 22, ...settings }),
    children: events.map(([t, day, start, hours, colorHex]) =>
      b("TIMELINE_CARD", t, { secondaryContent: JSON.stringify({ dayIndex: day, startTimeMin: Math.round(start * 60), durationMin: Math.round(hours * 60), colorHex }) })),
  });
const dayId = (days: number) => {
  const d = new Date(Date.now() + days * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const calendar = (events: [days: number, title: string, details: string][]) =>
  b("CALENDAR", "", {
    calendarEvents: events.reduce<Record<string, CalendarEvent[]>>((all, [days, title, details]) => {
      (all[dayId(days)] ??= []).push({ id: uid(), title, type: "Task", details, checklist: [], imageUrl: "", frequency: "Once" });
      return all;
    }, {}),
  });
/** A database date cell, as the phone writes it ("Mar 4, 2026") */
const on = (days: number) => new Date(Date.now() + days * DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const STATUS = { "Not Started": "#9E9E9E", "In Progress": "#2196F3", Done: "#4CAF50" };

export const APP_LAYOUTS: Layout[] = [
  app("empty", "Empty Space", "📄", []),

  app("weekly_planner", "Weekly planner", "🗓️", [
    callout("This week's focus: finish the thesis chapter and keep the gym streak going.", "🎯", "#2196F3"),
    h2("Top 3 priorities"),
    todo("Send chapter 3 to my supervisor"),
    todo("Book the dentist", true),
    todo("Plan the weekend trip"),
    h2("Schedule"),
    timeline([
      ["Gym", 0, 8, 1, "#E64A19"], ["Deep work", 0, 9.5, 2, "#3F51B5"], ["Team call", 1, 10, 1, "#009688"], ["Gym", 2, 8, 1, "#E64A19"], ["Deep work", 2, 9.5, 2, "#3F51B5"],
      ["Seminar", 3, 11, 1.5, "#8E24AA"], ["Deep work", 4, 9, 2, "#3F51B5"], ["Groceries", 5, 9, 1, "#43A047"], ["Brunch with family", 6, 11, 2, "#F9A825"],
    ], { startHour: 8, endHour: 22 }),
    h2("Habits"),
    database("This week", [["Habit", "TEXT"], ["Goal", "TEXT"], ["This week", "PROGRESS"], ["Done today", "CHECKBOX"]], [
      ["Read 20 min", "Every day", "0.6", "true"],
      ["Stretch", "5 days", "0.4", "false"],
      ["No phone after 23:00", "Every day", "0.8", "true"],
    ]),
    toggle("Wins and notes", [bullet("Finally fixed the bike"), bullet("Try the new café on Friday")]),
  ]),

  app("project_hub", "Project hub", "🚀", [
    callout("Goal: launch the new portfolio site by the end of the month.", "🚀", "#7E57C2"),
    progress("Overall progress", 45, 100, "%"),
    h2("Board"),
    kanban([
      ["To do", [["Write the About page", 2, ["Content"]], ["Pick a domain", 3, ["Setup"]]]],
      ["Doing", [["Design the home page", 4, ["Design"]], ["Collect project photos", 2, ["Content"]]]],
      ["Done", [["Choose a colour palette", 1, ["Design"]]]],
    ]),
    h2("Milestones"),
    database("Milestones", [["Milestone", "TEXT"], ["Owner", "TEXT"], ["Due", "DATE"], ["Status", "STATUS", STATUS], ["Progress", "PROGRESS"]], [
      ["Design ready", "Me", on(5), "In Progress", "0.6"],
      ["Content written", "Me", on(12), "Not Started", "0.1"],
      ["Site live", "Me", on(24), "Not Started", "0"],
    ]),
    h2("Links"),
    bookmark("https://www.figma.com", "Figma", "Design files and the style guide"),
    bookmark("https://github.com", "GitHub", "The site's code"),
    toggle("Decisions", [bullet("Static site, no CMS"), bullet("Dark and light themes from day one")]),
  ]),

  app("reading_list", "Reading list", "📚", [
    quote("A reader lives a thousand lives before he dies."),
    gallery("On my shelf", [
      ["#3E5C76", "Atomic Habits", "James Clear"], ["#B5651D", "The Hobbit", "J. R. R. Tolkien"], ["#2E7D32", "Sapiens", "Yuval Noah Harari"], ["#6A1B9A", "Dune", "Frank Herbert"],
    ]),
    h2("Books"),
    database("Books", [["Title", "TEXT"], ["Author", "TEXT"], ["Status", "SELECT", { Reading: "#2196F3", Finished: "#4CAF50", "Want to read": "#9E9E9E" }], ["Rating", "NUMBER"], ["Read", "PROGRESS"]], [
      ["Atomic Habits", "James Clear", "Finished", "5", "1"],
      ["Dune", "Frank Herbert", "Reading", "", "0.4"],
      ["Sapiens", "Yuval Noah Harari", "Want to read", "", "0"],
    ]),
    h2("Books per month"),
    chart("BAR", [["Sep", 2], ["Oct", 1], ["Nov", 3], ["Dec", 2]]),
    toggle("Favourite quotes", [quote("You do not rise to the level of your goals. You fall to the level of your systems."), quote("Fear is the mind-killer.")]),
  ]),

  app("trip_planner", "Trip planner", "✈️", [
    countdown("Departure", 45),
    callout("Passport, tickets, charger, travel insurance: check the night before.", "🧳", "#FF9800"),
    h2("Itinerary"),
    timeline([
      ["Flight", 0, 8, 3, "#1E88E5"], ["Old town walk", 0, 11.5, 2, "#43A047"], ["Museum", 1, 9, 2.5, "#8E24AA"], ["Food tour", 1, 12, 2, "#F4511E"],
      ["Day trip to the coast", 2, 8, 9, "#00897B"], ["Market and souvenirs", 3, 9.5, 3, "#FDD835"], ["Flight home", 4, 10, 3, "#1E88E5"],
    ], { mode: "CUSTOM", customDays: ["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6", "Day 7"], startHour: 8, endHour: 22 }),
    h2("Packing"),
    toggle("Clothes", [todo("Light jacket"), todo("Walking shoes", true), todo("Swimsuit")], true),
    toggle("Tech", [todo("Phone charger"), todo("Power bank"), todo("Adapter plug")]),
    toggle("Documents", [todo("Passport", true), todo("Tickets"), todo("Hotel booking")]),
    h2("Budget"),
    chart("PIE", [["Flights", 420], ["Hotel", 380], ["Food", 220], ["Activities", 150]]),
    h2("Bookings"),
    bookmark("https://www.booking.com", "Hotel", "Check-in from 15:00"),
  ]),

  app("study_dashboard", "Study dashboard", "🎓", [
    callout("One focused session at a time: 50 minutes on, 10 off.", "🧠", "#26A69A"),
    timer(50, 10),
    h2("Courses"),
    database("Courses", [["Course", "TEXT"], ["Progress", "PROGRESS"], ["Next exam", "DATE"], ["Grade", "NUMBER"]], [
      ["Algorithms", "0.7", on(9), "17"],
      ["Machine learning", "0.45", on(16), ""],
      ["Statistics", "0.9", on(30), "19"],
    ]),
    h2("Exams and deadlines"),
    calendar([[9, "Algorithms exam", "Chapters 1–6"], [16, "ML project due", "Report and code"], [30, "Statistics final", "Bring a calculator"]]),
    h2("Notes"),
    toggle("Cues and questions", [bullet("What makes an algorithm greedy?"), bullet("When does dynamic programming help?")], true),
    toggle("Main notes", [txt("Greedy: take the best choice now and never look back. Works when local best leads to global best.")]),
    toggle("Summary", [txt("Write three sentences that explain today's topic to a friend.")]),
    h2("Resources"),
    bookmark("https://www.khanacademy.org", "Khan Academy", "Free lessons and practice"),
  ]),

  app("monthly_budget", "Monthly budget", "💰", [
    callout("Pay yourself first: move savings on payday, spend what's left.", "💡", "#4CAF50"),
    progress("Savings goal", 1200, 5000, "$"),
    h2("Transactions"),
    database("This month", [["Item", "TEXT"], ["Category", "SELECT", { Home: "#5C6BC0", Food: "#FF9800", Transport: "#26A69A", Fun: "#EC407A", Income: "#4CAF50" }], ["Amount", "NUMBER"], ["Date", "DATE"]], [
      ["Salary", "Income", "3200", on(-20)],
      ["Rent", "Home", "-1100", on(-19)],
      ["Groceries", "Food", "-86", on(-12)],
      ["Metro card", "Transport", "-45", on(-10)],
      ["Cinema", "Fun", "-24", on(-4)],
    ], [2]),
    h2("Where it goes"),
    chart("PIE", [["Home", 1100], ["Food", 320], ["Transport", 90], ["Fun", 140]]),
    h2("Bills"),
    todo("Rent", true),
    todo("Phone"),
    todo("Internet"),
    todo("Electricity"),
  ]),

  app("training_program", "Training program", "🏋️", [
    callout("Progressive overload: add a little weight or a rep every week.", "💪", "#E64A19"),
    h2("Weekly split"),
    table([["Day", "Focus", "Notes"], ["Monday", "Push", "Chest, shoulders, triceps"], ["Wednesday", "Pull", "Back and biceps"], ["Friday", "Legs", "Squats first"], ["Sunday", "Cardio", "30 min easy run"]]),
    h2("Exercises"),
    database("Today", [["Exercise", "TEXT"], ["Sets", "NUMBER"], ["Reps", "NUMBER"], ["Weight (kg)", "NUMBER"], ["Volume", "FORMULA", { __formula: "{Sets} * {Reps} * {Weight (kg)}" }]], [
      ["Bench press", "4", "8", "60", ""],
      ["Overhead press", "3", "10", "35", ""],
      ["Dips", "3", "12", "0", ""],
    ]),
    h2("Squat progress (kg)"),
    chart("LINE", [["Week 1", 70], ["Week 2", 72.5], ["Week 3", 75], ["Week 4", 77.5], ["Week 5", 80]]),
    h2("Rest timer"),
    timer(3, 1),
    toggle("Warm-up", [num("5 minutes on the bike"), num("Leg swings and arm circles"), num("Two light sets of the first exercise")]),
  ]),

  app("year_goals", "Year goals", "🎯", [
    callout("Word of the year: Consistency.", "🌱", "#43A047"),
    gallery("Vision board", [["#1565C0", "Run a half marathon", ""], ["#F9A825", "Visit Japan", ""], ["#6D4C41", "Read 24 books", ""], ["#00897B", "Learn to cook 10 dishes", ""]]),
    h2("Goals"),
    database("Goals", [["Goal", "TEXT"], ["Area", "SELECT", { Health: "#E53935", Learning: "#3949AB", Travel: "#00897B", Money: "#43A047" }], ["Progress", "PROGRESS"], ["By", "DATE"], ["Status", "STATUS", STATUS]], [
      ["Half marathon", "Health", "0.3", on(150), "In Progress"],
      ["24 books", "Learning", "0.25", on(330), "In Progress"],
      ["Trip to Japan", "Travel", "0", on(240), "Not Started"],
      ["Emergency fund", "Money", "0.5", on(200), "In Progress"],
    ]),
    h2("This month"),
    todo("Run three times a week"),
    todo("Finish two books"),
    todo("Open a savings account", true),
    h2("Reviews"),
    toggle("Q1", [txt("What went well? What will I change?")]),
    toggle("Q2", [txt("")]),
    toggle("Q3", [txt("")]),
    toggle("Q4", [txt("")]),
  ]),

  app("recipe_book", "Recipe book", "🍳", [
    gallery("Favourites", [["#C62828", "Tomato pasta", "20 min"], ["#EF6C00", "Butter chicken", "45 min"], ["#558B2F", "Green curry", "30 min"], ["#F9A825", "Banana bread", "1 h"]]),
    h2("Recipes"),
    database("Recipes", [["Recipe", "TEXT"], ["Minutes", "NUMBER"], ["Tags", "MULTI_SELECT", { Quick: "#4CAF50", Vegetarian: "#8BC34A", Dinner: "#FF7043", Baking: "#FFB300" }], ["Rating", "NUMBER"]], [
      ["Tomato pasta", "20", "Quick,Vegetarian", "5"],
      ["Butter chicken", "45", "Dinner", "5"],
      ["Green curry", "30", "Dinner,Vegetarian", "4"],
      ["Banana bread", "60", "Baking", "4"],
    ]),
    h2("Tomato pasta"),
    toggle("Ingredients", [bullet("200 g spaghetti"), bullet("1 can of tomatoes"), bullet("2 cloves of garlic"), bullet("Olive oil, basil, salt")], true),
    toggle("Steps", [num("Cook the pasta in salted water."), num("Fry the garlic in olive oil, add the tomatoes, simmer 10 minutes."), num("Mix with the pasta, finish with basil.")]),
    h2("Shopping list"),
    todo("Spaghetti"),
    todo("Tomatoes"),
    todo("Basil", true),
  ]),

  app("meeting_notes", "Meeting notes", "🗒️", [
    h2("Meetings"),
    database("Meetings", [["Meeting", "TEXT"], ["Date", "DATE"], ["People", "MULTI_SELECT", { Sara: "#EC407A", Ali: "#42A5F5", Team: "#66BB6A" }], ["Decision", "TEXT"], ["Status", "STATUS", STATUS]], [
      ["Weekly sync", on(-7), "Team", "Ship the beta on Friday", "Done"],
      ["Design review", on(-2), "Sara,Ali", "Keep the dark theme", "Done"],
      ["Planning", on(3), "Team", "", "Not Started"],
    ]),
    divider(),
    h2("Planning"),
    callout("Goal of this meeting: agree on next month's priorities.", "📌", "#5C6BC0"),
    toggle("Agenda", [num("What shipped last month"), num("Ideas for next month"), num("Who does what")], true),
    toggle("Decisions", [bullet("")]),
    toggle("Action items", [todo("Share the slides"), todo("Book the next meeting")]),
    h2("Follow-ups"),
    kanban([["To do", [["Send the summary", 3, ["Me"]]]], ["Doing", [["Update the roadmap", 2, ["Sara"]]]], ["Done", [["Book the room", 1, ["Ali"]]]]]),
  ]),
];

const set = (key: string) => new Set<string>(templates.json<string[]>(key, []));
const saveSet = (key: string, s: Set<string>) => templates.set(key, "stringSet", JSON.stringify([...s]));
const custom = (key: string) => templates.json<Layout[]>(key, []);

export function activeLayouts(): { app: Layout[]; mine: Layout[] } {
  const gone = new Set([...set("deleted_app_templates"), ...set("perm_deleted_app_templates")]);
  return { app: APP_LAYOUTS.filter((l) => l.id === "empty" || !gone.has(l.id)), mine: custom("custom_templates") };
}
export function trashedLayouts(): Layout[] {
  const perm = set("perm_deleted_app_templates");
  return [...APP_LAYOUTS.filter((l) => set("deleted_app_templates").has(l.id) && !perm.has(l.id)), ...custom("trashed_custom_templates")];
}
/** The blocks to start a new space from (fresh ids every time). */
export function layoutBlocks(l: Layout): Block[] {
  try {
    return (JSON.parse(l.blocksJson) as Partial<Block>[]).map(normalizeBlock).map(reId);
  } catch {
    return [];
  }
}
export async function saveLayout(name: string, icon: string, blocks: Block[]) {
  const l: Layout = { id: crypto.randomUUID(), name: name.trim(), icon: icon || "📁", blocksJson: JSON.stringify(blocks.map(reId)), isAppDefault: false };
  await templates.setJson("custom_templates", [...custom("custom_templates"), l]);
}
export async function trashLayout(l: Layout) {
  if (l.isAppDefault) return saveSet("deleted_app_templates", set("deleted_app_templates").add(l.id));
  await templates.setJson("custom_templates", custom("custom_templates").filter((x) => x.name !== l.name));
  await templates.setJson("trashed_custom_templates", [...custom("trashed_custom_templates"), l]);
}
export async function restoreLayout(l: Layout) {
  if (l.isAppDefault) {
    const s = set("deleted_app_templates");
    s.delete(l.id);
    return saveSet("deleted_app_templates", s);
  }
  await templates.setJson("trashed_custom_templates", custom("trashed_custom_templates").filter((x) => x.name !== l.name));
  await templates.setJson("custom_templates", [...custom("custom_templates"), l]);
}
export async function deleteLayoutForever(l: Layout) {
  if (l.isAppDefault) return saveSet("perm_deleted_app_templates", set("perm_deleted_app_templates").add(l.id));
  await templates.setJson("trashed_custom_templates", custom("trashed_custom_templates").filter((x) => x.name !== l.name));
}
