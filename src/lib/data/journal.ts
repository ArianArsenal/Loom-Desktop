// Journal basics shared by Calendar and (later) Diary: moods and an entry's preview text
// (port of ui/notes/Journal.kt Moods and NoteListScreen.entryPreview).
import { decodeList } from "./live.svelte";

export interface DiaryNote {
  id: number;
  title: string;
  content: string;
  timestamp: number;
  blocksJson: string;
  isPrivate: boolean;
  dateId: string;
  mood: number;
}
export const FACES = ["😫", "😕", "😐", "🙂", "😄"];
export const LABELS = ["Awful", "Bad", "Okay", "Good", "Great"];
export const moodFace = (mood: number) => FACES[mood - 1] ?? null;
export const moodLabel = (mood: number) => LABELS[mood - 1] ?? null;

const ZWSP = String.fromCharCode(0x200b);
/** The entry's text: its text and checklist blocks, or the old plain content. */
export function entryPreview(n: DiaryNote): string {
  const blocks = decodeList<{ type: string; content: string; isChecked?: boolean }>(n.blocksJson);
  const text = blocks
    .filter((b) => b.type === "text" || b.type === "check")
    .map((b) => (b.type === "check" ? (b.isChecked ? "[x] " : "[ ] ") : "") + (b.content ?? "").replaceAll(ZWSP, ""))
    .join("\n");
  return text.trim() ? text : n.content;
}
