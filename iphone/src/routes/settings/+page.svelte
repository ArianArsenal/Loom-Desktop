<script lang="ts">
  import { thisDevice } from "$lib/flavor";
  import { fromWeight, imperial, showHeight, showWeight, toWeight, weightUnit } from "$lib/units";
  // Settings, in one column: profile, appearance, date & time, startup, backup (by hand and weekly),
  // about, and erasing everything. Security, reminders and Health Connect stay on the phone.
  import UiIcon from "$lib/ui/UiIcon.svelte";
  import { number } from "$lib/numbers";
  import { ageFrom } from "$lib/data/body";
  import { isTestApp, isWeb } from "$lib/flavor";
  import { phone } from "$lib/web/phone.svelte";
  import { page } from "$app/state";
  import { goto } from "$lib/nav";
  import { getVersion } from "@tauri-apps/api/app";
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import { open, save } from "@tauri-apps/plugin-dialog";
  import { onDestroy } from "svelte";
  import { backupApi } from "$lib/api";
  import { bio, saveBio } from "$lib/data/body";
  import { dateIdOf, settingsJalali, weekStartKey } from "$lib/dates.svelte";
  import { autostart, refreshAll } from "$lib/launch";
  import { isMac } from "$lib/platform";
  import { laptop, prefs } from "$lib/prefs.svelte";
  import { ACCENTS, accentHex, argbOf, isDarkTheme } from "$lib/theme";
  import Card from "$lib/ui/Card.svelte";
  import Dialog from "$lib/ui/Dialog.svelte";
  import ImportDialog from "$lib/ui/ImportDialog.svelte";
  import UpdatesCard from "$lib/ui/UpdatesCard.svelte";
  import PrivacyCard from "$lib/security/PrivacyCard.svelte";
  import SyncCard from "$lib/sync/SyncCard.svelte";
  import { snackbar } from "$lib/ui/snackbar.svelte";
  import { rightClick } from "$lib/ui/rightClick.svelte";
  import Icon from "$lib/ui/Icon.svelte";
  import ProfileAvatar from "$lib/settings/ProfileAvatar.svelte";
  import ProfilePhotoDialog from "$lib/settings/ProfilePhotoDialog.svelte";

  // ---- Profile (the name greets you on Home; the numbers are Body & Goals' and set the targets)
  const name = $derived(prefs.str("user_name"));
  const hasBio = $derived(prefs.values["bio_age"] !== undefined && prefs.values["bio_height"] !== undefined && prefs.values["bio_weight"] !== undefined);
  const fmtKg = (w: number) => (Number.isInteger(w) ? String(w) : w.toFixed(1));
  let profileOpen = $state(false);
  // The picture: picked from the computer, moved and zoomed in a circle (ProfilePhotoDialog)
  let photoDialog: ProfilePhotoDialog | undefined = $state();
  const hasPhoto = $derived(!!prefs.str("profile_photo"));
  async function removePhoto() {
    const was = prefs.str("profile_photo");
    await prefs.set("profile_photo", "string", null);
    snackbar.undo("Profile picture removed", () => prefs.set("profile_photo", "string", was));
  }
  const photoItems = () => [
    { label: hasPhoto ? "Change picture…" : "Add a picture…", run: () => photoDialog?.pick() },
    hasPhoto && { label: "Remove picture", danger: true, run: removePhoto },
  ];
  let p = $state({ name: "", age: "", height: "", weight: "" });
  // Typed in the chosen units, kept in cm and kg
  const kgOf = (t: string) => ((v) => (v === null ? null : fromWeight(v)))(num(t));
  const cmOf = (t: string) => ((v) => (v === null ? null : imperial() ? v * 2.54 : v))(num(t));
  let birth = $state("");
  function openProfile() {
    const b = bio();
    p = { name, age: hasBio ? String(b.age) : "", height: hasBio ? String(b.height) : "", weight: hasBio ? fmtKg(Math.round(toWeight(b.weight) * 10) / 10) : "" };
    if (hasBio && imperial()) p.height = String(Math.round(b.height / 2.54));
    birth = laptop.str("birth_date");
    profileOpen = true;
  }
  const num = (t: string) => number(t);
  /** The phone's ProfileInput ranges, with a message per field. */
  const errors = $derived({
    age: ((v) => (v === null || v < 10 || v > 100 ? "Enter an age from 10 to 100" : null))(num(p.age)),
    height: ((v) => (v === null || v < 100 || v > 250 ? (imperial() ? "Enter a height from 40 to 98 inches" : "Enter a height from 100 to 250 cm") : null))(cmOf(p.height)),
    weight: ((v) => (v === null || v < 30 || v > 300 ? `Enter a weight from ${showWeight(30)} to ${showWeight(300)}` : null))(kgOf(p.weight)),
  });
  // Just a name is fine; age, height and weight go together (they set the targets) once one is typed
  const bodyEmpty = $derived(!p.age.trim() && !p.height.trim() && !p.weight.trim());
  const profileOk = $derived(!!p.name.trim() && (bodyEmpty || (!errors.age && !errors.height && !errors.weight)));
  async function saveProfile() {
    if (!profileOk) return;
    await prefs.set("user_name", "string", p.name.trim());
    // A birth date keeps the age right every year (laptop only; the phone gets the age)
    await laptop.set("birth_date", "string", birth || null);
    if (birth && ageFrom(birth) !== null) p.age = String(ageFrom(birth));
    profileOpen = false;
    snackbar.show("Profile saved");
    if (bodyEmpty) return;
    const b = { ...bio(), age: Math.round(num(p.age)!), height: Math.round(cmOf(p.height)!), weight: Math.round(kgOf(p.weight)! * 10) / 10 };
    await saveBio(b, prefs.int("bio_phase_weeks", 12), prefs.bool("bio_calorie_cycling"));
  }

  // ---- Appearance
  const accentsOff = $derived(laptop.bool("festive") && !laptop.bool("festive_keep_accent"));
  const custom = $derived(!ACCENTS.some(([a]) => a === prefs.int("accent_color", 0)));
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
  // Windows: does `loom` work in a new terminal? (repair puts Loom's folder back on PATH)
  let cli = $state<{ exists: boolean; inPath: boolean; testApp: boolean } | null>(null);
  if (!isMac) invoke<typeof cli>("cli_status").then((v) => (cli = v));
  async function repairCli() {
    try {
      await invoke("cli_repair");
      cli = await invoke<typeof cli>("cli_status");
      snackbar.show("Done: open a new terminal and type loom help");
    } catch (e) {
      snackbar.show(String(e));
    }
  }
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
      snackbar.show(String(e) === "Not saved" ? "Backup not saved" : `Export failed: ${e}`);
    } finally {
      busy = false;
    }
  }
  async function chooseImport() {
    const path = await open({ multiple: false, filters: [{ name: "Loom backup", extensions: ["zip", "json"] }] });
    if (typeof path !== "string") return;
    importPath = path;
  }
  // From the first-run dialog: /settings?import=1 opens the file picker straight away
  $effect(() => {
    if (page.url.searchParams.get("import") === "1") {
      goto("/settings", { replaceState: true });
      // The welcome already asked for the file (Safari opens the chooser only right on a tap)
      const pending = (window as any).__loomPendingImport;
      (window as any).__loomPendingImport = undefined;
      if (pending) importPath = pending;
    }
  });
  // The tests hand a file to the import dialog through this (the file picker is a native window)
  (window as any).__loomImportFile = (p: string) => (importPath = p);
  async function importDone(message: string) {
    await refreshAll();
    snackbar.show(message);
  }

  // ---- Safety copies (written before an import, an erase or the first sync): restore one
  interface SafetyCopy {
    path: string;
    kind: string;
    millis: number;
  }
  let copiesOpen = $state(false);
  let copies = $state<SafetyCopy[]>([]);
  const KINDS: Record<string, string> = { "pre-import": "Before an import", "pre-erase": "Before Erase all", "pre-sync": "Before the first phone sync" };
  async function openCopies() {
    copies = await invoke<SafetyCopy[]>("safety_copies");
    copiesOpen = true;
  }

  // ---- Weekly automatic backup (laptop-only settings)
  const autoFolder = $derived(laptop.str("auto_backup_folder"));
  const autoLast = $derived(laptop.int("auto_backup_last", 0));
  const autoError = $derived(laptop.str("auto_backup_error"));
  /** No backup for two weeks (with something to back up): the line turns red */
  const backupOld = $derived(Date.now() - prefs.int("last_export_millis", 0) > 14 * 86_400_000 && !!prefs.str("user_name"));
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
  const openDataFolder = () => invoke("open_data_folder").catch((e) => snackbar.show(String(e)));

  // ---- Danger zone
  let eraseOpen = $state(false);
  let eraseText = $state("");
  async function eraseAll() {
    eraseOpen = false;
    busy = true;
    try {
      await invoke<string>("erase_all");
      // The password, weekly backup and other laptop settings went too
      await laptop.load();
      await refreshAll();
      // Undo puts the data back from the safety copy just written
      const [copy] = await invoke<SafetyCopy[]>("safety_copies");
      snackbar.undo("Everything was erased", async () => {
        if (!copy) return;
        await backupApi.importFrom(copy.path);
        await refreshAll();
        snackbar.show("Your data is back");
      });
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
    <div class="profile-row">
      <button class="avatar-btn" aria-label={hasPhoto ? "Change profile picture" : "Add a profile picture"} title={hasPhoto ? "Change picture (hold for more)" : "Add a picture"}
        onclick={() => photoDialog?.pick()} {@attach rightClick(photoItems, "Profile picture")}>
        <ProfileAvatar size={48} />
        <span class="cam" aria-hidden="true"><Icon name="camera" size={14} /></span>
      </button>
    <button class="profile" onclick={openProfile} aria-label="Edit profile">
      <span class="spacer">
        <b>{name.trim() || "Add your name"}</b>
        <span class="small muted block">
          {hasBio ? `${prefs.int("bio_age")} yrs  •  ${showHeight(prefs.int("bio_height"))}  •  ${showWeight(prefs.int("bio_weight"))}` : "Tap to set your age, height and weight"}
        </span>
      </span>
      <span class="chev" aria-hidden="true">›</span>
    </button>
    </div>
    <ProfilePhotoDialog bind:this={photoDialog} />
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
    <!-- Pure black only does something in the dark theme, and the festive look uses its own colours -->
    <label class={["switch-row", { off: !isDarkTheme() || laptop.bool("festive") }]}>
      <span>Pure black in dark mode{#if !isDarkTheme()}<span class="muted small sub">Only in the dark theme</span>{:else if laptop.bool("festive")}<span class="muted small sub">Not while the festive look is on</span>{/if}</span>
      <input type="checkbox" checked={prefs.bool("amoled_black")} disabled={!isDarkTheme() || laptop.bool("festive")} onchange={(e) => prefs.set("amoled_black", "bool", e.currentTarget.checked)} />
    </label>
    <label class="switch-row">
      <span>Festive (Christmas)<span class="muted small sub">Lights, snow and a cozy corner on Home</span></span>
      <input type="checkbox" aria-label="Festive theme" checked={laptop.bool("festive")} onchange={(e) => laptop.set("festive", "bool", e.currentTarget.checked)} />
    </label>
    {#if laptop.bool("festive")}
      <label class="switch-row">
        <span>Falling snow</span>
        <input type="checkbox" aria-label="Falling snow" checked={laptop.bool("festive_snow", true)} onchange={(e) => laptop.set("festive_snow", "bool", e.currentTarget.checked)} />
      </label>
    {/if}
    {#if laptop.bool("festive")}
      <label class="switch-row">
        <span>Festive with my accent<span class="muted small sub">Keep your colour instead of the red</span></span>
        <input type="checkbox" aria-label="Festive with my accent" checked={laptop.bool("festive_keep_accent")} onchange={(e) => laptop.set("festive_keep_accent", "bool", e.currentTarget.checked)} />
      </label>
    {/if}
    <p class="label">Accent colour{#if accentsOff}<span class="muted small"> · off while the festive look is on</span>{/if}</p>
    <div class={["swatches", { off: accentsOff }]} role="radiogroup" aria-label="Accent colour">
      {#each ACCENTS as [argb, label]}
        {@const on = prefs.int("accent_color", 0) === argb || (argb === 0 && accentHex(prefs.int("accent_color", 0)) === "#6B8E76")}
        <button
          style:background={accentHex(argb)}
          class={{ swatch: true, selected: on }}
          role="radio"
          aria-checked={on}
          aria-label={label}
          title={label}
          disabled={accentsOff}
          onclick={() => prefs.set("accent_color", "int", argb)}></button>
      {/each}
      <!-- Any colour (kept readable automatically) -->
      <label class={["swatch", "custom", { selected: custom }]} title="Any colour">
        <input type="color" aria-label="Any accent colour" disabled={accentsOff} value={accentHex(prefs.int("accent_color", 0)).toLowerCase()} onchange={(e) => prefs.set("accent_color", "int", argbOf(e.currentTarget.value))} />
        {#if custom}<span class="picked" aria-hidden="true" style:background={accentHex(prefs.int("accent_color", 0))}></span>{/if}
      </label>
    </div>
    <p class="label">Text size</p>
    <div class="segmented" role="radiogroup" aria-label="Text size">
      {#each [[90, "Smaller"], [100, "Normal"], [115, "Larger"], [130, "Largest"]] as [pct, label]}
        <button role="radio" aria-checked={laptop.int("text_size_percent", 100) === pct} class={{ selected: laptop.int("text_size_percent", 100) === pct }}
          onclick={() => laptop.set("text_size_percent", "int", pct as number)}>{label}</button>
      {/each}
    </div>
    {#if !phone.on}<p class="muted small hint">Ctrl + and Ctrl − zoom, Ctrl 0 resets. Ctrl 1–6 switch pages.</p>{/if}
  </Card>

  <Card title="Units">
    <div class="chips" role="radiogroup" aria-label="Units">
      {#each [["metric", "Metric (kg, cm)"], ["imperial", "Imperial (lb, ft and in)"]] as [v, label]}
        <button type="button" role="radio" aria-checked={laptop.str("units", "metric") === v} class={["chip", { selected: laptop.str("units", "metric") === v }]} onclick={() => laptop.set("units", "string", v)}>{label}</button>
      {/each}
    </div>
    <p class="muted small hint">Only changes what you see here; data is always kept in kg and cm.</p>
  </Card>

  <Card title="Date & time">
    <label class="switch-row">
      <span>Jalali calendar<span class="muted small sub">Solar Hijri dates</span></span>
      <input type="checkbox" aria-label="Jalali calendar" checked={settingsJalali()} onchange={(e) => prefs.set("calendar_system", "string", e.currentTarget.checked ? "Jalali" : "Gregorian")} />
    </label>
    <p class="label">Week starts on</p>
    <div class="chips" role="radiogroup" aria-label="Week starts on">
      {#each WEEK_STARTS as [key, label]}
        <button role="radio" aria-checked={weekStartKey() === key} class={["chip", { selected: weekStartKey() === key }]} onclick={() => prefs.set("week_start", "string", key)}>{label}</button>
      {/each}
    </div>
    <label class="switch-row top">
      <span>
        New day starts at {rolloverLabel(prefs.int("day_rollover_hour", 2))}
        <span class="muted small sub">Logs before this count for the day before</span>
      </span>
      <select class="field hour" aria-label="New day starts at" value={String(prefs.int("day_rollover_hour", 2))} onchange={(e) => prefs.set("day_rollover_hour", "int", Number(e.currentTarget.value))}>
        {#each [0, 1, 2, 3, 4, 5, 6] as h}<option value={String(h)}>{rolloverLabel(h)}</option>{/each}
      </select>
    </label>
  </Card>

  {#if isWeb}
  <Card title="On this phone">
    {#if phone.standalone}
      <p class="muted small hint top">Loom is on your Home Screen. It works offline, and your data stays on this phone: back it up now and then (below).</p>
    {:else}
      <p class="small hint top">Add Loom to your Home Screen to use it like an app, full screen and offline:</p>
      <ol class="steps small">
        <li>Tap <b>Share</b> <span class="muted">(the square with an arrow, in Safari's bar)</span></li>
        <li>Tap <b>Add to Home Screen</b>, then <b>Add</b></li>
        <li>Open Loom from its new icon</li>
      </ol>
    {/if}
  </Card>
  {:else if isMac}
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
        <span class="muted small sub">{installed ? "Opens minimised when you sign in" : "Available in the installed app"}</span>
      </span>
      <input type="checkbox" id="autostart" disabled={startWithWindows === null || !installed || isTestApp} checked={!!startWithWindows} onchange={(e) => toggleAutostart(e.currentTarget.checked)} />
    </label>
    <label class="switch-row">
      <span>Keep running in the tray<span class="muted small sub">Closing the window keeps Loom by the clock, so reminders still come</span></span>
      <input type="checkbox" aria-label="Keep running in the tray" checked={laptop.bool("close_to_tray", true)} onchange={(e) => laptop.set("close_to_tray", "bool", e.currentTarget.checked)} />
    </label>
    <label class="switch-row">
      <span>Start in the tray<span class="muted small sub">When it starts with Windows</span></span>
      <input type="checkbox" aria-label="Start in the tray" checked={laptop.bool("start_in_tray")} onchange={(e) => laptop.set("start_in_tray", "bool", e.currentTarget.checked)} />
    </label>
    <div class="switch-row">
      <span>
        The loom command
        <span class="muted small sub">
          {#if !cli}Checking…
          {:else if cli.testApp}Not in this test copy
          {:else if !installed}Available in the installed app
          {:else if cli.exists && cli.inPath}Ready: type <code>loom help</code> in a terminal
          {:else}Not found in terminals yet{/if}
        </span>
      </span>
      {#if cli && !cli.testApp && installed}
        <button class="btn tonal" disabled={busy} onclick={repairCli}>{cli.exists && cli.inPath ? "Repair" : "Add to PATH"}</button>
      {/if}
    </div>
  </Card>
  {/if}

  {#if !isWeb}<SyncCard />{/if}

  <PrivacyCard />

  <Card title="Backup & restore">
    <p class="muted small hint top">The same ZIP as Loom on computers and Android. Your data lives only on this phone: export now and then to keep a copy safe.</p>
    <p class={["small", "hint", backupOld ? "error-text" : "muted"]}>{prefs.int("last_export_millis", 0) ? `Last backup ${daysAgo(prefs.int("last_export_millis", 0))}` : "No backup yet"}</p>
    <div class="row actions">
      <button class="btn" disabled={busy} onclick={exportBackup}>Export data</button>
      <button class="btn tonal" disabled={busy} onclick={chooseImport}>Import data</button>
      {#if !isWeb}<button class="btn text" disabled={busy} onclick={openCopies}>Restore a safety copy…</button>{/if}
    </div>
    {#if !isWeb}
    <hr />
    <label class="switch-row">
      <span>
        Weekly automatic backup
        <span class={["small", "sub", autoError ? "error-text" : "muted"]} aria-live="polite">
          {#if !autoFolder}Into a folder you choose; keeps the last four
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
    {/if}
  </Card>

  {#if !isWeb}<UpdatesCard />{/if}

  <Card title="About">
    <div class="about">
      <span class="muted">Version</span><span>Loom {version}</span>
      {#if !isWeb}<span class="muted">Data folder</span><button class="path link" title="Open {dataFolder}" onclick={openDataFolder}>{dataFolder}</button>{/if}
    </div>
    {#if !isWeb}<button class="btn tonal open-folder" onclick={openDataFolder}><UiIcon name="folder-outline" />Open data folder</button>{/if}
  </Card>

  <section class="card danger-zone" aria-label="Danger zone">
    <h2>Danger zone</h2>
    <button class="danger-row" disabled={busy} onclick={() => { eraseText = ""; eraseOpen = true; }}>
      <b>Erase all data</b>
      <span class="small muted block">Deletes everything on {thisDevice}</span>
    </button>
  </section>
</div>

<Dialog bind:open={profileOpen} title="Edit Profile" confirmEnabled={profileOk} onconfirm={saveProfile}>
  <div class="photo-row">
    <ProfileAvatar size={56} />
    <button type="button" class="btn tonal" onclick={() => photoDialog?.pick()}>{hasPhoto ? "Change picture…" : "Add a picture…"}</button>
    {#if hasPhoto}<button type="button" class="btn text" onclick={removePhoto}>Remove</button>{/if}
  </div>
  <label class="field-label" for="pf-name">Your name</label>
  <input id="pf-name" class="field" bind:value={p.name} dir="auto" />
  {#if !p.name.trim()}<p class="error-text">Enter your name</p>{/if}
  <label class="field-label" for="pf-birth">Birth date (optional: keeps your age right every year)</label>
  <input id="pf-birth" class="field" type="date" bind:value={birth} max={dateIdOf(new Date())} onchange={() => { const a = ageFrom(birth); if (a !== null) p.age = String(a); }} />
  {#each [["age", "Age", ""], ["height", imperial() ? "Height (inches)" : "Height (cm)", ""], ["weight", `Weight (${weightUnit()})`, ""]] as [k, label]}
    {@const key = k as "age" | "height" | "weight"}
    <label class="field-label" for="pf-{k}">{label}</label>
    <input id="pf-{k}" class="field" inputmode="decimal" bind:value={p[key]} />
    {#if (p[key].trim() || !bodyEmpty) && errors[key]}<p class="error-text">{errors[key]}</p>
    {:else if key !== "weight" && num(p[key]) !== null && num(p[key])! % 1 !== 0}<p class="small muted">Saved as {Math.round(num(p[key])!)}{key === "height" ? " cm" : ""} (whole numbers, as on the phone)</p>{/if}
  {/each}
  <p class="small muted">Age, height and weight are optional; with all three, Body & Goals works out your targets from them.</p>
</Dialog>

<ImportDialog bind:path={importPath} ondone={importDone} />

<Dialog bind:open={copiesOpen} title="Restore a safety copy" confirmText={null} dismissText="Close">
  <p class="small muted">Loom saves your data before anything replaces it. Pick one to import it (you choose what to keep).</p>
  {#each copies as c (c.path)}
    <button type="button" class="copy-row" onclick={() => { copiesOpen = false; importPath = c.path; }}>
      <b>{new Date(c.millis).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</b>
      <span class="small muted">{KINDS[c.kind] ?? c.kind}</span>
    </button>
  {:else}
    <p class="muted">No safety copies yet.</p>
  {/each}
</Dialog>

<Dialog bind:open={eraseOpen} title="Erase everything?" confirmText="Erase everything" destructive confirmEnabled={eraseText.trim() === "ERASE"} onconfirm={eraseAll}>
  <p>
    Everything on {thisDevice} is deleted: tasks, logs, journal, spaces, photos, settings, the password and the paired phone.
    Export a backup first if you might want it back.
  </p>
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
  .profile-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .avatar-btn {
    position: relative;
    flex-shrink: 0;
    display: flex;
    margin-left: 8px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
  }
  .avatar-btn:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 3px;
  }
  .cam {
    position: absolute;
    right: -4px;
    bottom: -4px;
    display: flex;
    padding: 4px;
    border-radius: 50%;
    color: var(--on-surface);
    background: var(--surface-container-high);
    box-shadow: 0 0 0 2px var(--surface-container);
  }
  .avatar-btn:hover .cam {
    color: var(--on-primary);
    background: var(--primary);
  }
  .photo-row {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 8px;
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
    margin-bottom: 8px;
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
    padding: 4px 0;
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
  /* A label over a group of choices (Accent colour, Text size, Week starts on): the same everywhere */
  .label {
    margin: 16px 0 8px;
    font-size: 0.9rem;
    font-weight: 600;
  }
  .hint {
    margin: 8px 0 0;
  }
  .hint.top {
    margin: 0 0 12px;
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
  .off {
    opacity: 0.5;
  }
  .copy-row {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 8px 12px;
    border: none;
    border-radius: 12px;
    background: color-mix(in srgb, var(--on-surface) 5%, transparent);
    color: var(--on-surface);
    text-align: start;
  }
  .copy-row:hover {
    background: color-mix(in srgb, var(--on-surface) 10%, transparent);
  }
  .swatch.custom {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
    cursor: pointer;
  }
  .swatch.custom .picked {
    width: 55%;
    height: 55%;
    border-radius: 50%;
    box-shadow: 0 0 0 2px var(--surface-container);
    pointer-events: none;
  }
  .swatch.custom input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 0;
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
  .steps {
    margin: 8px 0 4px;
    padding-left: 22px;
    display: grid;
    gap: 6px;
  }
  .path.link {
    padding: 0;
    border: none;
    background: none;
    color: var(--primary);
    text-align: start;
    font: inherit;
    cursor: pointer;
  }
  .path.link:hover {
    text-decoration: underline;
  }
  .open-folder {
    margin-top: 10px;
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
    width: calc(100% + 16px);
    margin: 0 -8px;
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
