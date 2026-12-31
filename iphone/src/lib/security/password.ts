// The in-app password as stored: "pbkdf2$<iterations>$<salt hex>$<hash hex>" (PBKDF2-SHA256, like the
// phone's PIN). Only the hash is kept, never the password. Wrong tries wait longer and longer.
const ITERATIONS = 210_000;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256));
}

export async function hashPassword(password: string, iterations = ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${hex(salt)}$${await derive(password, salt, iterations)}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, it, salt, hash] = stored.split("$");
  if (kind !== "pbkdf2" || !salt || !hash) return false;
  const got = await derive(password, unhex(salt), Number(it) || ITERATIONS);
  // Same time whatever matches
  let diff = got.length ^ hash.length;
  for (let i = 0; i < Math.min(got.length, hash.length); i++) diff |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export const FREE_TRIES = 5;
/** Seconds to wait after this many wrong tries in a row: none for the first 5, then 30 s doubling to 16 min. */
export const waitAfter = (failures: number) => (failures < FREE_TRIES ? 0 : 30 * 2 ** Math.min(5, failures - FREE_TRIES));
