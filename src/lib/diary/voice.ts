// Voice notes of the diary: kept by day in the settings backups and sync carry ("diary_voice"), the files in
// Loom's media folder. They belong to that day's entry, so they move and go with it. Older versions kept the list
// in laptop settings: those are still shown, and move over once that day is changed.
import { laptop, prefs } from "../prefs.svelte";

export type VoiceNote = { url: string; name: string };
const KEY = "diary_voice";
function all(): Record<string, VoiceNote[]> {
  const out = { ...prefs.json<Record<string, VoiceNote[]>>(KEY, {}) };
  for (const [day, list] of Object.entries(laptop.json<Record<string, VoiceNote[]>>(KEY, {}))) {
    const have = out[day] ?? [];
    out[day] = [...have, ...(list ?? []).filter((v) => !have.some((x) => x.url === v.url))];
  }
  return out;
}

export const voiceOf = (dateId: string): VoiceNote[] => all()[dateId] ?? [];
export async function setVoice(dateId: string, list: VoiceNote[]) {
  const next = { ...all() };
  if (list.length) next[dateId] = list;
  else delete next[dateId];
  // That day now lives only in the backed-up list (otherwise a deleted note would come back from the old one)
  const old = laptop.json<Record<string, VoiceNote[]>>(KEY, {});
  if (dateId in old) {
    const { [dateId]: _, ...rest } = old;
    await laptop.setJson(KEY, rest);
  }
  return prefs.setJson(KEY, next);
}
/** Takes a day's voice notes away (its entry was deleted); returns them for Undo. */
export function takeVoice(dateId: string): VoiceNote[] {
  const had = voiceOf(dateId);
  if (had.length) setVoice(dateId, []);
  return had;
}
/** Puts voice notes back on a day (Undo), after any it has now. */
export function putVoice(dateId: string, list: VoiceNote[]) {
  if (!list.length) return;
  const now = voiceOf(dateId);
  return setVoice(dateId, [...now, ...list.filter((v) => !now.some((x) => x.url === v.url))]);
}
/** The entry moved to another day: its voice notes go with it. */
export function moveVoice(from: string, to: string) {
  if (from === to) return;
  putVoice(to, takeVoice(from));
}
