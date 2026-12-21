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
