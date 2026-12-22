// Builds the `loom` command and puts it where Tauri bundles it (next to the app: loom.exe on Windows,
// Loom.app/Contents/MacOS/loom on a Mac). Tauri tells this script the target it's building for
// (TAURI_ENV_TARGET_TRIPLE); "universal-apple-darwin" builds both Mac chips and joins them with lipo.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const crate = path.join(root, "src-tauri");
const host = execSync("rustc -vV").toString().match(/host: (\S+)/)[1];
const target = process.env.TAURI_ENV_TARGET_TRIPLE || host;
const MAC = ["aarch64-apple-darwin", "x86_64-apple-darwin"];
const parts = target === "universal-apple-darwin" ? MAC : [target];
const ext = (t) => (t.includes("windows") ? ".exe" : "");
const bundled = (t) => path.join(crate, "binaries", `loom-${t}${ext(t)}`);
const built = (t) => path.join(crate, "target", ...(t === host ? [] : [t]), "release", `loom${ext(t)}`);
const run = (cmd) => execSync(cmd, { cwd: crate, stdio: "inherit" });

// Tauri's build step checks the bundled file exists before anything compiles (for each Mac chip too
// in a universal build), even for this command itself: placeholders get the very first build going.
fs.mkdirSync(path.join(crate, "binaries"), { recursive: true });
for (const t of new Set([target, ...parts])) if (!fs.existsSync(bundled(t))) fs.writeFileSync(bundled(t), "");

for (const t of parts) {
  run(`cargo build --release --bin loom${t === host ? "" : ` --target ${t}`}`);
  fs.copyFileSync(built(t), bundled(t));
}
if (target === "universal-apple-darwin") {
  run(`lipo -create -output "${bundled(target)}" ${MAC.map((t) => `"${bundled(t)}"`).join(" ")}`);
  // The bundler also copies every program of the crate from the universal build folder, but Tauri only
  // joins the app itself there: put the joined command next to it.
  const dir = path.join(crate, "target", target, "release");
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(bundled(target), path.join(dir, "loom"));
}
if (!ext(target)) fs.chmodSync(bundled(target), 0o755);
console.log(`loom command ready (${target})`);
