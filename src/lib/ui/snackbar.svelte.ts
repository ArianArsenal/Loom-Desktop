// One message at a time at the bottom, optionally with an Undo action (like the phone's snackbar).

interface Message {
  id: number;
  text: string;
  actionLabel?: string;
  action?: () => void;
}

class Snackbar {
  current = $state<Message | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #next = 1;

  show(text: string, actionLabel?: string, action?: () => void) {
    clearTimeout(this.#timer);
    this.current = { id: this.#next++, text, actionLabel, action };
    this.#timer = setTimeout(() => (this.current = null), action ? 6000 : 3500);
  }
  undo(text: string, undo: () => void) {
    this.show(text, "Undo", undo);
  }
  dismiss() {
    clearTimeout(this.#timer);
    this.current = null;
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
