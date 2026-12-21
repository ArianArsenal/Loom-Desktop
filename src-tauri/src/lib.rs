mod backup;
mod db;

use rusqlite::Connection;
use serde_json::{Map, Value};
use std::{path::PathBuf, sync::Mutex};
use tauri::{Manager, State};

/// Everything lives in %APPDATA%\com.arian.loom: loom.db, media\, backups\ (safety copies).
struct App {
    db: Mutex<Connection>,
    media_dir: PathBuf,
    backups_dir: PathBuf,
}

type Res<T> = Result<T, String>;

fn lock(app: &App) -> std::sync::MutexGuard<'_, Connection> {
    app.db.lock().unwrap_or_else(|p| p.into_inner())
}

#[tauri::command]
fn db_list(app: State<App>, table: String, query: Option<db::Query>) -> Res<Vec<Value>> {
    db::list(&lock(&app), &table, &query.unwrap_or_default())
}

#[tauri::command]
fn db_upsert(app: State<App>, table: String, row: Map<String, Value>) -> Res<Value> {
    db::upsert(&lock(&app), &table, &row)
}

/// Several writes in one transaction (all or nothing); returns the stored rows.
#[tauri::command]
fn db_upsert_many(app: State<App>, table: String, rows: Vec<Map<String, Value>>) -> Res<Vec<Value>> {
    let mut conn = lock(&app);
    let tx = conn.transaction().map_err(db::e)?;
    let out = rows.iter().map(|r| db::upsert(&tx, &table, r)).collect::<Res<Vec<_>>>()?;
    tx.commit().map_err(db::e)?;
    Ok(out)
}

#[tauri::command]
fn db_delete(app: State<App>, table: String, eq: Map<String, Value>) -> Res<usize> {
    db::delete(&lock(&app), &table, &eq)
}

#[tauri::command]
fn foods_search(app: State<App>, text: String, limit: Option<i64>) -> Res<Vec<Value>> {
    db::search_foods(&lock(&app), &text, limit.unwrap_or(30))
}

#[tauri::command]
fn prefs_all(app: State<App>, store: String) -> Res<Vec<Value>> {
    db::prefs(&lock(&app), &store)
}

/// value = null removes the setting
#[tauri::command]
fn pref_set(app: State<App>, store: String, key: String, kind: String, value: Option<String>) -> Res<()> {
    db::set_pref(&lock(&app), &store, &key, &kind, value.as_deref())
}

#[tauri::command]
fn space_blocks_get(app: State<App>, space_id: String) -> Res<Value> {
    db::space_blocks(&lock(&app), &space_id)
}

#[tauri::command]
fn space_blocks_set(app: State<App>, space_id: String, blocks: Value) -> Res<()> {
    db::set_space_blocks(&lock(&app), &space_id, &blocks)
}

#[tauri::command]
fn backup_export(app: State<App>, path: String) -> Res<()> {
    backup::export_zip(&lock(&app), &app.media_dir, &PathBuf::from(path))
}

/// Writes a safety copy of the current data first, then replaces everything with the backup.
#[tauri::command]
fn backup_import(app: State<App>, path: String) -> Res<String> {
    let mut conn = lock(&app);
    backup::write_safety_copy(&conn, &app.media_dir, &app.backups_dir, "pre-import")
        .map_err(|err| format!("Couldn't save a safety copy, nothing was changed: {err}"))?;
    let r = backup::import(&mut conn, &app.media_dir, &PathBuf::from(path))?;
    Ok(format!("Imported {} items and {} media files", r.rows, r.media))
}

/// Where a phone media url (file:///…/files/media_x) lives on this computer, or None.
#[tauri::command]
fn media_path(app: State<App>, url: String) -> Option<String> {
    let name = url.rsplit(['/', '\\']).next()?;
    let p = app.media_dir.join(name);
    (name.starts_with("media_") && p.is_file()).then(|| p.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db"))?;
            app.manage(App { db: Mutex::new(conn), media_dir: dir.join("media"), backups_dir: dir.join("backups") });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_list,
            db_upsert,
            db_upsert_many,
            db_delete,
            foods_search,
            prefs_all,
            pref_set,
            space_blocks_get,
            space_blocks_set,
            backup_export,
            backup_import,
            media_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running Loom");
}
