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
}

export const db = {
  list: <T = Row>(table: string, query?: Query) => invoke<T[]>("db_list", { table, query }),
  upsert: <T = Row>(table: string, row: Row) => invoke<T>("db_upsert", { table, row }),
  upsertMany: <T = Row>(table: string, rows: Row[]) => invoke<T[]>("db_upsert_many", { table, rows }),
  remove: (table: string, eq: Row) => invoke<number>("db_delete", { table, eq }),
};

export const foods = {
  search: (text: string, limit = 30) => invoke<Row[]>("foods_search", { text, limit }),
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
};

export const backupApi = {
  exportTo: (path: string) => invoke<void>("backup_export", { path }),
  importFrom: (path: string) => invoke<string>("backup_import", { path }),
  mediaPath: (url: string) => invoke<string | null>("media_path", { url }),
  mediaAdd: (path: string) => invoke<string>("media_add", { path }),
  mediaAddBytes: (data: number[], ext: string) => invoke<string>("media_add_bytes", { data, ext }),
  /** Any media kind: "image" | "video" | "audio" | "file"; returns [url, original file name] */
  mediaAddKind: (path: string, kind: string) => invoke<[string, string]>("media_add_kind", { path, kind }),
  mediaAddKindBytes: (data: number[], ext: string, kind: string) => invoke<string>("media_add_kind_bytes", { data, ext, kind }),
  openExternal: (target: string) => invoke<void>("open_external", { target }),
};
