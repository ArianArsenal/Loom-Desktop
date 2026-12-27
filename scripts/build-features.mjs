// Builds the Loom Test Features installer: another app identity, its own data folder
// (%APPDATA%\\com.arian.loom.features), no updates, no start with Windows, no phone sync.
import { spawnSync } from "node:child_process";
const env = { ...process.env, LOOM_IDENTIFIER: "com.arian.loom.features", VITE_LOOM_FLAVOR: "features" };
const r = spawnSync("npx", ["tauri", "build", "--bundles", "nsis", "--config", "src-tauri/tauri.features.conf.json"], { stdio: "inherit", shell: true, env });
process.exit(r.status ?? 1);
