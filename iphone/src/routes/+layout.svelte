<script lang="ts">
  // Laptop shell: a left sidebar instead of the phone's bottom bar; each screen scrolls on its own.
  import UiIcon from "$lib/ui/UiIcon.svelte";
  import "../app.css";
  import { fixLinks, goto, withoutBase } from "$lib/nav";
  import { startPwa } from "$lib/web/pwa";
  import { getCurrentWebview } from "@tauri-apps/api/webview";
  import { page } from "$app/state";
  import { invoke } from "@tauri-apps/api/core";
  import { versions } from "$lib/data/live.svelte";
  import { laptop, prefs } from "$lib/prefs.svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { clock } from "$lib/dates.svelte";
  import { applyTheme, festiveOn } from "$lib/theme";
  import FestiveLights from "$lib/festive/FestiveLights.svelte";
  import ContextMenu from "$lib/ui/ContextMenu.svelte";
  import { contextMenu } from "$lib/ui/rightClick.svelte";
  import { setupAutostartOnce, watchLaunches } from "$lib/launch";
  import { rest } from "$lib/health/rest.svelte";
  import { isTestApp, isFeaturesApp, isWeb } from "$lib/flavor";
  import { phone } from "$lib/web/phone.svelte";
  import { syncAge } from "$lib/data/body";
  import { startReminders } from "$lib/reminders.svelte";
  import QuickSwitcher from "$lib/ui/QuickSwitcher.svelte";
  import ShortcutSheet from "$lib/ui/ShortcutSheet.svelte";
  import Icon, { type IconName } from "$lib/ui/Icon.svelte";
  import SnackbarHost from "$lib/ui/SnackbarHost.svelte";
  import { isMac } from "$lib/platform";
  import { updates } from "$lib/updates.svelte";
  import { lock } from "$lib/security/lock.svelte";
  import LockScreen from "$lib/security/LockScreen.svelte";
  import UnlockDialog from "$lib/security/UnlockDialog.svelte";
  import Onboarding from "$lib/home/Onboarding.svelte";
  import ProfileAvatar from "$lib/settings/ProfileAvatar.svelte";

  let { children } = $props();

  const nav: { href: string; label: string; icon: IconName }[] = [
    { href: "/", label: "Home", icon: "home" },
    { href: "/health", label: "Health", icon: "health" },
    { href: "/calendar", label: "Calendar", icon: "calendar" },
    { href: "/diary", label: "Journal", icon: "diary" },
    { href: "/spaces", label: "Spaces", icon: "spaces" },
  ];

  let ready = $state(false);
  // Under the end-to-end tests: hand the test runner the app's clock and stores
  invoke<boolean>("test_mode").then((on) => {
    if (on) (window as any).__loom = { clock, prefs, laptop, versions, goto };
    if (on) (window as any).__loomLock = lock;
  });
  Promise.all([prefs.load(), laptop.load()]).then(() => {
    clock.start();
    ready = true;
    // A birthday since last time: the age (and targets) move on
    syncAge();
    startReminders();
    // The window appears once this first page is on screen (it starts invisible: no empty frame)
    requestAnimationFrame(() => requestAnimationFrame(() => invoke("app_ready").catch(() => {})));
    watchLaunches();
    if (isWeb) {
      fixLinks();
      startPwa();
    }
    // Loom Test Features never starts with Windows and never updates itself
    if (!isTestApp) {
      setupAutostartOnce();
      updates.start();
    }
  });

  // Re-colour when any theme setting changes
  $effect(() => {
    prefs.str("app_theme");
    prefs.int("accent_color");
    prefs.bool("amoled_black");
    laptop.bool("festive");
    applyTheme();
  });

  // Sidebar folded to icons (remembered on this computer)
  const collapsed = $derived(laptop.bool("sidebar_collapsed"));
  const restLeft = $derived(`${Math.floor(rest.left / 60)}:${String(rest.left % 60).padStart(2, "0")}`);

  // Full screen: button, F11, Esc to leave (when no dialog is open), `loom --fullscreen`
  const win = getCurrentWindow();
  let fullscreen = $state(false);
  win.isFullscreen().then((f) => (fullscreen = f));
  win.onResized(async () => (fullscreen = await win.isFullscreen()));
  async function setFullscreen(on: boolean) {
    await win.setFullscreen(on);
    fullscreen = on;
  }
  // ---- Zoom (Ctrl + / Ctrl − / Ctrl 0) and text size (Settings ▸ Appearance), both remembered
  const ZOOMS = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6];
  const zoom = $derived(laptop.int("zoom_percent", 100) / 100);
  function zoomBy(step: number) {
    const i = ZOOMS.findIndex((z) => Math.abs(z - zoom) < 0.01);
    const next = step === 0 ? 1 : ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? 2 : i) + step))];
    laptop.set("zoom_percent", "int", Math.round(next * 100));
  }
  $effect(() => {
    // The window's own zoom (like a browser's), so the mouse lines up with everything at any size
    getCurrentWebview().setZoom(zoom).catch(() => {});
    document.documentElement.style.fontSize = `${(15 * laptop.int("text_size_percent", 100)) / 100}px`;
  });
  // Ctrl+1…6: the pages in the sidebar's order (Settings last)
  const SHORTCUTS = ["/", "/health", "/calendar", "/diary", "/spaces", "/settings"];
  let quickOpen = $state(false);
  let sheetOpen = $state(false);
  const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
  function onKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    const locked = lock.onStart && !lock.unlocked;
    if (!locked && mod && !e.altKey && e.key.toLowerCase() === "k") return void (e.preventDefault(), (quickOpen = true));
    // Ctrl+N: the page makes its own new thing (each page listens for "loom:new")
    if (!locked && mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "n") return void (e.preventDefault(), window.dispatchEvent(new CustomEvent("loom:new")));
    // Ctrl+F: the page finds (a space's find bar, or its search box); otherwise the quick switcher
    if (!locked && mod && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      const ev = new CustomEvent("loom:find", { cancelable: true });
      if (window.dispatchEvent(ev)) {
        const box = document.querySelector<HTMLInputElement>("main input[type=search]");
        if (box) box.focus();
        else quickOpen = true;
      }
      return;
    }
    if (!locked && e.key === "?" && !typing(e.target) && !document.querySelector("dialog[open]")) return void (e.preventDefault(), (sheetOpen = true));
    if (mod && !e.altKey && (e.key === "=" || e.key === "+")) return void (e.preventDefault(), zoomBy(1));
    if (mod && !e.altKey && e.key === "-") return void (e.preventDefault(), zoomBy(-1));
    if (mod && !e.altKey && e.key === "0") return void (e.preventDefault(), zoomBy(0));
    if (mod && !e.altKey && !e.shiftKey && /^[1-6]$/.test(e.key) && !(lock.onStart && !lock.unlocked)) {
      e.preventDefault();
      goto(SHORTCUTS[Number(e.key) - 1]);
      return;
    }
    if (e.key === "F11") {
      e.preventDefault();
      setFullscreen(!fullscreen);
    } else if (e.key === "Escape" && fullscreen && !document.querySelector("dialog[open]")) {
      setFullscreen(false);
    }
  }

  // Habits has no sidebar entry: you reach it from Home, so Home stays highlighted there
  const path = $derived(withoutBase(page.url.pathname));
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/habits") : path.startsWith(href));
</script>

<svelte:window onkeydown={onKey} />

<!-- While locked, nothing behind the lock screen can be reached with Tab -->
<div class={["shell", { mac: isMac, phone: phone.on }]} inert={ready && lock.onStart && !lock.unlocked}>
  <a class="skip" href="#main" onclick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
  {#if isMac}
    <!-- The Mac's title bar is part of the window: this top strip moves it, the window buttons sit on it -->
    <div class="titlebar" data-tauri-drag-region></div>
  {/if}
  <nav aria-label="Main" class={{ collapsed: collapsed && !phone.on }}>
    <div class="top">
      <button
        class="icon-btn toggle"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        onclick={() => laptop.set("sidebar_collapsed", "bool", !collapsed)}><Icon name={collapsed ? "menu" : "menuOpen"} /></button>
      <span class="brand">Loom</span>
      {#if isFeaturesApp}<span class="test-badge" title="Loom Test Features: a separate copy for trying new features">TEST</span>{/if}
    </div>
    {#each nav as item}
      <a
        href={item.href}
        class={{ active: active(item.href) }}
        aria-current={active(item.href) ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        aria-label={item.label}>
        <span class="pill"><Icon name={item.icon} size={22} /></span>
        <span class="label">{item.label}</span>
      </a>
    {/each}
    <div class="spacer"></div>
    <!-- A rest between sets keeps counting on every page: click to go back to Workouts -->
    {#if (rest.running || rest.finished) && !phone.on}
      <a href="/health" class={["rest-chip", { finished: rest.finished }]} aria-label={rest.finished ? "Rest over" : `Rest ${restLeft} left`} title={rest.finished ? "Rest over" : "Rest timer · open Workouts"}>
        <span class="pill"><UiIcon name="timer-outline" tone="plain" size={16} /></span>
        <span class="label">{rest.finished ? "Rest over" : restLeft}</span>
      </a>
    {/if}
    {#if !isWeb}<button
      class="nav-btn"
      aria-pressed={fullscreen}
      aria-label={fullscreen ? "Exit full screen" : "Full screen"}
      title={(fullscreen ? "Exit full screen" : "Full screen") + (isMac ? " (⌃⌘F)" : " (F11)")}
      onclick={() => setFullscreen(!fullscreen)}>
      <span class="pill"><Icon name={fullscreen ? "fullscreenExit" : "fullscreen"} size={22} /></span>
      <span class="label">{fullscreen ? "Exit full screen" : "Full screen"}</span>
    </button>{/if}
    <a
      href="/settings"
      class={{ active: active("/settings") }}
      aria-current={active("/settings") ? "page" : undefined}
      title={collapsed ? "Settings" : undefined}
      aria-label="Settings">
      <span class="pill">
        <Icon name="settings" size={22} />
        {#if updates.available}<span class="dot" title="A new version of Loom is available" aria-label="New version available"></span>{/if}
      </span>
      <span class="label">Settings</span>
    </a>
    <!-- You: the profile picture (or the name's first letter) and the name; opens Settings ▸ Profile -->
    {#if (prefs.str("profile_photo") || prefs.str("user_name").trim()) && !phone.on}
      <a href="/settings" class="me" title={collapsed ? prefs.str("user_name").trim() || "Profile" : "Your profile"} aria-label="Your profile">
        <span class="pill"><ProfileAvatar size={30} /></span>
        <span class="label ellipsis" dir="auto">{prefs.str("user_name").trim() || "Profile"}</span>
      </a>
    {/if}
  </nav>
  <ContextMenu at={contextMenu.at} items={contextMenu.items} label={contextMenu.label} onclose={contextMenu.close} />
  {#if festiveOn()}<FestiveLights snow={laptop.bool("festive_snow", true)} />{/if}
  {#if phone.on && (rest.running || rest.finished)}
    <a href="/health" class={["rest-float", { finished: rest.finished }]} aria-label={rest.finished ? "Rest over" : `Rest ${restLeft} left`}>
      <UiIcon name="timer-outline" tone="plain" size={16} />{rest.finished ? "Rest over" : restLeft}
    </a>
  {/if}
  <main id="main" tabindex="-1">
    {#if ready && !(lock.onStart && !lock.unlocked)}
      {@render children()}
    {/if}
  </main>
</div>
{#if ready && lock.onStart && !lock.unlocked}
  <LockScreen />
{:else if ready}
  <Onboarding />
{/if}
<UnlockDialog />
<QuickSwitcher bind:open={quickOpen} />
<ShortcutSheet bind:open={sheetOpen} />
<SnackbarHost />

<style>
  /* Hidden until a keyboard user tabs onto it */
  .skip {
    position: fixed;
    left: 8px;
    top: -60px;
    z-index: 2000;
    padding: 8px 14px;
    border-radius: 10px;
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 600;
    text-decoration: none;
  }
  .skip:focus {
    top: 8px;
  }
  main:focus {
    outline: none;
  }
  .shell {
    display: flex;
    height: 100vh;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 200px;
    flex: none;
    padding: 16px 12px 20px;
    background: var(--surface-container-low);
    transition: width 0.15s ease, padding 0.15s ease;
    overflow: hidden;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 0 12px 6px;
  }
  .toggle {
    flex: none;
  }
  .brand {
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--primary);
    white-space: nowrap;
  }
  nav a,
  .nav-btn {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 8px;
    border: none;
    border-radius: 16px;
    background: transparent;
    color: var(--on-surface-variant);
    text-decoration: none;
    font-weight: 500;
    text-align: start;
    white-space: nowrap;
  }
  nav a.me {
    margin-top: 4px;
    padding-top: 6px;
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
    border-radius: 0;
  }
  nav a.me .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pill {
    display: grid;
    place-items: center;
    flex: none;
    width: 52px;
    height: 32px;
    border-radius: 16px;
  }
  nav a:hover .pill,
  .nav-btn:hover .pill {
    background: color-mix(in srgb, var(--on-surface) 8%, transparent);
  }
  nav a.active {
    color: var(--on-surface);
    font-weight: 700;
  }
  nav a.active .pill {
    background: var(--secondary-container);
    color: var(--on-secondary-container);
  }
  main {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
  }
  /* A new version: a dot on Settings */
  .pill {
    position: relative;
  }
  .dot {
    position: absolute;
    top: 2px;
    right: 10px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--error);
    box-shadow: 0 0 0 2px var(--surface-container-low);
  }
  /* Mac: room for the window buttons, and a strip to drag the window by */
  .titlebar {
    position: fixed;
    inset: 0 0 auto 0;
    height: 22px;
    z-index: 30;
  }
  .mac nav,
  .mac nav.collapsed {
    padding-top: 40px;
  }
  .mac main {
    padding-top: 8px;
  }
  /* Folded by the button, or a narrow window: icons only */
  .test-badge {
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: 6px;
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #fff;
    background: #7b4fb8;
  }
  nav.collapsed .test-badge {
    display: none;
  }
  .rest-chip {
    font-variant-numeric: tabular-nums;
    color: var(--primary);
    font-weight: 700;
  }
  .rest-chip.finished {
    color: var(--on-surface);
  }
  nav.collapsed {
    width: 76px;
    padding: 16px 4px 20px;
  }
  nav.collapsed .label,
  nav.collapsed .brand {
    display: none;
  }
  nav.collapsed a,
  nav.collapsed .nav-btn,
  nav.collapsed .top {
    justify-content: center;
    padding-left: 0;
    padding-right: 0;
  }
  /* ---- Phone (web app): the pages in an iPhone-style tab bar at the bottom, clear of the notch and the home bar */
  /* The page itself scrolls (as iPhone apps do: tap the status bar to go to the top), the tab bar stays put */
  .shell.phone {
    flex-direction: column;
    height: auto;
    min-height: 100dvh;
  }
  .shell.phone main {
    overflow: visible;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) calc(64px + env(safe-area-inset-bottom)) env(safe-area-inset-left);
  }
  .shell.phone nav {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 40;
    flex-direction: row;
    justify-content: space-around;
    gap: 0;
    width: auto;
    height: calc(58px + env(safe-area-inset-bottom));
    padding: 4px env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    border-top: 1px solid color-mix(in srgb, var(--on-surface) 10%, transparent);
    background: color-mix(in srgb, var(--surface-container-low) 88%, transparent);
    backdrop-filter: saturate(1.6) blur(18px);
    -webkit-backdrop-filter: saturate(1.6) blur(18px);
  }
  .shell.phone nav .top,
  .shell.phone nav .spacer {
    display: none;
  }
  .shell.phone nav a {
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    padding: 2px 0 0;
    border-radius: 0;
    font-size: 0.68rem;
    font-weight: 600;
    -webkit-tap-highlight-color: transparent;
  }
  .shell.phone nav a .label {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .shell.phone nav .pill {
    width: 48px;
    height: 28px;
    border-radius: 14px;
  }
  .shell.phone nav a:hover .pill {
    background: transparent;
  }
  .shell.phone nav a.active .pill {
    background: var(--secondary-container);
  }
  .rest-float {
    position: fixed;
    right: calc(12px + env(safe-area-inset-right));
    bottom: calc(70px + env(safe-area-inset-bottom));
    z-index: 41;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border-radius: 999px;
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-decoration: none;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  .rest-float.finished {
    background: var(--tertiary-container, var(--secondary-container));
    color: var(--on-surface);
  }
  @media (max-width: 760px) {
    .shell:not(.phone) nav {
      width: 76px;
      padding: 16px 4px 20px;
    }
    .shell:not(.phone) .label,
    .shell:not(.phone) .brand,
    .shell:not(.phone) .toggle {
      display: none;
    }
    .shell:not(.phone) nav a,
    .shell:not(.phone) .nav-btn {
      justify-content: center;
    }
  }
</style>
