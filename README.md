<div align="center">

# Loom for Windows and Mac

**Your day, on your computer.** Tasks, habits, health, a diary and pages for everything else,<br>
in a light window that shares its data with the Loom Android app.

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-13%2B-000000?logo=apple&logoColor=white)
![Version](https://img.shields.io/badge/version-0.5.4-6B8E76)
![Offline](https://img.shields.io/badge/works-offline-555)
![Tauri](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20Svelte-24C8DB?logo=tauri&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

<br>

[![Download for Windows](https://img.shields.io/badge/Download_for-Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/ArianArsenal/Loom-Desktop/releases/latest/download/Loom-Windows-setup.exe)
&nbsp;
[![Download for Mac](https://img.shields.io/badge/Download_for-Mac-000000?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/ArianArsenal/Loom-Desktop/releases/latest/download/Loom-Mac.dmg)

<sub>Windows 10 or 11 · macOS 13 or newer (Apple Silicon or Intel) · [all releases](https://github.com/ArianArsenal/Loom-Desktop/releases) · [how to install](#install)</sub>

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
- **Windows and Mac.** One universal Mac app runs on Apple Silicon and Intel.

*The screenshots use made-up demo data.*

---

## A tour

### Home
Today's plan by time of day (habits, supplements, skincare and tasks), habits with streaks, nutrition,
water and cards you pin from Spaces. Choose and order the cards with the button at the top right.

### Health
Workouts with routines, sets, a rest timer, personal records and medals; nutrition with built-in Persian
and English food databases (pick All, English or فارسی); supplements, skincare, water, sleep, body and measurements; trends and streaks over 7, 30 or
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
itself when you finish your water, skincare or supplements. Its icon can be any emoji, a hand-drawn doodle
or one of 7,000+ icons, in any colour, all searchable. The diary keeps one entry a day with mood,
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
Home or Health, start from a layout, copy a page as Markdown, paste a screenshot straight in. Spaces have
their own tags (rename, recolour, delete), the list can be grouped by tag with folding groups, and a space
can be hidden from the list while still showing where it's linked. A space's icon, like a callout's, can be
any emoji, doodle or icon in any colour.

Everywhere in Loom, right-click (or press and hold) an item to edit or delete it.

![Spaces](docs/screenshots/spaces.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/spaces-kanban-database.png" alt="Kanban board, database and chart blocks"></td>
    <td width="50%"><img src="docs/screenshots/spaces-timeline-timer.png" alt="Timeline and Pomodoro timer blocks"></td>
  </tr>
</table>

### Settings
Your profile, theme (with a festive Christmas look: twinkling lights, snow and a cozy corner on Home),
date and time (including the Solar Hijri calendar and the hour a new day starts),
starting with Windows, a weekly automatic backup to a folder you choose, backups to and from the phone,
and erasing everything. Settings ▸ Updates shows what's new in each version.

![Settings](docs/screenshots/settings.png)

---

## Install

Use the buttons at the top, or pick a file from the [latest release](../../releases/latest).

### Windows 10 or 11
1. Download **Loom-Windows-setup.exe** and run it.
2. Windows may say **"Windows protected your PC"**, because the app isn't signed with a paid certificate.
   Click **More info ▸ Run anyway**.
3. It installs for your user only (no admin) and adds Start-menu and desktop shortcuts and the `loom`
   command. Loom then starts with Windows, minimized; turn that off in **Settings ▸ Startup**.

To update, run a newer setup over the old one. To uninstall: **Settings ▸ Apps ▸ Installed apps ▸ Loom**.

### Mac (macOS 13 Ventura or newer, Apple Silicon or Intel)
1. Download **Loom-Mac.dmg**, open it and drag **Loom** into **Applications**.
2. Loom isn't signed with a paid Apple Developer account, so macOS blocks it the first time (often saying
   it's "damaged"; it isn't). Open **Terminal** and run once:
   ```
   xattr -dr com.apple.quarantine /Applications/Loom.app
   ```
   Then open Loom from Applications as usual. (On some Macs, **System Settings ▸ Privacy & Security ▸
   Open Anyway** works too, right after the first blocked attempt.)
3. For the `loom` command: **Settings ▸ Terminal ▸ Install** (asks for your Mac password once).

To update, drag a newer Loom into Applications and replace the old one. To uninstall, move Loom to the Bin.

### Help, it won't open

**Windows: "Windows protected your PC".** Windows shows this for apps without a paid code-signing
certificate. Click **More info ▸ Run anyway**. If the download itself is blocked, open **Downloads** in
your browser and choose **Keep**.

**Mac: "Loom is damaged and can't be opened" or "Apple could not verify Loom".** The app isn't damaged:
macOS says this about apps that aren't signed with a paid Apple Developer account. With Loom in
Applications, open **Terminal** and run:
```
xattr -dr com.apple.quarantine /Applications/Loom.app
```
then open Loom again. If Terminal says "No such file", drag Loom from the `.dmg` window into
**Applications** first.

**Mac: "You can't use this version of the application Loom with this version of macOS".** Loom needs
macOS 13 (Ventura) or newer; check under  ▸ About This Mac.

### Bring your phone's data over
On the phone, **Settings ▸ Export data**; on the computer, **Settings ▸ Backup & restore ▸ Import data**
and pick the ZIP. Uninstalling Loom keeps your data.

### Sync with your phone over Wi-Fi
**Settings ▸ Sync with your phone** on the computer, **Settings ▸ Laptop ▸ Sync with laptop** on the
phone (needs the phone app with sync). The first time, type the 6-digit code the computer shows; after
that, press Sync on both. New things, edits and deletions go both ways; if the same thing changed on
both, the computer asks which to keep. It runs only over your local network (or the phone's hotspot),
encrypted, and only while the Sync window is open. Settings and goals stay on each device.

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
| Folder | Windows: `%APPDATA%\com.arian.loom` · Mac: `~/Library/Application Support/com.arian.loom`. It holds `loom.db`, `media` (photos and files) and `backups` (safety copies). |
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
npm run tauri build    # Windows installer in src-tauri/target/release/bundle/nsis
npm run tauri build -- --target universal-apple-darwin   # on a Mac: the universal .dmg
```

GitHub builds both on every version tag (`.github/workflows/release.yml`): push `vX.Y.Z` and the
Windows installer and Mac app are attached to that release. The end-to-end tests run on Windows only
(Tauri's WebDriver doesn't support macOS yet).

The README pictures come from made-up demo data:
`npx wdio run e2e/wdio.conf.ts --spec e2e/readme/readme.e2e.ts` saves them to `docs/screenshots/`.

## Credits and licence

Loom is released under the [MIT licence](LICENSE), including its ambient sounds and the Persian food
database, which were made for Loom.

The hand-drawn space icons come from [Doodle icons](https://khushmeen.gumroad.com/l/doodleicons) by
Khushmeen, which is free for personal and commercial use with no attribution required. Thank you! They
keep their own terms and aren't covered by Loom's MIT licence. The block icons in Spaces' menus are from
[Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache 2.0); the whole pack is
offered for habit, space and callout icons. The English food database is built from the USDA's
[FoodData Central](https://fdc.nal.usda.gov/) survey foods (FNDDS, public domain), and emoji names come
from Unicode's emoji data.
