// Builds the `loom` command and puts it where Tauri bundles it (as loom.exe next to the app).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const crate = path.join(root, "src-tauri");
const triple = execSync("rustc -vV").toString().match(/host: (\S+)/)[1];
const bundled = path.join(crate, "binaries", `loom-${triple}.exe`);
// Tauri's build step checks the bundled file exists before anything compiles, even this command
// itself: a placeholder gets the very first build going.
fs.mkdirSync(path.dirname(bundled), { recursive: true });
if (!fs.existsSync(bundled)) fs.writeFileSync(bundled, "");
execSync("cargo build --release --bin loom", { cwd: crate, stdio: "inherit" });
fs.copyFileSync(path.join(crate, "target", "release", "loom.exe"), bundled);
console.log(`loom command ready (${triple})`);
