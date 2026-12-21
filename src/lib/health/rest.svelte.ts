// Rest between sets: a countdown in the Workouts card. At the end a soft chime plays, the bar turns
// green and, when Loom is in the background, its taskbar button flashes.
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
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
    chime();
    if (!document.hasFocus()) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
    setTimeout(() => (this.finished = false), 4000);
  }
}

export const rest = new Rest();
(window as any).__loomRest = rest; // the tests start short rests through this

/** Two soft notes, made on the fly (no sound file). */
function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
    setTimeout(() => ctx.close(), 1200);
    (window as any).__loomLastChime = Date.now(); // lets the tests see that it played
  } catch {
    // No audio device: the visual cue is enough
  }
}
