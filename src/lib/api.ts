// Calls into the Rust core (src-tauri/src/lib.rs). Rows are the phone's own JSON objects.
import { invoke } from "@tauri-apps/api/core";

export type Row = Record<string, any>;
export interface Query {
  eq?: Row;
  /** [column, from, to], both ends included */
  range?: [string, any, any];
  order?: string;
  desc?: boolean;
  limit?: number;
  /** Only these columns (the rest are left out of each row) */
  columns?: string[];
}

export const db = {
  list: <T = Row>(table: string, query?: Query) => invoke<T[]>("db_list", { table, query }),
  /** How many rows `list` would give (eq and range only) */
  count: (table: string, query?: Query) => invoke<number>("db_count", { table, query }),
  upsert: <T = Row>(table: string, row: Row) => invoke<T>("db_upsert", { table, row }),
  upsertMany: <T = Row>(table: string, rows: Row[]) => invoke<T[]>("db_upsert_many", { table, rows }),
  remove: (table: string, eq: Row) => invoke<number>("db_delete", { table, eq }),
};

export const foods = {
  /** lang: "all" | "en" | "fa" (names with Persian letters) */
  search: (text: string, limit = 30, lang = "all") => invoke<Row[]>("foods_search", { text, limit, lang }),
};

export interface Pref {
  key: string;
  type: string;
  value: string;
}
export const prefsApi = {
  all: (store = "prefs") => invoke<Pref[]>("prefs_all", { store }),
  set: (key: string, kind: string, value: string | null, store = "prefs") =>
    invoke<void>("pref_set", { store, key, kind, value }),
};

export const spacesApi = {
  blocks: (spaceId: string) => invoke<any[]>("space_blocks_get", { spaceId }),
  setBlocks: (spaceId: string, blocks: any[]) => invoke<void>("space_blocks_set", { spaceId, blocks }),
  /** Per space that has any: the spaces it links to and its cards pinned to Home or Health */
  index: () => invoke<{ id: string; links: string[]; pins: any[] }[]>("spaces_index"),
  /** Ids of spaces whose text holds `text` (titles are matched in the window) */
  search: (text: string) => invoke<string[]>("spaces_search", { text }),
};

const addRaw = (data: ArrayBuffer | Uint8Array, ext: string, kind: string) =>
  invoke<string>("media_add_raw", data instanceof Uint8Array ? data : new Uint8Array(data), { headers: { "x-loom-ext": ext.replace(/[^a-z0-9]/gi, ""), "x-loom-kind": kind } });

export const backupApi = {
  exportTo: (path: string) => invoke<void>("backup_export", { path }),
  importFrom: (path: string) => invoke<string>("backup_import", { path }),
  /** Per area: what's here and what the file holds (for "Add to my data") */
  previewImport: (path: string) => invoke<ImportArea[]>("backup_preview", { path }),
  /** Imports on top of the data here: per area "both", "mine" or "theirs" */
  mergeImport: (path: string, choices: Record<string, ImportChoice>) =>
    invoke<{ added: number; skipped: number; combined: number; replaced: number; media: number }>("backup_merge", { path, choices }),
  mediaPath: (url: string) => invoke<string | null>("media_path", { url }),
  mediaAdd: (path: string) => invoke<string>("media_add", { path }),
  /** Pasted or dropped photo bytes (sent as they are, not as a list of numbers) */
  mediaAddBytes: (data: ArrayBuffer | Uint8Array, ext: string) => addRaw(data, ext, "image"),
  /** A picture from a web address, downloaded into the media folder */
  mediaAddUrl: (url: string) => invoke<string>("media_add_url", { url }),
  /** Any media kind: "image" | "video" | "audio" | "file"; returns [url, original file name] */
  mediaAddKind: (path: string, kind: string) => invoke<[string, string]>("media_add_kind", { path, kind }),
  mediaAddKindBytes: (data: ArrayBuffer | Uint8Array, ext: string, kind: string) => addRaw(data, ext, kind),
  openExternal: (target: string) => invoke<void>("open_external", { target }),
};

export type ImportChoice = "both" | "mine" | "theirs";
export interface ImportArea {
  key: string;
  label: string;
  mine: number;
  file: number;
}
