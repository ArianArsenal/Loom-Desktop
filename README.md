# Loom for computers

Loom's laptop app: the same data and features as the Android app, in a light native window.
Runs fully offline. Built with Tauri 2 (Rust core, SQLite) and Svelte.

- **Data**: `%APPDATA%\com.arian.loom` (`loom.db`, `media\`, `backups\` safety copies).
- **Phone ⇄ laptop**: export a backup ZIP on one, import it on the other (Settings ▸ Backup).
  The format is the phone's own `backup.json` + `media/`.
- **Schema**: generated from the Android app's Room schema:
  `python tools/gen_schema.py <Loom>/app/schemas/com.example.loom.data.local.AppDatabase/40.json`

## Develop

```
npm install
npm run tauri dev      # app with hot reload
cd src-tauri && cargo test
npm run tauri build    # installer in src-tauri/target/release/bundle
```
