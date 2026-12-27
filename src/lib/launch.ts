// How the window reacts to the `loom` command and to Windows: opening on a page, catching up on
// changes made from the terminal, and starting with Windows.
import { isMac } from "./platform";
import { goto } from "$app/navigation";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { prefsApi } from "./api";
import { versions } from "./data/live.svelte";
import { laptop, prefs } from "./prefs.svelte";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { flushAll } from "./flush";

const ROUTES: Record<string, string> = {
  home: "/", tasks: "/", health: "/health", calendar: "/calendar", diary: "/diary",
  habits: "/habits", spaces: "/spaces", settings: "/settings",
};

export async function openPage(page: string) {
  const route = ROUTES[page];
  if (!route) return;
  await goto(route);
  if (page === "tasks") {
    // Wait for Home's Tasks card, then bring it into view
    for (let i = 0; i < 50; i++) {
      const card = [...document.querySelectorAll("section.card")].find((c) => c.querySelector("h2")?.textContent === "Tasks & Deadlines");
      if (card) {
        card.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
  }
}

const TABLES = [
  "daily_records", "tasks", "task_sections", "exercises", "workout_presets", "exercise_templates", "diary_notes",
  "note_tags", "skincare_products", "skincare_routines", "food_items", "habits", "habit_checks", "fasting_sessions",
  "birthdays", "notion_spaces",
];

/** Re-read everything (e.g. after `loom add` changed the data while Loom was in the background). */
export async function refreshAll() {
  await prefs.load();
  versions.bump(...TABLES);
}

export function watchLaunches() {
  invoke<string | null>("startup_page").then((p) => {
    if (p) openPage(p);
  });
  listen<string>("loom://open", (e) => openPage(e.payload));
  // Coming back to the window: pick up changes made from the terminal. SQLite tells whether another
  // program wrote to the database, so pages re-read only when something really changed.
  const catchUp = async () => {
    if (await invoke<boolean>("db_changed_elsewhere").catch(() => true)) refreshAll();
  };
  invoke("db_changed_elsewhere").catch(() => {}); // the starting point
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") catchUp();
  });
  window.addEventListener("focus", catchUp);
  // Closing the window: edits still waiting are saved first; with "keep running in the tray" (the default)
  // Loom hides there instead of quitting, so reminders still come
  getCurrentWindow()
    .onCloseRequested(async (e) => {
      await flushAll();
      if (laptop.bool("close_to_tray", true)) {
        e.preventDefault();
        await getCurrentWindow().hide();
      }
    })
    .catch(() => {});
  // The tray's Quit: save, then quit for real; its "New task…": Home with a new task open
  listen("loom://quit", async () => {
    await flushAll();
    invoke("app_quit");
  });
  listen("loom://quick-add", async () => {
    await goto("/");
    setTimeout(() => window.dispatchEvent(new CustomEvent("loom:new")), 300);
  });
  window.addEventListener("beforeunload", () => void flushAll());
}

// ---- Start with Windows (a laptop-only setting, kept out of phone backups)

const LAPTOP = "laptop";

export async function setupAutostartOnce() {
  // Mac: Loom doesn't open at login (the user chose not to have it there)
  if (isMac || !(await invoke<boolean>("is_installed"))) return;
  const done = (await prefsApi.all(LAPTOP)).some((p) => p.key === "autostart_setup");
  if (done) return;
  try {
    await enable();
  } finally {
    await prefsApi.set("autostart_setup", "bool", "true", LAPTOP);
  }
}

export const autostart = { isEnabled, enable, disable, available: () => invoke<boolean>("is_installed") };
