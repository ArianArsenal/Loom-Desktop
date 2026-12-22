<div align="center">

# Loom for Windows

**Your day, on your computer.** Tasks, habits, health, a diary and pages for everything else,<br>
in a light window that shares its data with the Loom Android app.

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)
![Version](https://img.shields.io/badge/version-0.1.0-6B8E76)
![Offline](https://img.shields.io/badge/works-offline-555)
![Tauri](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20Svelte-24C8DB?logo=tauri&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home-light.png" alt="Home in the light theme"></td>
    <td width="50%"><img src="docs/screenshots/home-dark.png" alt="Home in the dark theme"></td>
  </tr>
</table>

- **The same Loom as on the phone.** Move a backup between them and everything carries over: tasks,
  workouts, meals, diary entries, spaces and settings.
- **Offline.** Nothing is sent anywhere; your data stays in one folder on your computer.
- **Light.** About 130 MB of memory with a page open and close to 0% CPU when idle; it gives memory back
  while minimized. Pages open in under 130 ms.
- **The `loom` command.** Add a task or log water from any terminal without opening the window.

*The screenshots use made-up demo data.*

---

## A tour

### Home
Today's plan by time of day (habits, supplements, skincare and tasks), habits with streaks, nutrition,
water and cards you pin from Spaces. Choose and order the cards with the button at the top right.

### Health
Workouts with routines, sets, a rest timer, personal records and medals; nutrition with a built-in food
database; supplements, skincare, water, sleep, body and measurements; trends and streaks over 7, 30 or
90 days.

![Health](docs/screenshots/health.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/dialog-workout.png" alt="Logging a workout"></td>
    <td width="50%"><img src="docs/screenshots/dialog-meal.png" alt="Logging a meal"></td>
  </tr>
  <tr>
    <td align="center"><sub>Logging a workout</sub></td>
    <td align="center"><sub>Logging a meal</sub></td>
  </tr>
</table>

### Calendar
A big month grid shaded by how each day went, with the day beside it: meals, supplements, workouts,
skincare, sleep and weight, editable for past days too. Month overview and upcoming birthdays below.

![Calendar](docs/screenshots/calendar.png)

### Habits and Diary
Habits by area and time of day, with streaks, week scores and 12 weeks of history; a habit can tick
itself when you finish your water, skincare or supplements. The diary keeps one entry a day with mood,
feelings, tags, photos and checklists, and shows that day's workouts, food, water and habits.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/habits.png" alt="Habits"></td>
    <td width="50%"><img src="docs/screenshots/diary.png" alt="Diary"></td>
  </tr>
</table>

### Spaces
Pages for everything else, nested inside each other. Type <kbd>/</kbd> for any of 34 block types: text and
headings, to-dos, toggles, callouts, cards, images, video, audio (record from the microphone), files and
PDFs, links, code, math and sketches; tables, databases with formulas, kanban boards, charts, progress
bars, calendars, a weekly timeline, a Pomodoro timer with ambient sounds, and countdowns. Pin a card to
Home or Health, start from a layout, copy a page as Markdown.

![Spaces](docs/screenshots/spaces.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/spaces-kanban-database.png" alt="Kanban board, database and chart blocks"></td>
    <td width="50%"><img src="docs/screenshots/spaces-timeline-timer.png" alt="Timeline and Pomodoro timer blocks"></td>
  </tr>
</table>

### Settings
Your profile, theme, date and time (including the Solar Hijri calendar and the hour a new day starts),
starting with Windows, a weekly automatic backup to a folder you choose, backups to and from the phone,
and erasing everything.

![Settings](docs/screenshots/settings.png)

---

## Install

1. Download `Loom_0.1.0_x64-setup.exe` from the [latest release](../../releases/latest).
2. Run it. It installs for your user only (no admin) and adds Start-menu and desktop shortcuts and the
   `loom` command.
3. To bring your phone's data over: on the phone, **Settings ▸ Export data**; on the computer,
   **Settings ▸ Backup & restore ▸ Import data** and pick the ZIP.

To update, run a newer setup over the old one. Uninstalling keeps your data.

## The `loom` command

![The loom command](docs/screenshots/loom-command.png)

| Command | |
|---|---|
| `loom` | Open Loom (or bring the open window forward) |
| `loom home\|tasks\|health\|calendar\|diary\|habits\|spaces\|settings` | Open on that page |
| `loom -f` | Open full screen |
| `loom add "Buy milk" [--date tomorrow] [--section Uni]` | Add a task without opening the window |
| `loom water [ml]` | Log a drink, see today's total |
| `loom backup [folder]` | Save a backup ZIP (Downloads by default) |
| `loom import <zip> [--yes]` | Replace the data with a backup (safety copy first) |
| `loom help [command]` | Help |

## Your data

| | |
|---|---|
| Folder | `%APPDATA%\com.arian.loom`: `loom.db`, `media\` (photos and files), `backups\` (safety copies) |
| Backups | The phone's own format: a ZIP with `backup.json` and `media/`. Before an import or an erase, Loom saves a safety copy and keeps the last five. |
| Schema | Generated from the Android app's Room schema (v40): `python tools/gen_schema.py <Loom>/app/schemas/com.example.loom.data.local.AppDatabase/40.json` |

## Develop

Built with [Tauri 2](https://tauri.app): a Rust core (SQLite through rusqlite, ZIP backups) and a Svelte 5
interface that ports the Android app's Kotlin logic.

```
npm install
npm run tauri dev      # app with hot reload
cd src-tauri && cargo test
npm test               # unit, Rust and end-to-end tests (real app, throwaway data folder)
npm run tauri build    # installer in src-tauri/target/release/bundle/nsis
```

The README pictures come from made-up demo data:
`npx wdio run e2e/wdio.conf.ts --spec e2e/readme/readme.e2e.ts` saves them to `docs/screenshots/`.

## Credits and licence

Loom is released under the [MIT licence](LICENSE), including its ambient sounds and the Persian food
database, which were made for Loom.

The hand-drawn space icons come from [Doodle icons](https://khushmeen.gumroad.com/l/doodleicons) by
Khushmeen, which is free for personal and commercial use with no attribution required. Thank you! They
keep their own terms and aren't covered by Loom's MIT licence.
