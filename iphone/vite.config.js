// Loom for iPhone: the pages import Tauri's modules (as in the desktop app they came from); here those are
// src/lib/web/tauri, which keep the data in the browser instead.
import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { fileURLToPath } from "node:url";

const shim = (/** @type {string} */ name) => fileURLToPath(new URL(`./src/lib/web/tauri/${name}.ts`, import.meta.url));

export default defineConfig(() => ({
  plugins: [sveltekit()],
  resolve: {
    alias: {
      "@tauri-apps/api/core": shim("core"),
      "@tauri-apps/api/app": shim("app"),
      "@tauri-apps/api/event": shim("event"),
      "@tauri-apps/api/webview": shim("webview"),
      "@tauri-apps/api/window": shim("window"),
      "@tauri-apps/plugin-autostart": shim("autostart"),
      "@tauri-apps/plugin-dialog": shim("dialog"),
      "@tauri-apps/plugin-notification": shim("notification"),
      "@tauri-apps/plugin-process": shim("process"),
      "@tauri-apps/plugin-updater": shim("updater"),
    },
  },
  define: { "import.meta.env.VITE_LOOM_FLAVOR": JSON.stringify("web") },
  server: { port: 1430, strictPort: true },
}));
