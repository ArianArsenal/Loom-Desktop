// The lock: an optional in-app password (set in Settings ▸ Privacy) that opening private spaces,
// private diary entries and (if chosen) Loom itself asks for. Once it's entered, everything stays open
// until Loom closes or "Lock now". The hash lives in the laptop settings, which backups never carry.
import { laptop } from "../prefs.svelte";
import { checkPassword, hashPassword, waitAfter } from "./password";
import { newKey, resealAll, unlockWith, vault } from "./vault";
import { versions } from "../data/live.svelte";

const HASH = "lock_password";
const ON_START = "lock_on_start";
const FAILURES = "lock_failures";
const UNTIL = "lock_wait_until";

class Lock {
  unlocked = $state(false);
  /** The open "enter your password" prompt, if any */
  asking = $state<{ reason: string; resolve: (ok: boolean) => void } | null>(null);

  get hasPassword() {
    return !!laptop.str(HASH);
  }
  get onStart() {
    return this.hasPassword && laptop.bool(ON_START);
  }
  setOnStart = (on: boolean) => laptop.set(ON_START, "bool", on);
  /** Milliseconds left before another try is allowed */
  waitLeft = (now = Date.now()) => Math.max(0, laptop.int(UNTIL, 0) - now);

  async setPassword(password: string) {
    // With encryption on, everything sealed with the old password is opened and sealed again with the new
    if (vault.enabled && vault.ready) {
      await resealAll(false);
      await newKey(password);
      await resealAll(true);
    } else await unlockWith(password);
    await laptop.set(HASH, "string", await hashPassword(password));
    await laptop.set(FAILURES, "int", 0);
    this.unlocked = true;
  }
  async removePassword() {
    // Encryption needs the password: everything is opened first
    if (vault.enabled) {
      await resealAll(false);
      await laptop.set("enc_private", "bool", false);
    }
    await laptop.set(HASH, "string", null);
    await laptop.set(ON_START, "bool", null);
    this.unlocked = false;
    vault.forget();
  }
  /** Checks a try (counting wrong ones); a right one unlocks. "wait" while too many were wrong. */
  async verify(password: string): Promise<"ok" | "wrong" | "wait"> {
    if (this.waitLeft() > 0) return "wait";
    if (await checkPassword(password, laptop.str(HASH))) {
      await laptop.set(FAILURES, "int", 0);
      await unlockWith(password);
      // Anything made private while locked (it couldn't be sealed then) is sealed now
      if (vault.enabled) resealAll(true).catch(() => {});
      this.unlocked = true;
      // Pages showing sealed things load them again, now opened
      if (vault.enabled) versions.bump("diary_notes", "space_blocks");
      return "ok";
    }
    const failures = laptop.int(FAILURES, 0) + 1;
    await laptop.set(FAILURES, "int", failures);
    const wait = waitAfter(failures);
    if (wait) await laptop.set(UNTIL, "long", Date.now() + wait * 1000);
    return "wrong";
  }
  /** Things made private in this session stay open to whoever locked them (like the phone) */
  #madePrivate = $state<string[]>([]);
  allow(id: string | number) {
    const key = String(id);
    if (!this.#madePrivate.includes(key)) this.#madePrivate = [...this.#madePrivate, key];
  }
  /** Whether a private thing can show now without asking */
  isOpen = (id: string | number) => !this.hasPassword || this.unlocked || this.#madePrivate.includes(String(id));
  lockNow() {
    this.unlocked = false;
    vault.forget();
    this.#madePrivate = [];
  }
  /**
   * Resolves true when it's open: no password set, already unlocked, or the right password entered now.
   * False when the prompt is cancelled.
   */
  require(reason: string, id: string | number = ""): Promise<boolean> {
    if (this.isOpen(id)) return Promise.resolve(true);
    this.asking?.resolve(false);
    return new Promise((resolve) => (this.asking = { reason, resolve }));
  }
  /** Always asks for the password (when one is set), even while unlocked: for changing what is private */
  confirm(reason: string): Promise<boolean> {
    if (!this.hasPassword) return Promise.resolve(true);
    this.asking?.resolve(false);
    return new Promise((resolve) => (this.asking = { reason, resolve }));
  }
  answer(ok: boolean) {
    const a = this.asking;
    this.asking = null;
    a?.resolve(ok);
  }
}
export const lock = new Lock();
