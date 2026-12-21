<script lang="ts">
  import { open, save } from "@tauri-apps/plugin-dialog";
  import { backupApi } from "$lib/api";
  import { prefs } from "$lib/prefs.svelte";
  import { dateIdOf } from "$lib/dates.svelte";
  import { ACCENTS, accentHex } from "$lib/theme";
  import Card from "$lib/ui/Card.svelte";
  import Dialog from "$lib/ui/Dialog.svelte";
  import { snackbar } from "$lib/ui/snackbar.svelte";
  import { autostart } from "$lib/launch";

  let busy = $state(false);
  let confirmImport = $state(false);
  let importPath = $state("");

  async function exportBackup() {
    const path = await save({
      defaultPath: `Loom_Backup_${dateIdOf(new Date())}.zip`,
      filters: [{ name: "Loom backup", extensions: ["zip"] }],
    });
    if (!path) return;
    busy = true;
    try {
      await backupApi.exportTo(path);
      await prefs.set("last_export_millis", "long", Date.now());
      snackbar.show("Backup saved");
    } catch (e) {
      snackbar.show(`Export failed: ${e}`);
    } finally {
      busy = false;
    }
  }

  async function chooseImport() {
    const path = await open({ multiple: false, filters: [{ name: "Loom backup", extensions: ["zip", "json"] }] });
    if (typeof path !== "string") return;
    importPath = path;
    confirmImport = true;
  }

  async function runImport() {
    confirmImport = false;
    busy = true;
    try {
      const msg = await backupApi.importFrom(importPath);
      // Everything changed: start fresh from the new data
      await prefs.load();
      snackbar.show(msg);
    } catch (e) {
      snackbar.show(String(e));
    } finally {
      busy = false;
    }
  }

  const themes = ["System", "Light", "Dark"];

  let startWithWindows = $state<boolean | null>(null);
  let installed = $state(true);
  autostart.available().then(async (ok) => {
    installed = ok;
    startWithWindows = ok ? await autostart.isEnabled().catch(() => false) : false;
  });
  async function toggleAutostart(on: boolean) {
    try {
      await (on ? autostart.enable() : autostart.disable());
      startWithWindows = on;
    } catch (e) {
      snackbar.show(`Couldn't change it: ${e}`);
    }
  }
</script>

<div class="page">
  <h1>Settings</h1>

  <Card title="Appearance">
    <div class="segmented" role="radiogroup" aria-label="Theme">
      {#each themes as t}
        <button
          role="radio"
          aria-checked={prefs.str("app_theme", "System") === t}
          class={{ selected: prefs.str("app_theme", "System") === t }}
          onclick={() => prefs.set("app_theme", "string", t)}>{t}</button>
      {/each}
    </div>
    <label class="switch-row">
      <span>Pure black in dark mode</span>
      <input
        type="checkbox"
        checked={prefs.bool("amoled_black")}
        onchange={(e) => prefs.set("amoled_black", "bool", e.currentTarget.checked)} />
    </label>
    <p class="muted small">Accent colour</p>
    <div class="swatches">
      {#each ACCENTS as [argb, name]}
        <button
          style:background={accentHex(argb)}
          class={{ swatch: true, selected: prefs.int("accent_color", 0) === argb || (argb === 0 && accentHex(prefs.int("accent_color", 0)) === "#6B8E76") }}
          aria-label={name}
          title={name}
          onclick={() => prefs.set("accent_color", "int", argb)}></button>
      {/each}
    </div>
  </Card>

  <Card title="Startup">
    <label class="switch-row">
      <span>
        Start with Windows
        <span class="muted small sub"
          >{installed ? "Opens Loom minimised on the taskbar when you sign in" : "Available in the installed app"}</span>
      </span>
      <input
        type="checkbox"
        id="autostart"
        disabled={startWithWindows === null || !installed}
        checked={!!startWithWindows}
        onchange={(e) => toggleAutostart(e.currentTarget.checked)} />
    </label>
    <p class="muted small">
      Tip: type <code>loom</code> in any terminal to open Loom, or <code>loom help</code> to see what else it can do.
    </p>
  </Card>

  <Card title="Backup">
    <p class="muted">
      The same backup ZIP as the phone. Export here and import on the phone, or the other way round. Importing replaces
      everything on this computer (a safety copy is saved first).
    </p>
    <div class="row actions">
      <button class="btn" disabled={busy} onclick={exportBackup}>Export data</button>
      <button class="btn tonal" disabled={busy} onclick={chooseImport}>Import data</button>
    </div>
  </Card>
</div>

<Dialog
  bind:open={confirmImport}
  title="Replace all data?"
  confirmText="Import"
  destructive
  onconfirm={runImport}>
  <p>Everything on this computer is replaced with the backup. A safety copy of the current data is saved first.</p>
  <p class="muted small">{importPath}</p>
</Dialog>

<style>
  .page {
    max-width: 760px;
    padding: 24px 32px;
  }
  h1 {
    font-size: 1.6rem;
    margin-bottom: 20px;
  }
  .segmented {
    display: flex;
    border: 1px solid var(--outline);
    border-radius: 20px;
    overflow: hidden;
    margin-bottom: 12px;
  }
  .segmented button {
    flex: 1;
    min-height: 40px;
    border: none;
    background: transparent;
  }
  .segmented button + button {
    border-left: 1px solid var(--outline);
  }
  .segmented button.selected {
    background: var(--secondary-container);
    font-weight: 600;
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    cursor: pointer;
  }
  .switch-row input {
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
  .sub {
    display: block;
  }
  code {
    padding: 1px 6px;
    border-radius: 6px;
    background: var(--surface-container-highest);
    font-family: Consolas, monospace;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
  }
  .swatch {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 3px solid transparent;
  }
  .swatch.selected {
    border-color: var(--on-surface);
  }
  .actions {
    margin-top: 16px;
  }
</style>
