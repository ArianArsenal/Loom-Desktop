// Voice notes of the diary (laptop only): kept by day in laptop settings ("diary_voice"), the files in
// Loom's media folder. They belong to that day's entry, so they move and go with it.
import { laptop } from "../prefs.svelte";

export type VoiceNote = { url: string; name: string };
const KEY = "diary_voice";
const all = () => laptop.json<Record<string, VoiceNote[]>>(KEY, {});

export const voiceOf = (dateId: string): VoiceNote[] => all()[dateId] ?? [];
export function setVoice(dateId: string, list: VoiceNote[]) {
  const next = { ...all() };
  if (list.length) next[dateId] = list;
  else delete next[dateId];
  return laptop.setJson(KEY, next);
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
