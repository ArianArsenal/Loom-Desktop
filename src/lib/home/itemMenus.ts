// Right-click menus for Home's rows (habits, supplements, skincare, tasks) that edit or delete things
// owned by another page or dialog.
import { goto } from "$app/navigation";
import { saveHabit, type Habit } from "../data/habits";
import type { MenuItem } from "../ui/rightClick.svelte";
import { snackbar } from "../ui/snackbar.svelte";
import { home } from "./homeData.svelte";

/** Edit and Delete open on the Habits page (its editor, and its "Delete habit?" question). */
export function habitItems(h: Habit, done: boolean, toggle: () => void): MenuItem[] {
  return [
    { label: done ? "Mark not done" : "Mark done", run: toggle },
    { label: "Edit", run: () => goto(`/habits?edit=${h.id}`) },
    {
      label: "Archive",
      run: async () => {
        await saveHabit({ ...h, archived: true }, home.habits);
        snackbar.undo(`“${h.name}” archived`, () => saveHabit({ ...h, archived: false }, home.habits));
      },
    },
    { label: "Delete…", danger: true, run: () => goto(`/habits?delete=${h.id}`) },
  ];
}
