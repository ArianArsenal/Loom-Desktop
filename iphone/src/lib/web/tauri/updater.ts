// Stand-in for @tauri-apps/plugin-updater: the web app updates itself when the site changes (src/lib/web/pwa.ts),
// so there's never a download to offer here.
export interface Update {
  version: string;
  body?: string;
  date?: string;
  downloadAndInstall: (cb?: (e: unknown) => void) => Promise<void>;
}
export const check = async (_o?: unknown): Promise<Update | null> => null;
