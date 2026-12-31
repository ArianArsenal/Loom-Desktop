// Encryption of private diary entries and private spaces (laptop only, opt-in: Settings ▸ Privacy).
// The key comes from the app password (PBKDF2-SHA256, 210,000 rounds, its own salt) and is held only in
// memory while Loom is unlocked. A sealed entry keeps its date, mood and flags; its title, text and
// blocks become "LOOMENC1:<iv>:<data>" (AES-256-GCM). A sealed space keeps one ENCRYPTED block.
// Backups and phone sync carry them sealed: only this computer, with the password, can open them.
import { laptop, prefs } from "../prefs.svelte";
import { db } from "../api";

const PREFIX = "LOOMENC1:";
const ROUNDS = 210_000;
let key: CryptoKey | null = null;

export const isSealedText = (t: unknown): t is string => typeof t === "string" && t.startsWith(PREFIX);
export const vault = {
  get enabled() {
    return laptop.bool("enc_private");
  },
  get ready() {
    return key !== null;
  },
  forget() {
    key = null;
  },
};

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ROUNDS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function sealWith(k: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(value)));
  return `${PREFIX}${b64(iv)}:${b64(data)}`;
}
export async function openWith<T>(k: CryptoKey, text: string): Promise<T> {
  const [iv, data] = text.slice(PREFIX.length).split(":");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, k, unb64(data));
  return JSON.parse(new TextDecoder().decode(plain));
}

// The salt is also copied into the settings backups and sync carry, so the phone can open sealed items with the
// same password (the salt alone opens nothing). This laptop's own copy counts: an imported backup with another salt
// can't lock its items away. A laptop that had none (restored from a backup) takes the backed-up one.
async function keepSalt(salt: string) {
  if (laptop.str("enc_salt") !== salt) await laptop.set("enc_salt", "string", salt);
  if (prefs.str("enc_salt") !== salt) await prefs.set("enc_salt", "string", salt);
}
/** After the password was entered: the key for this session (a new salt the first time) */
export async function unlockWith(password: string) {
  const salt = laptop.str("enc_salt") || prefs.str("enc_salt") || b64(crypto.getRandomValues(new Uint8Array(16)));
  await keepSalt(salt);
  key = await deriveKey(password, unb64(salt));
}
/** A new password: a new salt and key (call reseal… around it to re-encrypt) */
export async function newKey(password: string) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  await keepSalt(salt);
  key = await deriveKey(password, unb64(salt));
}

// ---- Diary entries
type Note = { isPrivate: boolean; title: string; content: string; blocksJson: string; [k: string]: unknown };
export async function sealNote<T extends Note>(n: T): Promise<T> {
  if (!key || isSealedText(n.content)) return n;
  return { ...n, title: "", blocksJson: "[]", content: await sealWith(key, { title: n.title, content: n.content, blocksJson: n.blocksJson }) };
}
export async function openNote<T extends Note>(n: T): Promise<T> {
  if (!key || !isSealedText(n.content)) return n;
  try {
    const x = await openWith<{ title: string; content: string; blocksJson: string }>(key, n.content);
    return { ...n, ...x };
  } catch {
    return n; // another key (an old password): stays sealed
  }
}

// ---- Space blocks
type B = { id: string; type: string; content: string; [k: string]: unknown };
export const isSealedBlocks = (blocks: B[]) => blocks.length === 1 && blocks[0].type === "ENCRYPTED" && isSealedText(blocks[0].content);
export async function sealBlocks(blocks: B[]): Promise<B[]> {
  if (!key || isSealedBlocks(blocks)) return blocks;
  return [{ id: "sealed", type: "ENCRYPTED", content: await sealWith(key, blocks) } as B];
}
export async function openBlocks(blocks: B[]): Promise<B[]> {
  if (!key || !isSealedBlocks(blocks)) return blocks;
  try {
    return await openWith<B[]>(key, blocks[0].content);
  } catch {
    return blocks;
  }
}

// ---- Sealing or opening everything (turning encryption on or off, a new password)
export async function resealAll(seal: boolean) {
  if (!key) throw new Error("Unlock first");
  const notes = await db.list<Note & { id: number }>("diary_notes");
  for (const n of notes) {
    if (!n.isPrivate && !isSealedText(n.content)) continue;
    const plain = await openNote(n);
    if (isSealedText(plain.content)) continue; // sealed with another key: left as it is
    await db.upsert("diary_notes", seal && n.isPrivate ? await sealNote(plain) : plain);
  }
  const spaces = await db.list<{ id: string; isPrivate: boolean }>("notion_spaces");
  const { spacesApi } = await import("../api");
  for (const s of spaces) {
    const blocks = (await spacesApi.blocks(s.id)) as B[];
    if (!s.isPrivate && !isSealedBlocks(blocks)) continue;
    const plain = await openBlocks(blocks);
    if (isSealedBlocks(plain)) continue;
    await spacesApi.setBlocks(s.id, seal && s.isPrivate ? await sealBlocks(plain) : plain);
  }
}
