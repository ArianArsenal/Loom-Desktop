// End-to-end tests on the real app: tauri-driver drives the debug build through Edge WebDriver.
// The app runs on e2e/.data (LOOM_DATA_DIR), never on the user's own data.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "e2e", ".data");
const app = path.join(root, "src-tauri", "target", "debug", "loom-app.exe");
const edgeDriver = path.join(root, "tools", "edgedriver", "msedgedriver.exe");
const tauriDriver = path.join(os.homedir(), ".cargo", "bin", "tauri-driver.exe");

let driver: ChildProcess | undefined;

export const config: WebdriverIO.Config = {
  runner: "local",
  specs: ["./specs/**/*.e2e.ts"],
  maxInstances: 1,
  hostname: "127.0.0.1",
  port: 4444,
  capabilities: [{ "tauri:options": { application: app } } as any],
  logLevel: "warn",
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: { ui: "bdd", timeout: 120_000 },
  waitforTimeout: 5_000,

  onPrepare() {
    // The test build has its own identity (tauri.test.conf.json), so it never hands itself over to
    // an installed Loom that is open at the same time
    if (!process.env.SKIP_BUILD) {
      const r = spawnSync("npx", ["tauri", "build", "--debug", "--no-bundle", "--config", "src-tauri/tauri.test.conf.json"], { cwd: root, stdio: "inherit", shell: true });
      if (r.status !== 0) throw new Error("debug build failed");
      // The `loom` command, next to the app it opens
      const c = spawnSync("cargo", ["build", "--bin", "loom"], { cwd: path.join(root, "src-tauri"), stdio: "inherit", shell: true });
      if (c.status !== 0) throw new Error("loom command build failed");
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.mkdirSync(dataDir, { recursive: true });
  },

  beforeSession() {
    driver = spawn(tauriDriver, ["--native-driver", edgeDriver], {
      stdio: [null, process.stdout, process.stderr],
      env: { ...process.env, LOOM_DATA_DIR: dataDir, LOOM_NO_MDNS: "1" },
    });
  },

  /** A screenshot of every failed test, to see what went wrong */
  async afterTest(test, _ctx, { passed }) {
    if (passed) return;
    const dir = path.join(root, "e2e", "screens", "failures");
    fs.mkdirSync(dir, { recursive: true });
    await browser.saveScreenshot(path.join(dir, `${test.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 80)}.png`));
  },

  afterSession() {
    driver?.kill();
  },
};
