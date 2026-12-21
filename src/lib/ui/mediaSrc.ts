// Where a stored media url (the phone's file:///…/files/media_x) can be loaded from here, or null.
import { convertFileSrc } from "@tauri-apps/api/core";
import { backupApi } from "../api";

export async function mediaSrc(url: string): Promise<string | null> {
  if (!url) return null;
  const p = await backupApi.mediaPath(url);
  return p ? convertFileSrc(p) : null;
}
/** "media_123.pdf" → "pdf" */
export const extOf = (url: string) => (url.split(/[\\/]/).pop() ?? "").split(".").slice(1).pop()?.toLowerCase() ?? "";
