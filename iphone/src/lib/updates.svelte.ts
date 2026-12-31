// Updates: the only thing in Loom that goes online. At start and then once a day (while the switch in
// Settings ▸ Updates is on) Loom asks GitHub for the latest release's latest.json. A newer version
// shows as a dot on Settings and a note on Home; "Update now" downloads it, checks its signature
// (Loom's own key), installs it and restarts. Settings are kept in the laptop-only store.
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { flushAll } from "./flush";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { laptop } from "./prefs.svelte";

export const DAY = 86_400_000;
const AUTO = "update_auto_check";
const LAST = "update_last_checked";
const DISMISSED = "update_dismissed_version";

/** Due for an automatic check: switched on, and never checked or a day ago or more. */
export const due = (auto: boolean, last: number, now: number) => auto && (last <= 0 || now - last >= DAY);

export interface NewVersion {
  version: string;
  notes: string;
  date: string;
}

class Updates {
  available = $state<NewVersion | null>(null);
  checking = $state(false);
  error = $state("");
  /** 0–1 while downloading; null otherwise */
  progress = $state<number | null>(null);
  installing = $state(false);
  #update: Update | null = null;
  #enabled = false;

  get auto() {
    return laptop.bool(AUTO, true);
  }
  get lastChecked() {
    return laptop.int(LAST, 0);
  }
  /** The Home note is hidden for a version after "Not now" (the dot on Settings stays) */
  get showOnHome() {
    return !!this.available && laptop.str(DISMISSED) !== this.available.version;
  }

  setAuto(on: boolean) {
    return laptop.set(AUTO, "bool", on);
  }
  dismiss() {
    if (this.available) laptop.set(DISMISSED, "string", this.available.version);
  }

  async checkNow() {
    if (this.checking) return;
    this.checking = true;
    this.error = "";
    try {
      const u = await check({ timeout: 20_000 });
      this.#update = u;
      this.available = u ? { version: u.version, notes: u.body ?? "", date: u.date ?? "" } : null;
      await laptop.set(LAST, "long", Date.now());
    } catch (e) {
      const msg = String(e);
      if (/valid release JSON|platform .* was not found|fallback platforms/i.test(msg)) {
        // GitHub answered, but its latest release has no update for this computer: nothing newer to install
        this.#update = null;
        this.available = null;
        await laptop.set(LAST, "long", Date.now());
      } else {
        this.error = /error sending request|dns|connect|timed? ?out|network/i.test(msg) ? "Couldn't reach GitHub. Check your internet connection." : `Couldn't check for updates: ${msg}`;
      }
    } finally {
      this.checking = false;
    }
  }

  async install() {
    if (!this.#update || this.installing) return;
    this.installing = true;
    this.error = "";
    let total = 0;
    let got = 0;
    try {
      // The installer closes Loom: everything typed is saved first
      await flushAll();
      await this.#update.downloadAndInstall((ev) => {
        if (ev.event === "Started") {
          total = ev.data.contentLength ?? 0;
          this.progress = 0;
        } else if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          this.progress = total ? Math.min(1, got / total) : null;
        } else if (ev.event === "Finished") {
          this.progress = 1;
        }
      });
      // Windows closes Loom for the installer and opens the new version itself; a Mac restarts here
      await relaunch();
    } catch (e) {
      this.error = `The update didn't install: ${e}`;
      this.installing = false;
      this.progress = null;
    }
  }

  /** Called once at start. Off in dev and test builds. */
  async start() {
    if (this.#enabled) return;
    this.#enabled = true;
    const [installed, testing] = await Promise.all([invoke<boolean>("is_installed"), invoke<boolean>("test_mode")]);
    if (!installed || testing) return;
    // Every start (so a version found earlier shows again), then once a day while Loom runs
    setTimeout(() => this.auto && this.checkNow(), 4_000);
    setInterval(() => due(this.auto, this.lastChecked, Date.now()) && this.checkNow(), 3_600_000);
  }

  /** For the tests: pretend a version is out (nothing is downloaded). */
  fake(version: string | null, notes = "") {
    this.#update = null;
    this.available = version ? { version, notes, date: "" } : null;
  }
}

export const updates = new Updates();
(window as any).__loomUpdates = updates;
