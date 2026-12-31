// Stand-in for @tauri-apps/api/webview: zoom is the browser's own; files come in through the page (drag & drop
// events of the browser itself), not through the window.
export function getCurrentWebview() {
  return {
    setZoom: async (_z: number) => {},
    onDragDropEvent: async (_f: unknown) => () => {},
  };
}
