<script lang="ts">
  // Settings, in one column: profile, appearance, date & time, startup, backup (by hand and weekly),
  // about, and erasing everything. Security, reminders and Health Connect stay on the phone.
  import { getVersion } from "@tauri-apps/api/app";
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import { open, save } from "@tauri-apps/plugin-dialog";
  import { onDestroy } from "svelte";
  import { backupApi } from "$lib/api";
  import { bio, saveBio } from "$lib/data/body";
  import { dateIdOf, isJalali } from "$lib/dates.svelte";
  import { autostart, refreshAll } from "$lib/launch";
  import { isMac } from "$lib/platform";
  import { laptop, prefs } from "$lib/prefs.svelte";
  import { ACCENTS, accentHex } from "$lib/theme";
  import Card from "$lib/ui/Card.svelte";
  import Dialog from "$lib/ui/Dialog.svelte";
  import ImportDialog from "$lib/ui/ImportDialog.svelte";
  import UpdatesCard from "$lib/ui/UpdatesCard.svelte";
  import PrivacyCard from "$lib/security/PrivacyCard.svelte";
  import SyncCard from "$lib/sync/SyncCard.svelte";
  import { snackbar } from "$lib/ui/snackbar.svelte";

  // ---- Profile (the name greets you on Home; the numbers are Body & Goals' and set the targets)
  const name = $derived(prefs.str("user_name"));
  const hasBio = $derived(prefs.values["bio_age"] !== undefined && prefs.values["bio_height"] !== undefined && prefs.values["bio_weight"] !== undefined);
  const fmtKg = (w: number) => (Number.isInteger(w) ? String(w) : w.toFixed(1));
  let profileOpen = $state(false);
  let p = $state({ name: "", age: "", height: "", weight: "" });
  function openProfile() {
    const b = bio();
    p = { name, age: hasBio ? String(b.age) : "", height: hasBio ? String(b.height) : "", weight: hasBio ? fmtKg(b.weight) : "" };
    profileOpen = true;
  }
  const num = (t: string) => {
    const v = Number(t.trim().replace(",", "."));
    return t.trim() && Number.isFinite(v) ? v : null;
  };
  /** The phone's ProfileInput ranges, with a message per field. */
  const errors = $derived({
    age: ((v) => (v === null || v < 10 || v > 100 ? "Enter an age from 10 to 100" : null))(num(p.age)),
    height: ((v) => (v === null || v < 100 || v > 250 ? "Enter a height from 100 to 250 cm" : null))(num(p.height)),
    weight: ((v) => (v === null || v < 30 || v > 300 ? "Enter a weight from 30 to 300 kg" : null))(num(p.weight)),
  });
  const profileOk = $derived(!!p.name.trim() && !errors.age && !errors.height && !errors.weight);
  async function saveProfile() {
    if (!profileOk) return;
    await prefs.set("user_name", "string", p.name.trim());
    const b = { ...bio(), age: Math.round(num(p.age)!), height: Math.round(num(p.height)!), weight: Math.round(num(p.weight)! * 10) / 10 };
    await saveBio(b, prefs.int("bio_phase_weeks", 12), prefs.bool("bio_calorie_cycling"));
    profileOpen = false;
    snackbar.show("Profile saved");
  }

  // ---- Appearance
  const themes = ["System", "Light", "Dark"];

  // ---- Date & time
  const WEEK_STARTS: [string, string][] = [["SATURDAY", "Saturday"], ["SUNDAY", "Sunday"], ["MONDAY", "Monday"]];
  const rolloverLabel = (h: number) => (h === 0 ? "midnight" : `${h}:00 AM`);

  // ---- Startup
  let startWithWindows = $state<boolean | null>(null);
  let installed = $state(true);
  autostart.available().then(async (ok) => {
    installed = ok;
    startWithWindows = ok ? await autostart.isEnabled().catch(() => false) : false;
  });
  // Mac: the loom command goes into /usr/local/bin (macOS asks for the password)
  let cliReady = $state(false);
  if (isMac) invoke<boolean>("cli_installed").then((v) => (cliReady = v));
  async function installCli() {
    try {
      await invoke("install_cli");
      cliReady = await invoke<boolean>("cli_installed");
      snackbar.show("The loom command is ready: open a new Terminal window and type loom help");
    } catch (e) {
      if (String(e) !== "Cancelled") snackbar.show(String(e));
    }
  }
  async function toggleAutostart(on: boolean) {
    try {
      await (on ? autostart.enable() : autostart.disable());
      startWithWindows = on;
    } catch (e) {
      snackbar.show(`Couldn't change it: ${e}`);
    }
  }

  // ---- Backup by hand
  let busy = $state(false);
  let importPath = $state("");
  async function exportBackup() {
    const path = await save({ defaultPath: `Loom_Backup_${dateIdOf(new Date())}.zip`, filters: [{ name: "Loom backup", extensions: ["zip"] }] });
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
  }
  // The tests hand a file to the import dialog through this (the file picker is a native window)
  (window as any).__loomImportFile = (p: string) => (importPath = p);
  async function importDone(message: string) {
    await refreshAll();
    snackbar.show(message);
  }

  // ---- Weekly automatic backup (laptop-only settings)
  const autoFolder = $derived(laptop.str("auto_backup_folder"));
  const autoLast = $derived(laptop.int("auto_backup_last", 0));
  const autoError = $derived(laptop.str("auto_backup_error"));
  const daysAgo = (ms: number) => {
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86_400_000);
    return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  };
  async function backUpNow() {
    busy = true;
    try {
      await invoke<string>("auto_backup_now");
      snackbar.show("Backup saved to your folder");
    } catch (e) {
      snackbar.show(String(e));
    } finally {
      await laptop.load();
      busy = false;
    }
  }
  /** Turning it on (or changing the folder) asks for the folder and backs up right away. */
  async function pickFolder() {
    const folder = await open({ directory: true, multiple: false, title: "Folder for weekly backups" });
    if (typeof folder !== "string") return false;
    await laptop.set("auto_backup_folder", "string", folder);
    await backUpNow();
    return true;
  }
  async function toggleWeekly(on: boolean, box: HTMLInputElement) {
    if (on) {
      if (!(await pickFolder())) box.checked = false;
    } else {
      await laptop.set("auto_backup_folder", "string", null);
      await laptop.set("auto_backup_error", "string", null);
      snackbar.show("Weekly backups off");
    }
  }
  // The app's background check backed up: show its result
  const stop = listen("loom://autobackup", () => laptop.load());
  onDestroy(() => stop.then((f) => f()));

  // ---- About
  let version = $state("");
  let dataFolder = $state("");
  getVersion().then((v) => (version = v));
  invoke<string>("data_folder").then((d) => (dataFolder = d));

  // ---- Danger zone
  let eraseOpen = $state(false);
  let eraseText = $state("");
  async function eraseAll() {
    eraseOpen = false;
    busy = true;
    try {
      const where = await invoke<string>("erase_all");
      await refreshAll();
      snackbar.show(`Everything was erased. A safety copy is in ${where}`);
    } catch (e) {
      snackbar.show(String(e));
    } finally {
      busy = false;
    }
  }
</script>

<div class="page">
  <h1>Settings</h1>

  <Card title="Profile">
    <button class="profile" onclick={openProfile} aria-label="Edit profile">
      <span class="avatar" aria-hidden="true">{(name.trim()[0] ?? "?").toUpperCase()}</span>
      <span class="spacer">
        <b>{name.trim() || "Add your name"}</b>
        <span class="small muted block">
          {hasBio ? `${prefs.int("bio_age")} yrs  •  ${prefs.int("bio_height")} cm  •  ${fmtKg(prefs.int("bio_weight"))} kg` : "Click to set your age, height and weight"}
        </span>
      </span>
      <span class="chev" aria-hidden="true">›</span>
    </button>
  </Card>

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
      <input type="checkbox" checked={prefs.bool("amoled_black")} onchange={(e) => prefs.set("amoled_black", "bool", e.currentTarget.checked)} />
    </label>
    <label class="switch-row">
      <span>Festive (Christmas)<span class="muted small sub">Red, green and gold, twinkling lights, and a cozy corner on Home</span></span>
      <input type="checkbox" aria-label="Festive theme" checked={laptop.bool("festive")} onchange={(e) => laptop.set("festive", "bool", e.currentTarget.checked)} />
    </label>
    {#if laptop.bool("festive")}
      <label class="switch-row">
        <span>Falling snow</span>
        <input type="checkbox" aria-label="Falling snow" checked={laptop.bool("festive_snow", true)} onchange={(e) => laptop.set("festive_snow", "bool", e.currentTarget.checked)} />
      </label>
    {/if}
    <p class="muted small">Accent colour</p>
    <div class="swatches">
      {#each ACCENTS as [argb, label]}
        <button
          style:background={accentHex(argb)}
          class={{ swatch: true, selected: prefs.int("accent_color", 0) === argb || (argb === 0 && accentHex(prefs.int("accent_color", 0)) === "#6B8E76") }}
          aria-label={label}
          title={label}
          onclick={() => prefs.set("accent_color", "int", argb)}></button>
      {/each}
    </div>
  </Card>

  <Card title="Date & time">
    <label class="switch-row">
      <span>Jalali calendar<span class="muted small sub">Show dates in the Solar Hijri calendar</span></span>
      <input type="checkbox" aria-label="Jalali calendar" checked={isJalali()} onchange={(e) => prefs.set("calendar_system", "string", e.currentTarget.checked ? "Jalali" : "Gregorian")} />
    </label>
    <p class="label">Week starts on</p>
    <div class="chips" role="radiogroup" aria-label="Week starts on">
      {#each WEEK_STARTS as [key, label]}
        <button role="radio" aria-checked={prefs.str("week_start", "MONDAY") === key} class={["chip", { selected: prefs.str("week_start", "MONDAY") === key }]} onclick={() => prefs.set("week_start", "string", key)}>{label}</button>
      {/each}
    </div>
    <label class="switch-row top">
      <span>
        New day starts at {rolloverLabel(prefs.int("day_rollover_hour", 2))}
        <span class="muted small sub">Things you log before this time count for the day before, handy if you stay up late</span>
      </span>
      <select class="field hour" aria-label="New day starts at" value={String(prefs.int("day_rollover_hour", 2))} onchange={(e) => prefs.set("day_rollover_hour", "int", Number(e.currentTarget.value))}>
        {#each [0, 1, 2, 3, 4, 5, 6] as h}<option value={String(h)}>{rolloverLabel(h)}</option>{/each}
      </select>
    </label>
  </Card>

  {#if isMac}
  <Card title="Terminal">
    <div class="switch-row">
      <span>
        The loom command
        <span class="muted small sub">{!installed ? "Available in the installed app" : cliReady ? "Ready: type loom in Terminal to open Loom, or loom help to see what else it can do" : "Open Loom, add a task or log water from Terminal"}</span>
      </span>
      <button class="btn tonal" disabled={!installed || busy} onclick={installCli}>{cliReady ? "Reinstall" : "Install"}</button>
    </div>
  </Card>
  {:else}
  <Card title="Startup">
    <label class="switch-row">
      <span>
        Start with Windows
        <span class="muted small sub">{installed ? "Opens Loom minimised on the taskbar when you sign in" : "Available in the installed app"}</span>
      </span>
      <input type="checkbox" id="autostart" disabled={startWithWindows === null || !installed} checked={!!startWithWindows} onchange={(e) => toggleAutostart(e.currentTarget.checked)} />
    </label>
    <p class="muted small">Tip: type <code>loom</code> in any terminal to open Loom, or <code>loom help</code> to see what else it can do.</p>
  </Card>
  {/if}

  <SyncCard />

  <PrivacyCard />

  <Card title="Backup & restore">
    <p class="muted">
      The same backup ZIP as the phone. Export here and import on the phone, or the other way round. Import adds to what's here, or replaces it: you
      choose for each part (a safety copy is saved first).
    </p>
    <div class="row actions">
      <button class="btn" disabled={busy} onclick={exportBackup}>Export data</button>
      <button class="btn tonal" disabled={busy} onclick={chooseImport}>Import data</button>
    </div>
    <hr />
    <label class="switch-row">
      <span>
        Weekly automatic backup
        <span class={["small", "sub", autoError ? "error-text" : "muted"]} aria-live="polite">
          {#if !autoFolder}A backup ZIP every week in a folder you choose; the last four are kept
          {:else if autoError}{autoError}
          {:else}{autoLast ? `Last backup ${daysAgo(autoLast)}` : "No backup yet"} · {autoFolder}{/if}
        </span>
      </span>
      <input type="checkbox" aria-label="Weekly automatic backup" checked={!!autoFolder} disabled={busy} onchange={(e) => toggleWeekly(e.currentTarget.checked, e.currentTarget)} />
    </label>
    {#if autoFolder}
      <div class="row actions">
        <button class="btn tonal" disabled={busy} onclick={backUpNow}>Back up now</button>
        <button class="btn text" disabled={busy} onclick={pickFolder}>Change folder</button>
      </div>
    {/if}
  </Card>

  <UpdatesCard />

  <Card title="About">
    <div class="about">
      <span class="muted">Version</span><span>Loom {version}</span>
      <span class="muted">Data folder</span><span class="path" title={dataFolder}>{dataFolder}</span>
    </div>
  </Card>

  <section class="card danger-zone" aria-label="Danger zone">
    <h2>Danger zone</h2>
    <button class="danger-row" disabled={busy} onclick={() => { eraseText = ""; eraseOpen = true; }}>
      <b>Erase all data</b>
      <span class="small muted block">Delete every task, log, entry, space and setting on this computer</span>
    </button>
  </section>
</div>

<Dialog bind:open={profileOpen} title="Edit Profile" confirmEnabled={profileOk} onconfirm={saveProfile}>
  <label class="field-label" for="pf-name">Your name</label>
  <input id="pf-name" class="field" bind:value={p.name} dir="auto" />
  {#if !p.name.trim()}<p class="error-text">Enter your name</p>{/if}
  {#each [["age", "Age", ""], ["height", "Height (cm)", ""], ["weight", "Weight (kg)", ""]] as [k, label]}
    {@const key = k as "age" | "height" | "weight"}
    <label class="field-label" for="pf-{k}">{label}</label>
    <input id="pf-{k}" class="field" inputmode="decimal" bind:value={p[key]} />
    {#if p[key].trim() && errors[key]}<p class="error-text">{errors[key]}</p>{/if}
  {/each}
  <p class="small muted">Your targets in Body & Goals are worked out again from these.</p>
</Dialog>

<ImportDialog bind:path={importPath} ondone={importDone} />

<Dialog bind:open={eraseOpen} title="Erase everything?" confirmText="Erase everything" destructive confirmEnabled={eraseText.trim() === "ERASE"} onconfirm={eraseAll}>
  <p>Every task, log, journal entry, space, photo and setting on this computer is deleted. A safety copy is saved first, so it can be imported back.</p>
  <label class="field-label" for="erase-confirm">Type ERASE to confirm</label>
  <input id="erase-confirm" class="field" bind:value={eraseText} autocomplete="off" />
</Dialog>

<style>
  .page {
    max-width: 760px;
    margin: 0 auto;
    padding: 24px 32px 48px;
  }
  h1 {
    font-size: 1.6rem;
    margin-bottom: 20px;
  }
  .profile {
    display: flex;
    align-items: center;
    gap: 16px;
    width: 100%;
    padding: 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
  }
  .profile:hover {
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
  }
  .avatar {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.3rem;
    font-weight: 700;
    background: var(--primary);
    color: var(--on-primary);
  }
  .chev {
    font-size: 1.6rem;
    color: var(--on-surface-variant);
  }
  .block {
    display: block;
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
    gap: 16px;
    min-height: 44px;
    cursor: pointer;
  }
  .switch-row input[type="checkbox"] {
    flex: none;
    width: 20px;
    height: 20px;
    accent-color: var(--primary);
  }
  .switch-row.top {
    margin-top: 8px;
  }
  .sub {
    display: block;
  }
  .label {
    margin: 12px 0 6px;
    font-weight: 600;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .hour {
    width: auto;
    flex: none;
  }
  code {
    padding: 1px 6px;
    border-radius: 6px;
    background: var(--surface-container-highest);
    font-family: var(--mono);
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
    margin-top: 12px;
    gap: 8px;
  }
  hr {
    border: none;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 12%, transparent);
    margin: 16px 0 8px;
  }
  .about {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px 24px;
  }
  .path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    user-select: text;
  }
  .card.danger-zone {
    background: var(--surface-container);
    border-radius: 24px;
    padding: 20px;
  }
  .danger-zone h2 {
    color: var(--error);
    font-size: 1rem;
    margin: 0 0 8px;
  }
  .danger-row {
    width: 100%;
    padding: 10px 8px;
    border: none;
    border-radius: 12px;
    background: transparent;
    text-align: start;
    color: var(--error);
  }
  .danger-row:hover {
    background: color-mix(in srgb, var(--error) 8%, transparent);
  }
</style>
