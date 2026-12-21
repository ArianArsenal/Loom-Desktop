// Layouts: ready-made spaces (port of util/TemplateManager.kt). The seven built-in ones plus the
// user's own, kept in the phone's "templates" store (custom_templates, trashed_custom_templates,
// deleted_app_templates, perm_deleted_app_templates) so they travel in backups both ways.
import { newBlock, normalizeBlock, reId, type Block } from "../data/spaces";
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

export const APP_LAYOUTS: Layout[] = [
  app("empty", "Empty Space", "📄", []),
  app("project_roadmap", "Project Roadmap", "🗺️", [
    b("HEADING", "Project Overview"), b("TEXT", "Define the main objectives and scope here."), b("HEADING_4", "Task Board"), b("KANBAN"),
    b("DIVIDER"), b("HEADING_2", "Meeting Notes"), b("BULLET", "Kickoff discussion points..."),
  ]),
  app("cornell_notes", "Cornell Notes System", "📝", [
    b("HEADING", "Topic / Objective"), b("HEADING_2", "Cues & Questions"), b("BULLET"), b("HEADING_2", "Main Notes"), b("BULLET"),
    b("DIVIDER"), b("HEADING_2", "Summary"), b("TEXT"),
  ]),
  app("finance_budget", "Budget & Finance Dashboard", "💰", [
    b("HEADING", "Monthly Budget"),
    b("TABLE", "", { tableData: [["Expense", "Amount", "Status"], ["Rent / Mortgage", "", ""], ["Groceries", "", ""]] }),
    b("HEADING_2", "Financial Goals"), b("TODO", "Save 20% of income"), b("TODO", "Pay off remaining debt"),
  ]),
  app("workout", "Home Workout Protocol", "💪", [
    b("HEADING_2", "Today's Split"), b("TIMER"), b("HEADING_3", "Exercises"), b("TODO", "Pull-ups (3x8)"),
    b("TODO", "Adjustable Dumbbell Press (4x10)"), b("TODO", "Bodyweight Dips (3x12)"),
  ]),
  app("study_dash", "Study Dashboard", "🎓", [
    b("HEADING_2", "Coursework & Quera Assignments"), b("TODO", "Complete algorithmic problem set"), b("TIMER"), b("HEADING_3", "Thesis Draft Notes"),
    b("BULLET", "Literature review on automated LLM testing tools"), b("BULLET", "Refactoring proposal outline"),
  ]),
  app("skincare", "AM/PM Skincare Cycle", "✨", [
    b("HEADING_2", "Morning Routine"), b("TODO", "Hyaluronic Acid"), b("TODO", "Vitamin C Serum"), b("TODO", "Sunscreen"), b("DIVIDER"),
    b("HEADING_2", "Evening Routine"), b("TODO", "Niacinamide"), b("TODO", "Moisturizer"),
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
