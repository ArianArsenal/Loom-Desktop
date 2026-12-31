// Files in the web app. A picked file gets a stand-in "path" (web-file:N) the pages pass on to the commands, as
// they pass real paths in the desktop app. Saving a file opens the phone's share sheet (Save to Files, AirDrop,
// a chat app) where it can, else downloads it.
import { getMedia, MEDIA_PREFIX, mediaName, putMedia } from "./store";

const picked = new Map<string, File>();
let n = 0;
export function remember(f: File): string {
  const path = `web-file:${++n}/${f.name}`;
  picked.set(path, f);
  return path;
}
export function fileOf(path: string): File {
  const f = picked.get(path);
  if (!f) throw new Error("That file isn't available any more. Pick it again.");
  return f;
}
export const extOfName = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

/** Opens the phone's file chooser; resolves with the chosen files (none when cancelled) */
export function chooseFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = "none";
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.onchange = () => finish([...(input.files ?? [])]);
    input.oncancel = () => finish([]);
    document.body.append(input);
    input.click();
  });
}

/** Hands a file to the phone: the share sheet (Save to Files, AirDrop…) where possible, else a download */
export async function deliver(name: string, data: Blob) {
  const file = new File([data], name, { type: data.type || "application/octet-stream" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error("Not saved");
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---- Media: same rules as the desktop app (store_kind in lib.rs)
const IMAGE = ["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "heif"];
const ALLOWED: Record<string, string[]> = {
  image: IMAGE,
  video: ["mp4", "webm", "mov", "m4v", "mkv", "3gp"],
  audio: ["mp3", "m4a", "aac", "wav", "ogg", "oga", "opus", "webm", "flac", "3gp", "amr"],
};
const BLOCKED = ["exe", "bat", "cmd", "com", "msi", "ps1", "vbs", "js", "scr", "lnk", "dll"];
const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", heic: "image/heic", heif: "image/heif",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", "3gp": "video/3gpp",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", amr: "audio/amr",
  pdf: "application/pdf", txt: "text/plain", md: "text/markdown",
};
/** A file type from a name's extension (audio for an audio note's webm) */
export const typeOf = (ext: string, kind = "") => (kind === "audio" && ext === "webm" ? "audio/webm" : TYPES[ext] ?? "");
let last = 0;
export async function storeMedia(data: Blob, ext: string, kind = "image"): Promise<string> {
  ext = ext.replace(/^\./, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
  const ok = ALLOWED[kind] ?? [];
  if ((ok.length && !ok.includes(ext)) || BLOCKED.includes(ext))
    throw new Error(
      kind === "image" ? "Pick a photo (jpg, png, gif, webp or bmp)" : kind === "video" ? "Pick a video (mp4, webm or mov)" : kind === "audio" ? "Pick an audio file (mp3, m4a, wav, ogg…)" : "That kind of file can't be attached",
    );
  // Nanoseconds like the desktop app's names, and never the same twice
  const stamp = Math.max(Date.now() * 1_000_000, last + 1);
  last = stamp;
  const name = ext ? `media_${stamp}.${ext}` : `media_${stamp}`;
  const type = typeOf(ext, kind) || data.type;
  await putMedia(name, data.type === type ? data : new Blob([data], { type }));
  return MEDIA_PREFIX + name;
}

/** Where a stored media url can be shown from (an object url of its file), or null */
const shown = new Map<string, string>();
export async function mediaPath(url: string): Promise<string | null> {
  const name = mediaName(url);
  if (!name.startsWith("media_")) return null;
  if (shown.has(name)) return shown.get(name)!;
  const b = await getMedia(name);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  shown.set(name, u);
  return u;
}
