// Stand-in for @tauri-apps/plugin-autostart: a web app can't start with the computer.
export const isEnabled = async () => false;
export const enable = async () => {};
export const disable = async () => {};
