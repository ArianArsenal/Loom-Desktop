// Timer and countdown blocks ring at their end even when their page isn't open (like the rest timer):
// each running one is scheduled here, for as long as Loom runs. Opening the page again re-schedules.
import { ring } from "../ui/ring";

const pending = new Map<string, { at: number; t: ReturnType<typeof setTimeout> }>();

export function schedule(key: string, at: number, onEnd?: () => void) {
  const old = pending.get(key);
  if (old?.at === at) return;
  cancel(key);
  const ms = at - Date.now();
  if (ms <= 0) return;
  pending.set(key, {
    at,
    // setTimeout tops out at ~24.8 days: far countdowns re-check then
    t: setTimeout(() => {
      pending.delete(key);
      if (Date.now() < at - 500) return schedule(key, at, onEnd);
      ring("/sounds/chimes.mp3");
      onEnd?.();
    }, Math.min(ms, 2 ** 31 - 1)),
  });
}
export function cancel(key: string) {
  const old = pending.get(key);
  if (old) clearTimeout(old.t);
  pending.delete(key);
}
