// Rest between sets: a countdown in the Workouts card. At the end a soft chime plays, the bar turns
// green and, when Loom is in the background, its taskbar button flashes.
import { ring } from "../ui/ring";
import { laptop } from "../prefs.svelte";

export const REST_CHOICES = [60, 90, 120, 180];

class Rest {
  endsAt = $state(0);
  now = $state(Date.now());
  /** Briefly true after the rest ends */
  finished = $state(false);
  #timer: ReturnType<typeof setInterval> | undefined;

  get seconds() {
    return laptop.int("rest_seconds", 90);
  }
  get running() {
    return this.endsAt > this.now;
  }
  get left() {
    return Math.max(0, Math.ceil((this.endsAt - this.now) / 1000));
  }

  choose(seconds: number) {
    laptop.set("rest_seconds", "int", seconds);
  }

  start(seconds = this.seconds) {
    this.finished = false;
    this.now = Date.now();
    this.endsAt = this.now + seconds * 1000;
    clearInterval(this.#timer);
    // Only ticks while a rest is running; nothing runs otherwise
    this.#timer = setInterval(() => {
      this.now = Date.now();
      if (this.now >= this.endsAt) this.#end();
    }, 250);
  }

  stop() {
    clearInterval(this.#timer);
    this.endsAt = 0;
    this.finished = false;
  }

  #end() {
    clearInterval(this.#timer);
    this.endsAt = 0;
    this.finished = true;
    ring();
    setTimeout(() => (this.finished = false), 4000);
  }
}

export const rest = new Rest();
(window as any).__loomRest = rest; // the tests start short rests through this
