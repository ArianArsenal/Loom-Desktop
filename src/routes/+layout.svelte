<script lang="ts">
  // Laptop shell: a left sidebar instead of the phone's bottom bar; each screen scrolls on its own.
  import "../app.css";
  import { goto } from "$app/navigation";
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
  import Icon, { type IconName } from "$lib/ui/Icon.svelte";
  import SnackbarHost from "$lib/ui/SnackbarHost.svelte";
  import { isMac } from "$lib/platform";
  import { updates } from "$lib/updates.svelte";
  import { lock } from "$lib/security/lock.svelte";
  import LockScreen from "$lib/security/LockScreen.svelte";
  import UnlockDialog from "$lib/security/UnlockDialog.svelte";

  let { children } = $props();

  const nav: { href: string; label: string; icon: IconName }[] = [
    { href: "/", label: "Home", icon: "home" },
    { href: "/health", label: "Health", icon: "health" },
    { href: "/calendar", label: "Calendar", icon: "calendar" },
    { href: "/diary", label: "Diary", icon: "diary" },
    { href: "/spaces", label: "Spaces", icon: "spaces" },
  ];

  let ready = $state(false);
  // Under the end-to-end tests: hand the test runner the app's clock and stores
  invoke<boolean>("test_mode").then((on) => {
    if (on) (window as any).__loom = { clock, prefs, versions, goto };
    if (on) (window as any).__loomLock = lock;
  });
  Promise.all([prefs.load(), laptop.load()]).then(() => {
    clock.start();
    ready = true;
    watchLaunches();
    setupAutostartOnce();
    updates.start();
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

  // Full screen: button, F11, Esc to leave (when no dialog is open), `loom --fullscreen`
  const win = getCurrentWindow();
  let fullscreen = $state(false);
  win.isFullscreen().then((f) => (fullscreen = f));
  win.onResized(async () => (fullscreen = await win.isFullscreen()));
  async function setFullscreen(on: boolean) {
    await win.setFullscreen(on);
    fullscreen = on;
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === "F11") {
      e.preventDefault();
      setFullscreen(!fullscreen);
    } else if (e.key === "Escape" && fullscreen && !document.querySelector("dialog[open]")) {
      setFullscreen(false);
    }
  }

  const active = (href: string) => (href === "/" ? page.url.pathname === "/" : page.url.pathname.startsWith(href));
</script>

<svelte:window onkeydown={onKey} />

<div class={["shell", { mac: isMac }]}>
  {#if isMac}
    <!-- The Mac's title bar is part of the window: this top strip moves it, the window buttons sit on it -->
    <div class="titlebar" data-tauri-drag-region></div>
  {/if}
  <nav aria-label="Main" class={{ collapsed }}>
    <div class="top">
      <button
        class="icon-btn toggle"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        onclick={() => laptop.set("sidebar_collapsed", "bool", !collapsed)}><Icon name={collapsed ? "menu" : "menuOpen"} /></button>
      <span class="brand">Loom</span>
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
    <button
      class="nav-btn"
      aria-pressed={fullscreen}
      aria-label={fullscreen ? "Exit full screen" : "Full screen"}
      title={(fullscreen ? "Exit full screen" : "Full screen") + (isMac ? " (⌃⌘F)" : " (F11)")}
      onclick={() => setFullscreen(!fullscreen)}>
      <span class="pill"><Icon name={fullscreen ? "fullscreenExit" : "fullscreen"} size={22} /></span>
      <span class="label">{fullscreen ? "Exit full screen" : "Full screen"}</span>
    </button>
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
  </nav>
  <ContextMenu at={contextMenu.at} items={contextMenu.items} label={contextMenu.label} onclose={contextMenu.close} />
  {#if festiveOn()}<FestiveLights snow={laptop.bool("festive_snow", true)} />{/if}
  <main>
    {#if ready && !(lock.onStart && !lock.unlocked)}
      {@render children()}
    {/if}
  </main>
</div>
{#if ready && lock.onStart && !lock.unlocked}
  <LockScreen />
{/if}
<UnlockDialog />
<SnackbarHost />

<style>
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
  @media (max-width: 760px) {
    nav {
      width: 76px;
      padding: 16px 4px 20px;
    }
    .label,
    .brand,
    .toggle {
      display: none;
    }
    nav a,
    .nav-btn {
      justify-content: center;
    }
  }
</style>
