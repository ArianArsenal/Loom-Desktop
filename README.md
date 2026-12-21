# Loom for computers

Loom's laptop app: the same data and features as the Android app, in a light native window.
Runs fully offline. Built with Tauri 2 (Rust core, SQLite) and Svelte.

- **Data**: `%APPDATA%\com.arian.loom` (`loom.db`, `media\`, `backups\` safety copies).
- **Phone ⇄ laptop**: export a backup ZIP on one, import it on the other (Settings ▸ Backup).
  The format is the phone's own `backup.json` + `media/`.
- **Schema**: generated from the Android app's Room schema:
  `python tools/gen_schema.py <Loom>/app/schemas/com.example.loom.data.local.AppDatabase/40.json`

## Install

Run `Loom_<version>_x64-setup.exe` (no admin needed). It installs to `%LOCALAPPDATA%\Loom`, adds the
`loom` command to your PATH, and creates Start-menu and desktop shortcuts. Uninstalling keeps your data.

## The `loom` command

| Command | |
|---|---|
| `loom` | Open Loom (or bring the open window forward) |
| `loom home\|tasks\|health\|calendar\|diary\|habits\|spaces\|settings` | Open on that page |
| `loom add "Buy milk" [--date tomorrow] [--section Uni]` | Add a task without opening the window |
| `loom water [ml]` | Log a drink, see today's total |
| `loom backup [folder]` | Save a backup ZIP (Downloads by default) |
| `loom import <zip> [--yes]` | Replace the data with a backup (safety copy first) |
| `loom help [command]` | Help |

## Develop

```
npm install
npm run tauri dev      # app with hot reload
cd src-tauri && cargo test
npm test               # unit, Rust and end-to-end tests (real app, throwaway data folder)
npm run tauri build    # installer in src-tauri/target/release/bundle/nsis
```
