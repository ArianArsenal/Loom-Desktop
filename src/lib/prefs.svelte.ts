// Settings, loaded once and kept in memory. `prefs` = the phone's settings (DataStore keys, same names
// and types; they travel in backups). `laptop` = settings that only make sense here (never exported).
import { prefsApi, type Pref } from "./api";

class Prefs {
  values = $state<Record<string, Pref>>({});
  loaded = $state(false);
  constructor(private store: string) {}

  async load() {
    const all = await prefsApi.all(this.store);
    this.values = Object.fromEntries(all.map((p) => [p.key, p]));
    this.loaded = true;
  }

  str(key: string, fallback = ""): string {
    return this.values[key]?.value ?? fallback;
  }
  int(key: string, fallback = 0): number {
    const v = this.values[key]?.value;
    const n = v == null ? NaN : Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  bool(key: string, fallback = false): boolean {
    const v = this.values[key]?.value;
    return v == null ? fallback : v === "true";
  }
  json<T>(key: string, fallback: T): T {
    const v = this.values[key]?.value;
    if (!v) return fallback;
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }

  /** type: int | long | float | double | bool | string | stringSet (as on the phone) */
  async set(key: string, type: string, value: string | number | boolean | null) {
    const text = value == null ? null : String(value);
    await prefsApi.set(key, type, text, this.store);
    if (text == null) delete this.values[key];
    else this.values[key] = { key, type, value: text };
  }
  setJson(key: string, value: unknown) {
    return this.set(key, "string", JSON.stringify(value));
  }
}

export const prefs = new Prefs("prefs");
export const laptop = new Prefs("laptop");
/** The phone's layout (space template) store: custom layouts and which built-in ones are hidden. */
export const templates = new Prefs("templates");
