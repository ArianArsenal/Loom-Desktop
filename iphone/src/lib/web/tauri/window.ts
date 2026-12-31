// Stand-in for @tauri-apps/api/window: the page is the whole app; fullscreen is the browser's own.
export enum UserAttentionType {
  Critical = 1,
  Informational = 2,
}
export function getCurrentWindow() {
  return {
    isFullscreen: async () => !!document.fullscreenElement,
    setFullscreen: async (on: boolean) => {
      if (on) await document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    },
    onResized: async (f: () => void) => {
      addEventListener("resize", f);
      return () => removeEventListener("resize", f);
    },
    onCloseRequested: async (_f: unknown) => () => {},
    hide: async () => {},
    show: async () => {},
    setFocus: async () => {},
    requestUserAttention: async (_t: unknown) => {},
  };
}
