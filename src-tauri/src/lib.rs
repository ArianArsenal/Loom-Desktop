mod autobackup;
pub mod backup;
pub mod cli;
pub mod db;
pub mod merge;
pub mod paths;
pub mod quick;
pub mod space_index;
pub mod starter;
pub mod sync;

use rusqlite::Connection;
use serde_json::{Map, Value};
use std::{path::PathBuf, sync::Mutex};
use tauri::{Emitter, Manager, State};

/// Everything lives in %APPDATA%\com.arian.loom: loom.db, media\, backups\ (safety copies).
struct App {
    db: Mutex<Connection>,
    media_dir: PathBuf,
    backups_dir: PathBuf,
    /// Links, pinned cards and search text of every space (see space_index.rs)
    spaces: space_index::Index,
    /// SQLite's data_version when the window last asked (it moves when another program, like the
    /// `loom` command, changed the database)
    seen_version: std::sync::atomic::AtomicI64,
}

type Res<T> = Result<T, String>;

fn lock(app: &App) -> std::sync::MutexGuard<'_, Connection> {
    app.db.lock().unwrap_or_else(|p| p.into_inner())
}

#[tauri::command]
fn db_list(app: State<App>, table: String, query: Option<db::Query>) -> Res<Vec<Value>> {
    db::list(&lock(&app), &table, &query.unwrap_or_default())
}

/// True when another program (the `loom` command, a second copy of the data's user) changed the
/// database since the last call: coming back to the window re-reads everything only then.
#[tauri::command]
fn db_changed_elsewhere(app: State<App>) -> Res<bool> {
    let v: i64 = lock(&app).query_row("PRAGMA data_version", [], |r| r.get(0)).map_err(db::e)?;
    Ok(app.seen_version.swap(v, std::sync::atomic::Ordering::Relaxed) != v)
}

#[tauri::command]
fn db_count(app: State<App>, table: String, query: Option<db::Query>) -> Res<i64> {
    db::count(&lock(&app), &table, &query.unwrap_or_default())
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
fn foods_search(app: State<App>, text: String, limit: Option<i64>, lang: Option<String>) -> Res<Vec<Value>> {
    db::search_foods(&lock(&app), &text, limit.unwrap_or(30), lang.as_deref().unwrap_or("all"))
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

/// A space's links to other spaces and its cards pinned to Home or Health (only spaces that have any)
#[derive(serde::Serialize)]
struct SpaceInfo {
    id: String,
    links: Vec<String>,
    pins: Vec<Value>,
}

/// What the Spaces list, Home and Health need from every space, without sending every block tree.
#[tauri::command]
async fn spaces_index(app: tauri::AppHandle) -> Res<Vec<SpaceInfo>> {
    in_background(app, |a| {
        let rows = space_index::rows(&lock(a))?;
        Ok(a.spaces.with(rows, |m| {
            m.iter()
                .filter(|(_, (_, s))| !s.links.is_empty() || !s.pins.is_empty())
                .map(|(id, (_, s))| SpaceInfo { id: id.clone(), links: s.links.clone(), pins: s.pins.clone() })
                .collect()
        }))
    })
    .await
}

/// Ids of the spaces whose text (inside their blocks) holds the search words.
#[tauri::command]
async fn spaces_search(app: tauri::AppHandle, text: String) -> Res<Vec<String>> {
    in_background(app, move |a| {
        // Every word, in any order ("lorem ipsum 59" finds "… space 59 lorem ipsum …")
        let words: Vec<String> = space_index::fold(text.trim()).split_whitespace().map(String::from).collect();
        let rows = space_index::rows(&lock(a))?;
        Ok(a.spaces.with(rows, |m| {
            m.iter().filter(|(_, (_, s))| !words.is_empty() && words.iter().all(|w| s.text.contains(w.as_str()))).map(|(id, _)| id.clone()).collect()
        }))
    })
    .await
}

/// One search over everything (Ctrl+K): spaces (titles and text), diary entries, tasks, habits and
/// foods. Private spaces and entries are left out. Each hit: kind, id, title and a detail line.
#[tauri::command]
async fn search_all(app: tauri::AppHandle, text: String) -> Res<Vec<Value>> {
    in_background(app, move |a| {
        let q = space_index::fold(text.trim());
        if q.chars().count() < 2 {
            return Ok(vec![]);
        }
        let words: Vec<String> = q.split_whitespace().map(String::from).collect();
        let has = |hay: &str| {
            let h = space_index::fold(hay);
            words.iter().all(|w| h.contains(w.as_str()))
        };
        let mut out = vec![];
        let conn = lock(a);
        let all = db::Query::default();
        let spaces = db::list(&conn, "notion_spaces", &all)?;
        let rows = space_index::rows(&conn)?;
        let diary = db::list(&conn, "diary_notes", &db::Query { columns: ["id", "dateId", "title", "content", "blocksJson", "isPrivate"].map(String::from).to_vec(), ..Default::default() })?;
        let tasks = db::list(&conn, "tasks", &db::Query { columns: ["id", "title", "description", "targetDate", "isCompleted"].map(String::from).to_vec(), ..Default::default() })?;
        let habits = db::list(&conn, "habits", &all)?;
        let foods = db::search_foods(&conn, &text, 5, "all")?;
        drop(conn);
        let inside: std::collections::HashSet<String> =
            a.spaces.with(rows, |m| m.iter().filter(|(_, (_, s))| words.iter().all(|w| s.text.contains(w.as_str()))).map(|(id, _)| id.clone()).collect());
        let s = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
        for sp in spaces.iter().filter(|x| x["isDeleted"] != Value::Bool(true)) {
            let id = s(sp, "id");
            let private = sp["isPrivate"] == Value::Bool(true);
            if has(&s(sp, "title")) || (!private && inside.contains(&id)) {
                out.push(serde_json::json!({ "kind": "space", "id": id, "title": s(sp, "title"), "detail": if has(&s(sp, "title")) { "Space" } else { "Space · in its text" } }));
            }
        }
        for n in diary.iter().filter(|x| x["isPrivate"] != Value::Bool(true)) {
            let body = format!("{} {} {}", s(n, "title"), s(n, "content"), s(n, "blocksJson"));
            if has(&body) {
                out.push(serde_json::json!({ "kind": "diary", "id": n["id"], "date": s(n, "dateId"), "title": if s(n, "title").is_empty() { s(n, "dateId") } else { s(n, "title") }, "detail": format!("Journal · {}", s(n, "dateId")) }));
            }
        }
        for t in &tasks {
            if has(&format!("{} {}", s(t, "title"), s(t, "description"))) {
                let done = t["isCompleted"] == Value::Bool(true);
                out.push(serde_json::json!({ "kind": "task", "id": t["id"], "title": s(t, "title"), "detail": format!("Task{}{}", if done { " · done" } else { "" }, if s(t, "targetDate").is_empty() { String::new() } else { format!(" · {}", s(t, "targetDate")) }) }));
            }
        }
        for h in habits.iter().filter(|x| x["archived"] != Value::Bool(true)) {
            if has(&s(h, "name")) {
                out.push(serde_json::json!({ "kind": "habit", "id": h["id"], "title": s(h, "name"), "detail": "Habit" }));
            }
        }
        for f in foods {
            out.push(serde_json::json!({ "kind": "food", "id": f["id"], "title": s(&f, "name"), "detail": format!("Food · {} kcal · {}", f["calories"], s(&f, "servingUnit")) }));
        }
        out.truncate(60);
        Ok(out)
    })
    .await
}

#[tauri::command]
fn space_blocks_set(app: State<App>, space_id: String, blocks: Value) -> Res<()> {
    db::set_space_blocks(&lock(&app), &space_id, &blocks)
}

/// Runs slow work (backups, imports, big files) away from the window's own thread, so Loom keeps
/// drawing and answering while it runs. The database is only taken for the parts that need it.
async fn in_background<T: Send + 'static>(app: tauri::AppHandle, f: impl FnOnce(&App) -> Res<T> + Send + 'static) -> Res<T> {
    tauri::async_runtime::spawn_blocking(move || f(&app.state::<App>())).await.map_err(db::e)?
}

#[tauri::command]
async fn backup_export(app: tauri::AppHandle, path: String) -> Res<()> {
    in_background(app, move |a| {
        let json = backup::build_json(&lock(a))?;
        backup::write_zip(&json, Some(&a.media_dir), &PathBuf::from(path))
    })
    .await
}

/// A safety copy of the data as it is now (the database is held only while it's read).
fn safety_copy(a: &App, label: &str, what: &str) -> Res<()> {
    let json = backup::build_json(&lock(a))?;
    backup::write_safety(&json, &a.media_dir, &a.backups_dir, label).map_err(|err| format!("Couldn't save a safety copy, nothing was {what}: {err}"))
}

/// Writes a safety copy of the current data first, then replaces everything with the backup.
#[tauri::command]
async fn backup_import(app: tauri::AppHandle, path: String) -> Res<String> {
    in_background(app, move |a| {
        let b = backup::read_backup(&PathBuf::from(path))?;
        safety_copy(a, "pre-import", "changed")?;
        let media = backup::write_media(&a.media_dir, &b)?;
        let mut conn = lock(a);
        let rows = backup::apply_backup(&mut conn, &b.root)?;
        // As the phone: lists the backup left empty get their starter data
        starter::seed(&mut conn)?;
        Ok(format!("Imported {rows} items and {media} media files"))
    })
    .await
}

/// What a backup holds and what's here already, per area (for "Add to my data").
#[tauri::command]
async fn backup_preview(app: tauri::AppHandle, path: String) -> Res<Vec<merge::AreaCount>> {
    in_background(app, move |a| merge::preview(&lock(a), &PathBuf::from(path))).await
}

/// Imports a backup on top of the data here: per area "both", "mine" or "theirs".
#[tauri::command]
async fn backup_merge(app: tauri::AppHandle, path: String, choices: std::collections::HashMap<String, String>) -> Res<merge::MergeResult> {
    in_background(app, move |a| {
        let b = backup::read_backup(&PathBuf::from(path))?;
        safety_copy(a, "pre-import", "changed")?;
        let mut conn = lock(a);
        let r = merge::merge_backup(&mut conn, &a.media_dir, b, &choices)?;
        starter::seed(&mut conn)?;
        Ok(r)
    })
    .await
}

/// Weekly backup, right now (also used when it's switched on). Returns where the ZIP went.
#[tauri::command]
async fn auto_backup_now(app: tauri::AppHandle) -> Res<String> {
    if is_test_app() && !test_mode() {
        return Err(format!("Weekly backups are off in {}", test_app_name()));
    }
    in_background(app, move |a| autobackup::run_with(|| lock(a), &a.media_dir).map(|p| p.to_string_lossy().into_owned())).await
}

/// The safety copies Loom keeps (newest first), for "Restore a safety copy…" and Undo after Erase all.
#[tauri::command]
fn safety_copies(app: State<App>) -> Vec<serde_json::Value> {
    backup::safety_copies(&app.backups_dir)
        .into_iter()
        .map(|(path, kind, millis)| serde_json::json!({ "path": path, "kind": kind, "millis": millis as u64 }))
        .collect()
}

/// Erases everything after saving a safety copy (nothing is erased if that fails).
#[tauri::command]
async fn erase_all(app: tauri::AppHandle) -> Res<String> {
    in_background(app, move |a| {
        safety_copy(a, "pre-erase", "erased")?;
        let mut conn = lock(a);
        backup::erase_all(&mut conn, &a.media_dir)?;
        starter::seed(&mut conn)?;
        db::checkpoint(&conn);
        Ok(a.backups_dir.to_string_lossy().into_owned())
    })
    .await
}

// ---------------------------------------------------------------- sync with the phone

#[derive(Clone)]
struct SyncHost(tauri::AppHandle);

impl sync::net::Host for SyncHost {
    fn with_db<R>(&self, f: impl FnOnce(&mut Connection) -> R) -> R {
        let app = self.0.state::<App>();
        let mut conn = lock(&app);
        f(&mut conn)
    }
    fn media_dir(&self) -> PathBuf {
        self.0.state::<App>().media_dir.clone()
    }
    fn backups_dir(&self) -> PathBuf {
        self.0.state::<App>().backups_dir.clone()
    }
    fn show(&self, status: &sync::net::Status) {
        let _ = self.0.emit("loom://sync", status);
    }
}

/// Paired phone and last sync (Settings ▸ Sync)
#[tauri::command]
fn sync_info(app: tauri::AppHandle, hub: State<sync::net::Hub>) -> sync::net::Status {
    hub.info(&SyncHost(app))
}

/// Opens the Sync window's listener (and the mDNS announcement) for a few minutes
/// Loom Test Features (built with another identity): no phone sync, no weekly backups into real folders
fn is_test_app() -> bool {
    paths::IDENTIFIER != "com.arian.loom"
}

/// The side copy's name for messages and the tray (Loom Fresh or Loom Test Features)
fn test_app_name() -> &'static str {
    if paths::IDENTIFIER == "com.arian.loom.fresh" { "Loom Fresh" } else { "Loom Test Features" }
}

#[tauri::command]
fn sync_open(app: tauri::AppHandle, hub: State<sync::net::Hub>) -> Res<sync::net::Status> {
    if is_test_app() && !test_mode() {
        return Err(format!("Sync is off in {}", test_app_name()));
    }
    // Tests run without announcing on the network (a device test can still announce from a copy of the data)
    let announce = std::env::var_os("LOOM_NO_MDNS").is_none();
    // The same port as last time when it's free, so an address typed on the phone keeps working
    let state = app.state::<App>();
    let last: u16 = state.db.lock().ok().and_then(|c| c.query_row("SELECT value FROM prefs WHERE store = 'laptop' AND key = 'sync_port'", [], |r| r.get::<_, String>(0)).ok()).and_then(|v| v.parse().ok()).unwrap_or(0);
    let status = match hub.open(SyncHost(app.clone()), last, announce) {
        Ok(s) => s,
        Err(_) if last != 0 => hub.open(SyncHost(app.clone()), 0, announce)?,
        Err(err) => return Err(err),
    };
    let _ = db::set_pref(&lock(&state), "laptop", "sync_port", "int", Some(&status.port.to_string()));
    Ok(status)
}

#[tauri::command]
fn sync_close(hub: State<sync::net::Hub>) {
    hub.close()
}

/// The user's picks on the conflict screen: conflict id -> "phone" | "laptop" | "both"
#[tauri::command]
fn sync_choose(hub: State<sync::net::Hub>, choices: std::collections::HashMap<usize, String>) -> Res<()> {
    hub.choose(choices)
}

#[tauri::command]
fn sync_unpair(app: tauri::AppHandle, hub: State<sync::net::Hub>) -> Res<()> {
    hub.unpair(&SyncHost(app))
}

/// Tests only: a stand-in phone (in this app) syncs with the open Sync window
#[tauri::command]
async fn test_fake_phone(port: u16, code: Option<String>, pairing: Option<(String, String)>, data: Map<String, Value>) -> Res<Value> {
    if !test_mode() {
        return Err("only in tests".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let pairing = pairing.map(|(id, key)| sync::net::fake_phone::Pairing { id, key: sync::crypto::unhex(&key).unwrap_or_default() });
        let (p, out) = sync::net::fake_phone::run(&format!("127.0.0.1:{port}"), code.as_deref(), pairing.as_ref(), &data, "test-phone", &[])?;
        Ok(serde_json::json!({"pairing": [p.id, sync::crypto::hex(&p.key)], "data": out.data, "summary": out.summary}))
    })
    .await
    .map_err(db::e)?
}

/// Where Loom keeps its data on this computer (Settings ▸ About).
#[tauri::command]
fn data_folder() -> String {
    paths::data_dir().to_string_lossy().into_owned()
}

/// Opens Loom's data folder in Explorer (Finder on a Mac), Settings ▸ About.
#[tauri::command]
fn open_data_folder() -> Res<()> {
    let dir = paths::data_dir();
    #[cfg(windows)]
    let opener = "explorer";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(not(any(windows, target_os = "macos")))]
    let opener = "xdg-open";
    std::process::Command::new(opener).arg(dir).spawn().map(|_| ()).map_err(db::e)
}

/// Where a phone media url (file:///…/files/media_x) lives on this computer, or None.
#[tauri::command]
fn media_path(app: State<App>, url: String) -> Option<String> {
    let name = url.rsplit(['/', '\\']).next()?;
    let p = app.media_dir.join(name);
    (name.starts_with("media_") && p.is_file()).then(|| p.to_string_lossy().into_owned())
}

/// Image types a diary photo can be.
const IMAGE_EXTS: &[&str] = &["jpg", "jpeg", "png", "gif", "webp", "bmp"];

/// What each kind of media block accepts.
fn allowed(kind: &str) -> &'static [&'static str] {
    match kind {
        "image" => IMAGE_EXTS,
        "video" => &["mp4", "webm", "mov", "m4v", "mkv", "3gp"],
        "audio" => &["mp3", "m4a", "aac", "wav", "ogg", "oga", "opus", "webm", "flac", "3gp", "amr"],
        // Any file: everything but programs and scripts
        _ => &[],
    }
}
const BLOCKED_EXTS: &[&str] = &["exe", "bat", "cmd", "com", "msi", "ps1", "vbs", "js", "scr", "lnk", "dll"];

/// Stores image bytes as a new media file and returns its url in the phone's form
/// (`file:///data/user/0/com.example.loom/files/media_…`), which the phone re-points at its own folder
/// when it imports a backup.
fn store_media(dir: &std::path::Path, bytes: &[u8], ext: &str) -> Res<String> {
    store_kind(dir, bytes, ext, "image")
}

fn store_kind(dir: &std::path::Path, bytes: &[u8], ext: &str, kind: &str) -> Res<String> {
    let ext: String = ext.trim_start_matches('.').to_ascii_lowercase().chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect();
    let ok = allowed(kind);
    if (!ok.is_empty() && !ok.contains(&ext.as_str())) || BLOCKED_EXTS.contains(&ext.as_str()) {
        return Err(match kind {
            "image" => "Pick a photo (jpg, png, gif, webp or bmp)".into(),
            "video" => "Pick a video (mp4, webm or mov)".into(),
            "audio" => "Pick an audio file (mp3, m4a, wav, ogg…)".into(),
            _ => "That kind of file can't be attached".into(),
        });
    }
    std::fs::create_dir_all(dir).map_err(db::e)?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(db::e)?.as_nanos();
    let name = if ext.is_empty() { format!("media_{stamp}") } else { format!("media_{stamp}.{ext}") };
    std::fs::write(dir.join(&name), bytes).map_err(db::e)?;
    Ok(format!("file:///data/user/0/com.example.loom/files/{name}"))
}

/// Copies a picked image file into Loom's media folder.
#[tauri::command]
async fn media_add(app: tauri::AppHandle, path: String) -> Res<String> {
    in_background(app, move |a| {
        let src = PathBuf::from(&path);
        let ext = src.extension().and_then(|x| x.to_str()).unwrap_or_default().to_string();
        let bytes = std::fs::read(&src).map_err(db::e)?;
        store_media(&a.media_dir, &bytes, &ext)
    })
    .await
}

/// Copies any picked media (kind: image | video | audio | file) into Loom's media folder.
/// Returns the url and the file's own name (shown on file blocks).
#[tauri::command]
async fn media_add_kind(app: tauri::AppHandle, path: String, kind: String) -> Res<(String, String)> {
    in_background(app, move |a| {
        let src = PathBuf::from(&path);
        let ext = src.extension().and_then(|x| x.to_str()).unwrap_or_default().to_string();
        if std::fs::metadata(&src).map_err(db::e)?.len() > 512 * 1024 * 1024 {
            return Err("That file is over 512 MB".into());
        }
        let bytes = std::fs::read(&src).map_err(db::e)?;
        let name = src.file_name().and_then(|n| n.to_str()).unwrap_or("File").to_string();
        Ok((store_kind(&a.media_dir, &bytes, &ext, &kind)?, name))
    })
    .await
}

/// Stores pasted, dropped or recorded bytes sent as the raw request body (not a JSON list of
/// numbers, which made a 10 MB photo into 35 MB of text). Headers: `x-loom-ext`, `x-loom-kind`.
#[tauri::command]
async fn media_add_raw(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Res<String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("No file was sent".into()) };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    let (ext, kind) = (header("x-loom-ext"), header("x-loom-kind"));
    let data = data.clone();
    in_background(app, move |a| store_kind(&a.media_dir, &data, &ext, if kind.is_empty() { "image" } else { &kind })).await
}

/// The kind of picture these bytes are (by their first bytes, not by what the address says), or None
fn image_ext(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("png")
    } else if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if b.starts_with(b"GIF8") {
        Some("gif")
    } else if b.len() > 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some("webp")
    } else if b.starts_with(b"BM") {
        Some("bmp")
    } else {
        None
    }
}

/// Downloads a picture from a web address (galleries: "Add from a link") into Loom's media folder, so it
/// still shows offline. Uses the curl that comes with Windows and macOS; only http(s), at most 25 MB.
#[tauri::command]
async fn media_add_url(app: tauri::AppHandle, url: String) -> Res<String> {
    let url = url.trim().to_string();
    if !(url.starts_with("https://") || url.starts_with("http://")) || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Paste a web address that starts with https://".into());
    }
    in_background(app, move |a| {
        let mut cmd = std::process::Command::new("curl");
        cmd.args(["-fsSL", "--proto", "=http,https", "--proto-redir", "=http,https", "--max-time", "30", "--max-filesize", "26214400", "-A", "Mozilla/5.0 (Loom)", "--", &url]);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // no console window
        }
        let out = cmd.output().map_err(|_| "Downloading isn't available on this computer".to_string())?;
        if !out.status.success() || out.stdout.is_empty() {
            return Err("That picture couldn't be downloaded. Check the address, or save the picture and add it from a file.".into());
        }
        let ext = image_ext(&out.stdout).ok_or("That address isn't a picture (jpg, png, gif, webp or bmp). Right-click the picture on the website and copy the image address.")?;
        store_media(&a.media_dir, &out.stdout, ext)
    })
    .await
}

/// Stores recorded or pasted bytes of a kind (a voice note from the microphone, a pasted photo).
#[tauri::command]
fn media_add_kind_bytes(app: State<App>, data: Vec<u8>, ext: String, kind: String) -> Res<String> {
    store_kind(&app.media_dir, &data, &ext, &kind)
}

/// Opens a web link in the browser, or a stored file in its own app (PDFs, documents…).
#[tauri::command]
fn open_external(app: State<App>, target: String) -> Res<()> {
    let path = if target.starts_with("http://") || target.starts_with("https://") {
        target.clone()
    } else {
        let name = target.rsplit(['/', '\\']).next().unwrap_or_default();
        let p = app.media_dir.join(name);
        if !name.starts_with("media_") || !p.is_file() {
            return Err("That file isn't on this computer".into());
        }
        p.to_string_lossy().into_owned()
    };
    // Hands a link to the default browser and a file to the app that opens it
    #[cfg(windows)]
    let opener = "explorer";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(not(any(windows, target_os = "macos")))]
    let opener = "xdg-open";
    std::process::Command::new(opener).arg(path).spawn().map(|_| ()).map_err(db::e)
}

/// Stores a pasted image.
#[tauri::command]
fn media_add_bytes(app: State<App>, data: Vec<u8>, ext: String) -> Res<String> {
    store_media(&app.media_dir, &data, &ext)
}

/// True when the app runs under the end-to-end tests (they set LOOM_DATA_DIR to a temp folder).
#[tauri::command]
fn test_mode() -> bool {
    std::env::var_os("LOOM_DATA_DIR").is_some()
}

/// Tests only: WebDriver can't size a Tauri window, so the tests ask the app to.
#[tauri::command]
fn test_resize(window: tauri::WebviewWindow, width: f64, height: f64) -> Res<()> {
    if !test_mode() {
        return Err("only available under tests".into());
    }
    window.unmaximize().map_err(db::e)?;
    window.set_size(tauri::LogicalSize::new(width, height)).map_err(db::e)
}

/// True for the installed app (the installer puts uninstall.exe next to it); dev and test builds
/// never register themselves to start with Windows.
#[tauri::command]
fn is_installed() -> bool {
    let exe = std::env::current_exe().unwrap_or_default();
    if cfg!(debug_assertions) || test_mode() {
        return false;
    }
    if cfg!(target_os = "macos") {
        // Running from inside Loom.app
        return exe.to_string_lossy().contains(".app/Contents/MacOS/");
    }
    exe.parent().is_some_and(|d| d.join("uninstall.exe").is_file())
}

/// Windows: whether `loom` works in a new terminal (this app's folder on the user's PATH, with loom.exe in it).
#[tauri::command]
async fn cli_status(app: tauri::AppHandle) -> Res<Value> {
    // In the background: asking PowerShell takes a moment, and Settings must not wait for it
    in_background(app, |_| Ok(cli_status_now())).await
}
fn cli_status_now() -> Value {
    let dir = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.to_path_buf())).unwrap_or_default();
    let exists = dir.join(if cfg!(windows) { "loom.exe" } else { "loom" }).is_file();
    #[cfg(windows)]
    let in_path = {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", "[Environment]::GetEnvironmentVariable('Path','User')"])
            .creation_flags(0x0800_0000) // no console window
            .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).split(';').any(|p| p.trim().trim_end_matches('\\').eq_ignore_ascii_case(dir.to_string_lossy().trim_end_matches('\\'))))
            .unwrap_or(false)
    };
    #[cfg(not(windows))]
    let in_path = false;
    serde_json::json!({ "exists": exists, "inPath": in_path, "dir": dir.to_string_lossy(), "testApp": is_test_app() })
}

/// Windows: puts this app's folder (with loom.exe) back on the user's PATH. Never from the test app.
#[tauri::command]
async fn cli_repair(app: tauri::AppHandle) -> Res<()> {
    in_background(app, |_| cli_repair_now()).await
}
fn cli_repair_now() -> Res<()> {
    if is_test_app() {
        return Err(format!("{} never changes PATH", test_app_name()));
    }
    let dir = std::env::current_exe().map_err(db::e)?.parent().ok_or("No folder")?.to_path_buf();
    let script = dir.join("path.ps1");
    if !script.is_file() {
        return Err("Repair works in the installed app".into());
    }
    let ok = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File"])
        .arg(&script)
        .args(["add"])
        .arg(&dir)
        .status()
        .map_err(db::e)?
        .success();
    if ok { Ok(()) } else { Err("Couldn't change PATH".into()) }
}

/// Mac: where the `loom` command goes, so any Terminal finds it.
#[cfg(target_os = "macos")]
const CLI_LINK: &str = "/usr/local/bin/loom";

/// Mac: true when /usr/local/bin/loom points at this app's own `loom`.
#[tauri::command]
fn cli_installed() -> bool {
    #[cfg(target_os = "macos")]
    {
        let ours = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join("loom")));
        let link = std::fs::canonicalize(CLI_LINK).ok();
        return ours.is_some() && ours.and_then(|o| o.canonicalize().ok()) == link;
    }
    #[allow(unreachable_code)]
    false
}

/// Mac: links /usr/local/bin/loom to the `loom` inside Loom.app. macOS asks for the user's password.
#[tauri::command]
fn install_cli() -> Res<()> {
    #[cfg(target_os = "macos")]
    {
        let exe = std::env::current_exe().map_err(db::e)?;
        let ours = exe.parent().map(|d| d.join("loom")).ok_or("Can't find the loom command inside Loom")?;
        if !ours.is_file() {
            return Err("Can't find the loom command inside Loom".into());
        }
        // Goes inside quotes twice (AppleScript, then the shell): refuse what would need escaping
        let path = ours.to_string_lossy().into_owned();
        if path.contains(['\'', '"', '\\']) {
            return Err("Move Loom to the Applications folder first".into());
        }
        let script = format!(
            "do shell script \"mkdir -p /usr/local/bin && ln -sf '{path}' {CLI_LINK}\" with prompt \"Loom wants to add the loom command to the Terminal.\" with administrator privileges"
        );
        let out = std::process::Command::new("osascript").args(["-e", &script]).output().map_err(db::e)?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(if err.contains("-128") { "Cancelled".into() } else { format!("Couldn't add the loom command: {}", err.trim()) });
        }
        return Ok(());
    }
    #[allow(unreachable_code)]
    Err("Only needed on a Mac".into())
}

/// The page asked for on the command line (`loom health` starts the app with `--page health`).
fn page_arg(args: &[String]) -> Option<String> {
    args.iter().position(|a| a == "--page").and_then(|i| args.get(i + 1)).cloned()
}

static REVEALED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Shows the window the first time (started with Windows: straight to the taskbar instead).
fn reveal(app: &tauri::AppHandle) {
    if REVEALED.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    let Some(w) = app.get_webview_window("main") else { return };
    if std::env::args().any(|a| a == "--minimized") {
        // Started with Windows: on the taskbar, or only in the tray when that's chosen
        let tray_only = app.state::<App>().db.lock().ok().and_then(|c| c.query_row("SELECT value FROM prefs WHERE store = 'laptop' AND key = 'start_in_tray'", [], |r| r.get::<_, String>(0)).ok()).is_some_and(|v| v == "true");
        if !tray_only {
            let _ = w.minimize();
            let _ = w.show();
        }
    } else {
        // Loom always opens maximised (an invisible window doesn't always keep that by itself)
        let _ = w.maximize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Writes an exported space (Markdown) where the user chose in the save dialog.
#[tauri::command]
async fn export_text(app: tauri::AppHandle, path: String, text: String) -> Res<()> {
    in_background(app, move |_| {
        let p = PathBuf::from(&path);
        let ext = p.extension().and_then(|x| x.to_str()).unwrap_or_default().to_ascii_lowercase();
        if !["md", "markdown", "txt"].contains(&ext.as_str()) {
            return Err("Save it as a .md file".into());
        }
        std::fs::write(&p, text.as_bytes()).map_err(db::e)
    })
    .await
}

/// Reads a contacts (.vcf) or calendar (.ics) file the user picked, for the birthday import.
#[tauri::command]
fn read_import_text(path: String) -> Res<String> {
    let p = PathBuf::from(&path);
    let ext = p.extension().and_then(|x| x.to_str()).unwrap_or_default().to_ascii_lowercase();
    if !["vcf", "vcard", "ics", "ical"].contains(&ext.as_str()) {
        return Err("Pick a contacts (.vcf) or calendar (.ics) file".into());
    }
    if std::fs::metadata(&p).map_err(db::e)?.len() > 20 * 1024 * 1024 {
        return Err("That file is over 20 MB".into());
    }
    let bytes = std::fs::read(&p).map_err(db::e)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Quit for real (the tray's Quit, after the page saved what was waiting).
#[tauri::command]
fn app_quit(app: tauri::AppHandle) {
    app.exit(0);
}

/// The page has drawn itself: the window can appear.
#[tauri::command]
fn app_ready(app: tauri::AppHandle) {
    reveal(&app);
}

/// The page Loom was started on, read once by the window when it loads.
#[tauri::command]
fn startup_page() -> Option<String> {
    page_arg(&std::env::args().collect::<Vec<_>>())
}

/// Minimised: tells the page (festive and other animations stand still) and asks WebView2 to keep its
/// memory low; shown again: back to normal. WebView2 already stops drawing a minimised window by
/// itself, and the page is never hidden from Windows (that flashed an empty frame when restoring).
/// The page stays loaded and its timers (reminders) keep running.
fn lean(w: &tauri::WebviewWindow, low: bool) {
    let _ = w.emit("loom://minimized", low);
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;
        let _ = w.with_webview(move |wv| unsafe {
            let controller = wv.controller();
            if let Ok(core) = controller.CoreWebView2() {
                if let Ok(v19) = core.cast::<ICoreWebView2_19>() {
                    let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
                    let _ = v19.SetMemoryUsageTargetLevel(level);
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (w, low);
}

/// Behind other windows for a while (still on screen): only asks WebView2 to give memory back; the
/// page keeps drawing as usual.
fn memory_low(w: &tauri::WebviewWindow, low: bool) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;
        let _ = w.with_webview(move |wv| unsafe {
            if let Ok(v19) = wv.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_19>()) {
                let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
                let _ = v19.SetMemoryUsageTargetLevel(level);
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (w, low);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Mac: the standard menu bar (Loom, File, Edit, View, Window), so Cmd+C/V/Z, Cmd+H, Cmd+M and Cmd+Q work
    #[cfg(target_os = "macos")]
    let builder = builder.menu(|handle| tauri::menu::Menu::default(handle));
    builder
        // One window only: a second start hands its page to the open window, which comes forward
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                REVEALED.store(true, std::sync::atomic::Ordering::SeqCst);
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            if let Some(page) = page_arg(&args) {
                let _ = app.emit("loom://open", page);
            }
            if args.iter().any(|a| a == "--fullscreen") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_fullscreen(true);
                }
            }
        }))
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
        .plugin(tauri_plugin_dialog::init())
        // Updates: checked against the latest GitHub release, signed with Loom's own key
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // The same folder the `loom` command uses (tests point LOOM_DATA_DIR at a throwaway one)
            let dir = paths::data_dir();
            std::fs::create_dir_all(&dir)?;
            let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db"))?;
            // A new install starts with the phone's exercise library, task sections, tags and products
            starter::seed(&mut conn)?;
            let media_dir = dir.join("media");
            std::fs::create_dir_all(&media_dir)?;
            // Photos are shown straight from the media folder (wherever the data folder is)
            app.asset_protocol_scope().allow_directory(&media_dir, false)?;
            app.manage(App { db: Mutex::new(conn), media_dir, backups_dir: dir.join("backups"), spaces: Default::default(), seen_version: Default::default() });
            app.manage(sync::net::Hub::default());
            // Weekly automatic backup: checked a minute after start, then every six hours
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(60));
                let state = handle.state::<App>();
                // Only checking and reading the data hold the database; the photos are zipped without it
                // The test app's copied settings point at the real backup folder: it never writes there
                let due = !is_test_app() && autobackup::due(&lock(&state));
                let ran = due.then(|| autobackup::run_with(|| lock(&state), &state.media_dir).is_ok());
                if let Some(ok) = ran {
                    let _ = handle.emit("loom://autobackup", ok);
                }
                std::thread::sleep(std::time::Duration::from_secs(6 * 3600));
            });
            // Minimized (also when started with Windows): the page stands still and WebView2 gives memory
            // back until it's shown again. Behind other windows for two minutes: memory goes back too.
            // Windows doesn't reliably send an event for minimising, so it's checked once a second (a
            // cheap question to the window).
            let handle = app.handle().clone();
            let lean_after = std::time::Duration::from_secs(
                std::env::var("LOOM_LEAN_AFTER_S").ok().filter(|_| test_mode()).and_then(|v| v.parse().ok()).unwrap_or(120),
            );
            std::thread::spawn(move || {
                let mut was = None;
                let mut away_since: Option<std::time::Instant> = None;
                let mut trimmed = false;
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(1));
                    let Some(w) = handle.get_webview_window("main") else { continue };
                    let minimized = w.is_minimized().unwrap_or(false);
                    if was != Some(minimized) {
                        lean(&w, minimized);
                        was = Some(minimized);
                        trimmed = minimized;
                    }
                    if w.is_focused().unwrap_or(true) {
                        away_since = None;
                        if trimmed && !minimized {
                            memory_low(&w, false);
                            trimmed = false;
                        }
                    } else if !minimized && !trimmed {
                        let since = *away_since.get_or_insert_with(std::time::Instant::now);
                        if since.elapsed() >= lean_after {
                            memory_low(&w, true);
                            trimmed = true;
                        }
                    }
                }
            });
            if std::env::args().any(|a| a == "--fullscreen") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_fullscreen(true);
                }
            }
            // The tray icon: open Loom, add a task, quit (closing the window can keep Loom here, for reminders)
            {
                use tauri::menu::{Menu, MenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
                let open = MenuItem::with_id(app, "open", "Open Loom", true, None::<&str>)?;
                let add = MenuItem::with_id(app, "add", "New task…", true, None::<&str>)?;
                let quit = MenuItem::with_id(app, "quit", "Quit Loom", true, None::<&str>)?;
                let menu = Menu::with_items(app, &[&open, &add, &quit])?;
                let show = |app: &tauri::AppHandle| {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.show();
                        let _ = w.unminimize();
                        let _ = w.set_focus();
                    }
                };
                TrayIconBuilder::with_id("loom")
                    .icon(app.default_window_icon().cloned().ok_or("no icon")?)
                    .tooltip(if is_test_app() { test_app_name() } else { "Loom" })
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(move |app, e| match e.id.as_ref() {
                        "open" => show(app),
                        "add" => {
                            show(app);
                            let _ = app.emit("loom://quick-add", ());
                        }
                        // The page saves what's waiting, then quits (app_quit); if it can't, quit anyway
                        "quit" => {
                            let _ = app.emit("loom://quit", ());
                            let h = app.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(std::time::Duration::from_secs(3));
                                h.exit(0);
                            });
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(move |tray, e| {
                        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                            show(tray.app_handle());
                        }
                    })
                    .build(app)?;
            }
            // The window starts invisible and appears once the page has drawn itself (app_ready), so no
            // empty frame shows first; if the page never says so, it appears after 3 s anyway
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(3));
                reveal(&handle);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_list,
            db_count,
            db_changed_elsewhere,
            db_upsert,
            db_upsert_many,
            db_delete,
            foods_search,
            prefs_all,
            pref_set,
            space_blocks_get,
            space_blocks_set,
            spaces_index,
            spaces_search,
            search_all,
            backup_export,
            backup_import,
            backup_preview,
            backup_merge,
            media_path,
            media_add,
            auto_backup_now,
            erase_all,
            safety_copies,
            data_folder,
            open_data_folder,
            media_add_bytes,
            media_add_kind,
            media_add_kind_bytes,
            media_add_url,
            media_add_raw,
            open_external,
            startup_page,
            app_ready,
            app_quit,
            read_import_text,
            export_text,
            is_installed,
            cli_installed,
            install_cli,
            cli_status,
            cli_repair,
            test_mode,
            test_resize,
            sync_info,
            sync_open,
            sync_close,
            sync_choose,
            sync_unpair,
            test_fake_phone
        ])
        .build(tauri::generate_context!())
        .expect("error while running Loom")
        .run(|app, event| {
            // On quit everything goes into loom.db itself (the write-ahead log is emptied)
            if let tauri::RunEvent::Exit = event {
                db::checkpoint(&lock(&app.state::<App>()));
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{store_kind, store_media};

    #[test]
    fn photos_are_stored_with_a_phone_style_url() {
        let dir = std::env::temp_dir().join(format!("loom-media-{}", std::process::id()));
        let url = store_media(&dir, b"png-bytes", "PNG").unwrap();
        assert!(url.starts_with("file:///data/user/0/com.example.loom/files/media_") && url.ends_with(".png"));
        let name = url.rsplit('/').next().unwrap();
        assert_eq!(std::fs::read(dir.join(name)).unwrap(), b"png-bytes");
        assert!(store_media(&dir, b"x", "exe").is_err());
        // Other kinds: their own types; any file except programs
        assert!(store_kind(&dir, b"v", "mp4", "video").is_ok());
        assert!(store_kind(&dir, b"v", "png", "video").is_err());
        assert!(store_kind(&dir, b"a", "webm", "audio").is_ok());
        assert!(store_kind(&dir, b"f", "pdf", "file").unwrap().ends_with(".pdf"));
        assert!(store_kind(&dir, b"f", "exe", "file").is_err());
        assert!(store_kind(&dir, b"f", "../x", "file").unwrap().ends_with(".x"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
