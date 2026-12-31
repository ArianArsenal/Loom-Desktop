// Edits waiting in a short autosave delay (a space, a diary entry, a pinned card) register how to save
// them now, so closing the window or installing an update never loses the last words typed.
const savers = new Set<() => unknown>();
/** Registers a "save now"; returns how to unregister it. */
export function onFlush(save: () => unknown): () => void {
  savers.add(save);
  return () => savers.delete(save);
}
/** Saves everything waiting (each saver is tried even if another fails). */
export const flushAll = () => Promise.allSettled([...savers].map((s) => s()));
