# Android app: changes to match the laptop app

Things the laptop app does that the phone app (`ArianArsenal/Loom`, Kotlin) doesn't do yet.
Nothing here is required for backups to work both ways: the phone keeps the extra settings as they are.

## 1. Linked habits (habits that tick themselves)

**Setting** (DataStore, string): `habit_links` = JSON object, habit id → kind, e.g.
`{"12":"water","13":"skincare","14":"supplements"}`. Already carried through phone backups unchanged.

**Rules** (`src/lib/data/links.ts` on the laptop):

| Kind | The habit is ticked for a day when… | Not judged (left alone) when… |
|---|---|---|
| `water` | that day's `waterIntakeMl` ≥ `water_daily_goal` | never |
| `skincare` | every routine pinned to Home is fully done (all steps; a routine without products: its name is in `completedSkincareRoutinesJson`) | there are no pinned routines |
| `supplements` | every supplement scheduled that day (`SupplementItem.isScheduledOn`) is ticked | nothing is scheduled that day |

**When:** only right after the source changes (water add/remove, a skincare routine/step tick, a supplement
tick) — set the habit's `habit_checks` row for that day to match. Never on a timer or when opening a screen,
so a manual tick/untick of the habit sticks until the source changes again.

**Where on Android:** `TrackerRepository.editRecord` callers for water (`addWater`, `removeWater`,
`editWaterLogs`), skincare (`setSkincareRoutineDone`, `toggleSkincareStep`) and supplements
(`HabitsViewModel.perform` ToggleSupplement, Health supplement ticks) → call a new
`HabitLinks.sync(recordAfter, kinds)` that reads `habit_links` and inserts/deletes `HabitCheck`s.

**UI:** habit editor gets "Ticks itself when…" (None / Water goal reached / All skincare routines done /
All of today's supplements taken); linked habits show "🔗 auto" in Home's Habits card and Today.

**Habit editor:** the laptop's editor shows "Ticks itself when…" with Never / Water goal reached /
Skincare routines done / Supplements taken. Deleting a habit also removes its `habit_links` entry.

## 2. Calendar and Home (laptop additions)

- **Today's birthdays on Home:** the Today card shows "🎂 Sara turns 27" on someone's birthday (the
  phone only shows birthdays in Calendar).
- **Today's ring in Calendar:** today's day has a thin ring even when another day is open.

## 3. Your data (2026-12-21)

- `water_daily_goal` set to 3000 and `auto_water_goal` = false (the phone's automatic goal from body
  weight would otherwise set it back to 2310).

## 4. Laptop-only settings

The laptop keeps window/layout settings (sidebar folded, open skincare dropdowns, start with Windows,
Calendar week view, Trends period, weekly backup folder and last run) in
its own `laptop` store. They're never written into backups, so the phone never sees them.

## 5. Spaces (laptop)

- The laptop edits every block type the phone has. A type it doesn't know (from a newer phone) shows
  as "Opens on your phone for now" and is kept exactly as it is.
- The "/" menu shows the blocks in groups (Text, Layout, Media, Data, Time, More), keeps matching while
  you type several words ("/heading 2"), and closes when you click anywhere else. Phone: consider the same.
- Web links and bookmarks stay offline on the laptop: a bookmark shows the title, description and
  picture the phone saved; its title and description can be typed by hand instead of fetched.
- Audio blocks record from the microphone as .webm (Opus). Check the phone plays .webm voice notes.
- File blocks open in the file's own Windows app; PDFs preview inside the page. Media blocks take any
  file except programs and scripts (exe, bat, ps1…), up to 512 MB.
- Sketches keep the phone's canvas shape (about 1.2:1, tall about 0.7:1) so drawings don't stretch;
  stroke widths are in the phone's pixels.
- Timer and countdown: at the end the phone's chime plays and the taskbar button flashes (no Windows
  notification), also when another page is open, as long as Loom is running.
- Kanban, timeline events and the sketch are dragged with the mouse; the phone uses long-press.
- "Copy as Markdown" puts the page on the clipboard (the phone shares a file); the format is the same.
- Text blocks are saved without the phone's leading zero-width space; the phone adds it back when editing.
