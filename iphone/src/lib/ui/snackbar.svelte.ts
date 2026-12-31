// One message at a time at the bottom, optionally with an Undo action (like the phone's snackbar).
// A message with Undo is never pushed away by a plain message (that waits its turn); a newer Undo takes
// its place. The last 10 messages are kept.

interface Message {
  id: number;
  text: string;
  actionLabel?: string;
  action?: () => void;
}

class Snackbar {
  current = $state<Message | null>(null);
  /** The last 10 messages, newest first (with when they showed) */
  history = $state<{ text: string; at: number }[]>([]);
  #queue: Message[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #next = 1;

  show(text: string, actionLabel?: string, action?: () => void) {
    const m = { id: this.#next++, text, actionLabel, action };
    this.history = [{ text, at: Date.now() }, ...this.history].slice(0, 10);
    // A plain message waits while an Undo is showing (so the Undo can't be pushed away); a newer Undo
    // shows at once, since the latest action is the one to undo
    if (this.current?.action && !m.action) return void this.#queue.push(m);
    this.#present(m);
  }
  #present(m: Message) {
    clearTimeout(this.#timer);
    this.current = m;
    this.#timer = setTimeout(() => this.#advance(), m.action ? 6000 : 3500);
  }
  #advance() {
    const next = this.#queue.shift();
    if (next) this.#present(next);
    else this.current = null;
  }
  undo(text: string, undo: () => void) {
    this.show(text, "Undo", undo);
  }
  dismiss() {
    clearTimeout(this.#timer);
    this.#advance();
  }
}

export const snackbar = new Snackbar();

/**
 * Open modal dialogs, oldest first. Everything outside the top one can't be clicked, so the message
 * bar is shown inside the top dialog (or on the page when none is open).
 */
class Layers {
  stack = $state<number[]>([]);
  #next = 1;
  open() {
    const id = this.#next++;
    this.stack = [...this.stack, id];
    return id;
  }
  close(id: number) {
    this.stack = this.stack.filter((x) => x !== id);
  }
  get top() {
    return this.stack.at(-1) ?? 0;
  }
}
export const layers = new Layers();
