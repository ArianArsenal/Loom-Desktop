// Builds the Loom Fresh installer: the same Loom, but another app identity with its own empty data
// folder (%APPDATA%\com.arian.loom.fresh), to see Loom as a new user does. No updates, no start with
// Windows, no phone sync.
import { spawnSync } from "node:child_process";
const env = { ...process.env, LOOM_IDENTIFIER: "com.arian.loom.fresh", VITE_LOOM_FLAVOR: "fresh" };
const r = spawnSync("npx", ["tauri", "build", "--bundles", "nsis", "--config", "src-tauri/tauri.fresh.conf.json"], { stdio: "inherit", shell: true, env });
process.exit(r.status ?? 1);
