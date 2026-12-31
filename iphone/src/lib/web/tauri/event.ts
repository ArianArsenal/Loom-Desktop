// Stand-in for @tauri-apps/api/event: nothing outside the page sends events in the web app (no tray, no Rust).
export async function listen<T>(_event: string, _handler: (e: { payload: T }) => void): Promise<() => void> {
  return () => {};
}
export const emit = async () => {};
