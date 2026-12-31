// The web app's stand-in for @tauri-apps/api/core: `invoke` answers the same commands the desktop app's Rust core
// does (src-tauri/src/lib.rs), from the browser's storage. Things only a computer has (the tray, the `loom`
// command, Wi-Fi sync, folders) answer as "not here".
import * as store from "../store";
import { seed } from "../starter";
import { searchAll, searchFoods, spacesIndex, spacesSearch } from "../search";
import { deliver, extOfName, fileOf, mediaPath, storeMedia } from "../files";
import * as backup from "../backup";

type Args = Record<string, any>;
let started: Promise<void> | null = null;
/** Opens the storage and fills the starter lists of a new phone (once) */
export function start() {
  started ??= store.init().then(seed);
  return started;
}

/** What Erase all took away (this session only), for its Undo */
let erased: Blob | null = null;
const ERASED = "web-erased";
const notHere = (what: string) => Promise.reject(new Error(`${what} isn't available in the phone version`));

async function run(cmd: string, a: Args, opts?: { headers?: Record<string, string> }): Promise<any> {
  switch (cmd) {
    // ---- Data
    case "db_list":
      return store.list(a.table, a.query ?? {});
    case "db_count":
      return store.count(a.table, a.query ?? {});
    case "db_upsert":
      return store.upsert(a.table, a.row);
    case "db_upsert_many":
      return store.upsertMany(a.table, a.rows);
    case "db_delete":
      return store.remove(a.table, a.eq);
    case "db_changed_elsewhere":
      return false;
    case "foods_search":
      return searchFoods(a.text, a.limit ?? 30, a.lang ?? "all");
    case "prefs_all":
      return store.prefs(a.store);
    case "pref_set":
      return store.setPref(a.store, a.key, a.kind, a.value ?? null);
    case "space_blocks_get":
      return store.spaceBlocks(a.spaceId);
    case "space_blocks_set":
      return store.setSpaceBlocks(a.spaceId, a.blocks);
    case "spaces_index":
      return spacesIndex();
    case "spaces_search":
      return spacesSearch(a.text);
    case "search_all":
      return searchAll(a.text);

    // ---- Media and files
    case "media_path":
      return mediaPath(a.url);
    case "media_add": {
      const f = fileOf(a.path);
      return storeMedia(f, extOfName(f.name), "image");
    }
    case "media_add_kind": {
      const f = fileOf(a.path);
      return [await storeMedia(f, extOfName(f.name), a.kind), f.name];
    }
    case "media_add_raw": {
      // Bytes sent as they are, with the kind and extension in headers (like the desktop app)
      const h = opts?.headers ?? {};
      return storeMedia(new Blob([new Uint8Array(a as unknown as Uint8Array)]), h["x-loom-ext"] ?? "", h["x-loom-kind"] || "image");
    }
    case "media_add_bytes":
      return storeMedia(new Blob([new Uint8Array(a.data)]), a.ext, "image");
    case "media_add_kind_bytes":
      return storeMedia(new Blob([new Uint8Array(a.data)]), a.ext, a.kind);
    case "media_add_url": {
      const url = String(a.url ?? "").trim();
      if (!/^https?:\/\//.test(url)) throw new Error("Paste a web address that starts with https://");
      let res: Response;
      try {
        res = await fetch(url);
      } catch {
        throw new Error("That site doesn't let other apps download its pictures. Save the picture and add it from your photos.");
      }
      if (!res.ok) throw new Error("That picture couldn't be downloaded. Check the address, or save the picture and add it from your photos.");
      const blob = await res.blob();
      if (blob.size > 25 * 1024 * 1024) throw new Error("That picture is over 25 MB");
      const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp" } as Record<string, string>)[blob.type];
      if (!ext) throw new Error("That address isn't a picture (png, jpg, gif, webp or bmp)");
      return storeMedia(blob, ext, "image");
    }
    case "open_external": {
      const target = String(a.target ?? "");
      if (/^https?:\/\//.test(target)) return void window.open(target, "_blank", "noopener");
      const u = await mediaPath(target);
      if (!u) throw new Error("That file isn't on this phone");
      return void window.open(u, "_blank", "noopener");
    }
    case "read_import_text": {
      const f = fileOf(a.path);
      if (!["vcf", "vcard", "ics", "ical"].includes(extOfName(f.name))) throw new Error("Pick a contacts (.vcf) or calendar (.ics) file");
      if (f.size > 20 * 1024 * 1024) throw new Error("That file is over 20 MB");
      return f.text();
    }
    case "export_text": {
      const name = String(a.path ?? "").replace(/^web-save:/, "") || "Loom.md";
      return deliver(name, new Blob([a.text], { type: "text/markdown" }));
    }

    // ---- Erase everything (Settings ▸ Danger zone): photos too, then the starter lists again
    // Before erasing, everything (photos too) is kept as a backup in memory, so Undo can put it back
    case "erase_all":
      erased = await backup.exportZip();
      await store.clearAll(true);
      await seed();
      return "";
    case "safety_copies":
      return erased ? [{ path: ERASED, kind: "pre-erase", millis: Date.now() }] : [];

    // ---- Backups: the same ZIP as the phone and the desktop app. Export opens the share sheet (Save to Files,
    // AirDrop…); import reads the file picked in the phone's file chooser
    case "backup_export": {
      const name = String(a.path ?? "").replace(/^web-save:/, "") || "Loom_Backup.zip";
      return deliver(name, await backup.exportZip());
    }
    case "backup_import":
      return backup.importBackup(a.path === ERASED && erased ? erased : fileOf(a.path));
    case "backup_preview":
      return backup.preview(fileOf(a.path));
    case "backup_merge":
      return backup.merge(fileOf(a.path), a.choices ?? {});

    // ---- The app itself
    case "test_mode":
      return false;
    case "is_installed":
      return false;
    case "startup_page":
      return null;
    case "app_ready":
    case "app_quit":
      return;
    case "data_folder":
      return "This phone (inside Loom)";
    case "cli_status":
      return { onPath: false, exe: false };
    case "cli_installed":
      return false;
    case "sync_info":
      return { state: "off", paired: null, lastSync: 0 };
    case "open_data_folder":
      return notHere("Folders");
    case "install_cli":
    case "cli_repair":
      return notHere("The loom command");
    case "sync_open":
    case "sync_close":
    case "sync_choose":
    case "sync_unpair":
      return notHere("Wi-Fi sync");
    case "auto_backup_now":
      return notHere("Weekly backups");
    default:
      throw new Error(`Unknown command ${cmd}`);
  }
}

export async function invoke<T = any>(cmd: string, args: Args = {}, opts?: { headers?: Record<string, string> }): Promise<T> {
  await start();
  try {
    return (await run(cmd, args ?? {}, opts)) as T;
  } catch (e) {
    // The desktop app's commands fail with a plain message; pages show it as it is
    throw e instanceof Error ? e.message : String(e);
  }
}

/** Media "paths" here are already loadable (object urls) */
export const convertFileSrc = (path: string) => path;
