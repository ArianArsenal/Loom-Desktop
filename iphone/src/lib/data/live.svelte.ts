// Screens re-read a table when it changes: every write bumps that table's version.
import { db, type Query, type Row } from "../api";
import { isSealedText, openNote, sealNote, vault } from "../security/vault";

class Versions {
  v = $state<Record<string, number>>({});
  bump(...tables: string[]) {
    for (const t of tables) this.v[t] = (this.v[t] ?? 0) + 1;
  }
  /** Read inside an $effect / $derived to re-run when the table changes. */
  of(table: string) {
    return this.v[table] ?? 0;
  }
}
export const versions = new Versions();

export async function save<T = Row>(table: string, row: Row): Promise<T> {
  // Private diary entries are sealed on the way in when encryption is on (and opened again for the caller)
  if (table === "diary_notes" && vault.ready) {
    const n = row as any;
    const plain = await openNote(n);
    const out = await db.upsert<T>(table, n.isPrivate && vault.enabled ? await sealNote(plain) : plain);
    versions.bump(table);
    return (await openNote(out as any)) as T;
  }
  const out = await db.upsert<T>(table, row);
  versions.bump(table);
  return out;
}
export async function remove(table: string, eq: Row) {
  const n = await db.remove(table, eq);
  versions.bump(table);
  return n;
}
export async function list<T = Row>(table: string, query?: Query): Promise<T[]> {
  const rows = await db.list<T>(table, query);
  if (table !== "diary_notes" || !vault.ready || !rows.some((r: any) => isSealedText(r?.content))) return rows;
  return Promise.all(rows.map((r: any) => openNote(r))) as Promise<T[]>;
}

// ---- JSON list columns (the phone stores lists as JSON text)

export function decodeList<T = string>(json: string | null | undefined): T[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export const addIds = (json: string, ids: string[]) => {
  const cur = decodeList(json);
  return JSON.stringify([...cur, ...ids.filter((i) => !cur.includes(i))]);
};
export const removeIds = (json: string, ids: string[]) => JSON.stringify(decodeList(json).filter((i) => !ids.includes(i)));
export const toggleId = (json: string, id: string) =>
  decodeList(json).includes(id) ? removeIds(json, [id]) : addIds(json, [id]);

export const uuid = () => crypto.randomUUID();
