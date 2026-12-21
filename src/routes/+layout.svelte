<script lang="ts">
  // Laptop shell: a left sidebar instead of the phone's bottom bar; each screen scrolls on its own.
  import "../app.css";
  import { page } from "$app/state";
  import { invoke } from "@tauri-apps/api/core";
  import { versions } from "$lib/data/live.svelte";
  import { prefs } from "$lib/prefs.svelte";
  import { clock } from "$lib/dates.svelte";
  import { applyTheme } from "$lib/theme";
  import { setupAutostartOnce, watchLaunches } from "$lib/launch";
  import Icon, { type IconName } from "$lib/ui/Icon.svelte";
  import SnackbarHost from "$lib/ui/SnackbarHost.svelte";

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
    if (on) (window as any).__loom = { clock, prefs, versions };
  });
  prefs.load().then(() => {
    clock.start();
    ready = true;
    watchLaunches();
    setupAutostartOnce();
  });

  // Re-colour when any theme setting changes
  $effect(() => {
    prefs.str("app_theme");
    prefs.int("accent_color");
    prefs.bool("amoled_black");
    applyTheme();
  });

  const active = (href: string) => (href === "/" ? page.url.pathname === "/" : page.url.pathname.startsWith(href));
</script>

<div class="shell">
  <nav aria-label="Main">
    <div class="brand">Loom</div>
    {#each nav as item}
      <a href={item.href} class={{ active: active(item.href) }} aria-current={active(item.href) ? "page" : undefined}>
        <span class="pill"><Icon name={item.icon} size={22} /></span>
        <span>{item.label}</span>
      </a>
    {/each}
    <div class="spacer"></div>
    <a href="/settings" class={{ active: active("/settings") }} aria-current={active("/settings") ? "page" : undefined}>
      <span class="pill"><Icon name="settings" size={22} /></span>
      <span>Settings</span>
    </a>
  </nav>
  <main>
    {#if ready}
      {@render children()}
    {/if}
  </main>
</div>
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
    padding: 20px 12px;
    background: var(--surface-container-low);
  }
  .brand {
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--primary);
    padding: 0 12px 16px;
  }
  nav a {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 8px;
    border-radius: 16px;
    color: var(--on-surface-variant);
    text-decoration: none;
    font-weight: 500;
  }
  .pill {
    display: grid;
    place-items: center;
    width: 52px;
    height: 32px;
    border-radius: 16px;
  }
  nav a:hover .pill {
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
  /* Narrow windows: icons only */
  @media (max-width: 760px) {
    nav {
      width: 76px;
      padding: 16px 4px;
    }
    nav a span:last-child,
    .brand {
      display: none;
    }
    nav a {
      justify-content: center;
    }
  }
</style>
