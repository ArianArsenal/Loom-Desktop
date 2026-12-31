// Builds Loom for iPhone (and any phone or browser) as a web app: the app's pages with the data kept in the
// browser's own storage (src/lib/web). Output: build-web/, ready for GitHub Pages. Only reads the food lists
// from the desktop app's folder (../src-tauri/resources); never changes anything there.
//   node scripts/build-web.mjs           build
//   node scripts/build-web.mjs --dev     dev server at http://localhost:1430
// LOOM_WEB_BASE sets the site's sub-path (e.g. "/loom" for user.github.io/loom).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dev = process.argv.includes("--dev");

// The built-in foods (the phone's Persian list and the English USDA list) as one compact file, loaded the
// first time food is searched: [id, name, servingUnit, calories, protein, carbs, fats] per food.
const out = path.join(root, "static-web");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, "static"), out, { recursive: true });
fs.cpSync(path.join(root, "src/lib/web/public"), out, { recursive: true });
const foods = [];
for (const f of ["foods.db", "foods_en.db"]) {
  const db = new DatabaseSync(path.join(root, "../src-tauri/resources", f), { readOnly: true });
  for (const r of db.prepare("SELECT id, name, servingUnit, calories, protein, carbs, fats FROM food_items ORDER BY id").all())
    foods.push([r.id, r.name, r.servingUnit, r.calories, r.protein, r.carbs, r.fats]);
  db.close();
}
fs.writeFileSync(path.join(out, "foods.json"), JSON.stringify(foods));
console.log(`foods.json: ${foods.length} foods`);

const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const env = { ...process.env, VITE_LOOM_FLAVOR: "web", VITE_LOOM_VERSION: version };
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
if (dev) {
  const r = spawnSync(npx, ["vite", "dev", "--port", "1430", "--strictPort"], { cwd: root, env, stdio: "inherit", shell: true });
  process.exit(r.status ?? 1);
}
const r = spawnSync(npx, ["vite", "build"], { cwd: root, env, stdio: "inherit", shell: true });
if (r.status) process.exit(r.status);

// ---- Finishing the site for phones
const site = path.join(root, "build-web");
// GitHub Pages opens index.html at the site's address; any other address gets 404.html (the same app)
fs.copyFileSync(path.join(site, "404.html"), path.join(site, "index.html"));
// Home Screen app tags: full screen with the status bar over the page, its icon and name, the app manifest
const head = [
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  '<meta name="apple-mobile-web-app-title" content="Loom" />',
  '<meta name="theme-color" content="#F9F8F4" media="(prefers-color-scheme: light)" />',
  '<meta name="theme-color" content="#121212" media="(prefers-color-scheme: dark)" />',
  '<meta name="format-detection" content="telephone=no" />',
].join("\n    ");
const baseHref = (process.env.LOOM_WEB_BASE ?? "").replace(/\/$/, "") + "/";
for (const file of fs.readdirSync(site).filter((n) => n.endsWith(".html"))) {
  const p = path.join(site, file);
  let html = fs.readFileSync(p, "utf8");
  html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />');
  html = html.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${baseHref}icon-192.png" />\n    <link rel="apple-touch-icon" href="${baseHref}apple-touch-icon.png" />\n    <link rel="manifest" href="${baseHref}manifest.webmanifest" />\n    ${head}`);
  fs.writeFileSync(p, html);
}
fs.writeFileSync(
  path.join(site, "manifest.webmanifest"),
  JSON.stringify({
    name: "Loom", short_name: "Loom", description: "Habits, health, journal, calendar and notes, kept on your phone.",
    start_url: baseHref, scope: baseHref, display: "standalone", orientation: "portrait",
    background_color: "#F9F8F4", theme_color: "#F9F8F4",
    icons: [192, 512].map((s) => ({ src: `${baseHref}icon-${s}.png`, sizes: `${s}x${s}`, type: "image/png", purpose: "any" })),
  }, null, 1),
);
// The service worker: every file of this version, saved on the phone (the food list too)
const files = [];
const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else files.push(path.relative(site, p).replaceAll("\\", "/")); } };
walk(site);
const list = files.filter((f) => f !== "sw.js" && f !== "404.html").map((f) => (f === "index.html" ? "./" : "./" + f));
const stamp = `${version}-${Date.now()}`;
fs.writeFileSync(path.join(site, "sw.js"), fs.readFileSync(path.join(root, "src/lib/web/sw-template.js"), "utf8").replace("__VERSION__", stamp).replace("__FILES__", JSON.stringify(list)));
console.log(`Web app built: ${files.length} files, version ${stamp}`);
