// The journal (port of ui/notes: Journal.kt Moods/normalize, NoteListScreen.entryPreview, DiaryViewModel):
// one entry per day with a mood, feelings, a tag, text / checklist / photo blocks, and the day's facts.
import { homeDateLabel, isJalali, parseDateId } from "../dates.svelte";
import type { NoteTag } from "../home/homeData.svelte";
import { decodeList, list, remove, save } from "./live.svelte";
import type { DailyRecord } from "./records";
import { isScheduledOn, startDate, type Habit, type HabitCheck } from "./habits";
import { doneSets, type Exercise } from "./workouts";

export interface DiaryNote {
  id: number;
  title: string;
  content: string;
  timestamp: number;
  tag: string;
  imagesJson: string;
  blocksJson: string;
  isFavorite: boolean;
  isPrivate: boolean;
  isPinned: boolean;
  isChecklistMode: boolean;
  dateId: string;
  mood: number;
  feelingsJson: string;
}
export interface NoteBlock {
  id: string;
  type: string; // "text" | "check" | "image"
  content: string;
  isChecked?: boolean;
  width?: number;
  height?: number;
  isCropped?: boolean;
  alignment?: string; // "Start" | "Center" | "End"
}

export const FACES = ["😫", "😕", "😐", "🙂", "😄"];
export const LABELS = ["Awful", "Bad", "Okay", "Good", "Great"];
export const FEELINGS = ["Calm", "Happy", "Grateful", "Motivated", "Tired", "Stressed", "Anxious", "Sad"];
export const moodFace = (mood: number) => FACES[mood - 1] ?? null;
export const moodLabel = (mood: number) => LABELS[mood - 1] ?? null;
export const DEFAULT_TAG = "Personal";

const ZWSP = String.fromCharCode(0x200b);
/** The phone marks text blocks with a leading zero-width space; the laptop keeps text clean. */
export const cleanText = (t: string) => (t ?? "").replaceAll(ZWSP, "");

/** A private entry sealed on a phone: its key never leaves that phone. */
export const isSealed = (n: Pick<DiaryNote, "blocksJson" | "title">) => n.blocksJson.startsWith("enc1:") || n.title.startsWith("enc1:");

/** The entry's text: its text and checklist blocks, or the old plain content. */
export function entryPreview(n: DiaryNote): string {
  if (isSealed(n)) return "Private entry that can't be opened on this computer";
  const text = decodeList<NoteBlock>(n.blocksJson)
    .filter((b) => b.type === "text" || b.type === "check")
    .map((b) => (b.type === "check" ? (b.isChecked ? "[x] " : "[ ] ") : "") + cleanText(b.content))
    .join("\n");
  return text.trim() ? text : n.content;
}

/** Lower case, and Arabic ي/ك/ى read as Persian ی/ک so search finds both spellings. */
export const normalize = (t: string) => t.toLowerCase().replaceAll("ي", "ی").replaceAll("ك", "ک").replaceAll("ى", "ی");

/** Search: private bodies are left out so it can't reveal what they say; the tag counts too. */
export function filterEntries(notes: DiaryNote[], query: string, tag: string | null): DiaryNote[] {
  const q = normalize(query.trim());
  return notes.filter((n) => {
    if (tag && n.tag !== tag) return false;
    if (!q) return true;
    const text = normalize(n.isPrivate || isSealed(n) ? "" : `${n.title} ${entryPreview(n)}`);
    return text.includes(q) || normalize(n.tag).includes(q);
  });
}

/** Newest day first. */
export const sortEntries = (notes: DiaryNote[]) => [...notes].sort((a, b) => b.dateId.localeCompare(a.dateId) || b.timestamp - a.timestamp);

/** "Friday, 4 December" (with the year when it isn't this year), or the Persian date. */
export function entryDateLabel(dateId: string, jalali = isJalali()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateId)) return dateId;
  const year = parseDateId(dateId).getFullYear();
  return homeDateLabel(dateId, jalali) + (!jalali && year !== new Date().getFullYear() ? `, ${year}` : "");
}

export interface DaySummary {
  sleepHours: number;
  exercisesDone: number;
  calories: number;
  waterMl: number;
  habitsDone: number;
  habitsTotal: number;
}
/** What the logs say about a day: sleep, workouts, food, water and habits. */
export function daySummary(dateId: string, rec: DailyRecord | undefined, exercises: Exercise[], habits: Habit[], checks: HabitCheck[]): DaySummary {
  const scheduled = habits.filter((h) => !h.archived && isScheduledOn(h, dateId) && startDate(h) <= dateId);
  const done = new Set(checks.filter((c) => c.dateId === dateId).map((c) => c.habitId));
  return {
    sleepHours: rec?.sleepHours ?? 0,
    exercisesDone: exercises.filter((e) => e.dateId === dateId && doneSets(e).length > 0).length,
    calories: rec?.calories ?? 0,
    waterMl: rec?.waterIntakeMl ?? 0,
    habitsDone: scheduled.filter((h) => done.has(h.id)).length,
    habitsTotal: scheduled.length,
  };
}
export function summaryParts(s: DaySummary): string[] {
  const out: string[] = [];
  if (s.sleepHours > 0) out.push(`😴 ${Number.isInteger(s.sleepHours) ? s.sleepHours : s.sleepHours.toFixed(1)} h`);
  if (s.exercisesDone > 0) out.push(`🏋️ ${s.exercisesDone} exercise${s.exercisesDone === 1 ? "" : "s"}`);
  if (s.calories > 0) out.push(`🍽️ ${s.calories} kcal`);
  if (s.waterMl > 0) out.push(`💧 ${(s.waterMl / 1000).toFixed(1)} L`);
  if (s.habitsTotal > 0) out.push(`✅ ${s.habitsDone}/${s.habitsTotal} habits`);
  return out;
}

export const newEntry = (dateId: string): DiaryNote => ({
  id: 0, title: "", content: "", timestamp: Date.now(), tag: DEFAULT_TAG, imagesJson: "[]", blocksJson: "[]",
  isFavorite: false, isPrivate: false, isPinned: false, isChecklistMode: false, dateId, mood: 0, feelingsJson: "[]",
});
/** Something worth saving: a title, mood, feelings, text or a photo. */
export const hasContent = (n: DiaryNote) =>
  !!n.title.trim() || n.mood > 0 || decodeList(n.feelingsJson).length > 0 ||
  decodeList<NoteBlock>(n.blocksJson).some((b) => b.type === "image" || cleanText(b.content).trim() !== "");

export const saveEntry = (n: DiaryNote) => save<DiaryNote>("diary_notes", { ...n, content: "", timestamp: Date.now() });
export const deleteEntry = (n: DiaryNote) => remove("diary_notes", { id: n.id });
export const restoreEntry = (n: DiaryNote) => save<DiaryNote>("diary_notes", { ...n });
/** The entry of a day, if it has one (one entry per day). */
export const entryOn = async (dateId: string) => (await list<DiaryNote>("diary_notes", { eq: { dateId } })).sort((a, b) => b.timestamp - a.timestamp)[0] ?? null;

export const addTag = (name: string, colorHex: string) => save("note_tags", { name: name.trim(), colorHex });
/** Deletes a tag; its entries move to "Personal" (never deleted). Returns what Undo needs. */
export async function deleteTag(tag: NoteTag, notes: DiaryNote[]): Promise<DiaryNote[]> {
  const affected = notes.filter((n) => n.tag === tag.name);
  for (const n of affected) await save("diary_notes", { ...n, tag: DEFAULT_TAG });
  await remove("note_tags", { name: tag.name });
  return affected;
}
export async function restoreTag(tag: NoteTag, affected: DiaryNote[]) {
  await save("note_tags", { ...tag });
  for (const n of affected) await save("diary_notes", { ...n });
}
