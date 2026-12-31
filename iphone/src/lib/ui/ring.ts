// A finished timer: a short chime, and the taskbar icon flashes when Loom is in the background
// (no Windows notifications). Used by the rest timer and by Spaces' timer and countdown blocks.
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";

/** Two soft notes, made on the fly (no sound file). */
export function chime() {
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

/** sound: a bundled file (e.g. the phone's "/sounds/chimes.mp3"); the made-up chime if it can't play. */
export function ring(sound?: string) {
  if (sound) {
    const a = new Audio(sound);
    a.volume = 0.8;
    a.play().then(() => ((window as any).__loomLastChime = Date.now())).catch(chime);
  } else chime();
  if (!document.hasFocus()) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
}
