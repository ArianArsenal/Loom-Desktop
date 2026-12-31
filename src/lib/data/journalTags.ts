// Journal entries can have several tags. The entry's own `tag` (what the phone knows) is the first one picked,
// and gives the entry its colour; the others are kept here by entry id, in the backed-up settings.
// A tag can be private: every entry with it is private (needs the password), and stops being private when
// the tag comes off it or the tag is made not private.
import { prefs } from "../prefs.svelte";
import { list, save } from "./live.svelte";
import type { DiaryNote } from "./journal";

const EXTRA = "journal_tags";
const PRIVATE = "private_tags";
type Extras = Record<string, string[]>;

export const extrasAll = () => prefs.json<Extras>(EXTRA, {});
export const setExtrasAll = (m: Extras) => prefs.setJson(EXTRA, m);
/** All tags of an entry, the colour-giving one first */
export const tagsOfEntry = (n: { id: number; tag: string }, extras: Extras = extrasAll()) =>
  [...new Set([n.tag, ...(n.id ? (extras[String(n.id)] ?? []) : [])].filter(Boolean))];
export async function setExtraTags(id: number, names: string[]) {
  if (!id) return;
  const m = { ...extrasAll() };
  if (names.length) m[String(id)] = names;
  else delete m[String(id)];
  await setExtrasAll(m);
}

export const privateTags = () => prefs.json<string[]>(PRIVATE, []);
export const setPrivateTags = (names: string[]) => prefs.setJson(PRIVATE, [...new Set(names)]);
export const isPrivateTag = (name: string, priv: string[] = privateTags()) => priv.includes(name);
export const hasPrivateTag = (names: string[], priv: string[] = privateTags()) => names.some((t) => priv.includes(t));

/**
 * Makes a tag private or not, and every entry with it follows (an entry with another private tag stays
 * private). The caller asks for the password first. Gives back Undo.
 */
export async function setTagPrivate(name: string, on: boolean): Promise<() => Promise<void>> {
  const before = privateTags();
  const after = on ? [...before, name] : before.filter((t) => t !== name);
  await setPrivateTags(after);
  const extras = extrasAll();
  const changed: DiaryNote[] = [];
  for (const n of await list<DiaryNote>("diary_notes")) {
    const tags = tagsOfEntry(n, extras);
    if (!tags.includes(name)) continue;
    const priv = hasPrivateTag(tags, after);
    if (priv !== n.isPrivate) {
      changed.push(n);
      await save("diary_notes", { ...n, isPrivate: priv });
    }
  }
  return async () => {
    await setPrivateTags(before);
    for (const n of changed) await save("diary_notes", { ...n });
  };
}
