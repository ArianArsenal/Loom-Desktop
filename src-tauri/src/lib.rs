pub mod autobackup;
pub mod backup;
pub mod cli;
pub mod db;
pub mod merge;
pub mod paths;
pub mod quick;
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
    // As the phone: lists the backup left empty get their starter data
    starter::seed(&mut conn)?;
    Ok(format!("Imported {} items and {} media files", r.rows, r.media))
}

/// What a backup holds and what's here already, per area (for "Add to my data").
#[tauri::command]
fn backup_preview(app: State<App>, path: String) -> Res<Vec<merge::AreaCount>> {
    merge::preview(&lock(&app), &PathBuf::from(path))
}

/// Imports a backup on top of the data here: per area "both", "mine" or "theirs".
#[tauri::command]
fn backup_merge(app: State<App>, path: String, choices: std::collections::HashMap<String, String>) -> Res<merge::MergeResult> {
    let mut conn = lock(&app);
    backup::write_safety_copy(&conn, &app.media_dir, &app.backups_dir, "pre-import")
        .map_err(|err| format!("Couldn't save a safety copy, nothing was changed: {err}"))?;
    let r = merge::merge(&mut conn, &app.media_dir, &PathBuf::from(path), &choices)?;
    starter::seed(&mut conn)?;
    Ok(r)
}

/// Weekly backup, right now (also used when it's switched on). Returns where the ZIP went.
#[tauri::command]
fn auto_backup_now(app: State<App>) -> Res<String> {
    let conn = lock(&app);
    autobackup::run(&conn, &app.media_dir).map(|p| p.to_string_lossy().into_owned())
}

/// Erases everything after saving a safety copy (nothing is erased if that fails).
#[tauri::command]
fn erase_all(app: State<App>) -> Res<String> {
    let mut conn = lock(&app);
    backup::write_safety_copy(&conn, &app.media_dir, &app.backups_dir, "pre-erase")
        .map_err(|err| format!("Couldn't save a safety copy, nothing was erased: {err}"))?;
    backup::erase_all(&mut conn, &app.media_dir)?;
    starter::seed(&mut conn)?;
    Ok(app.backups_dir.to_string_lossy().into_owned())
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
#[tauri::command]
fn sync_open(app: tauri::AppHandle, hub: State<sync::net::Hub>) -> Res<sync::net::Status> {
    // Tests run without announcing on the network (a device test can still announce from a copy of the data)
    hub.open(SyncHost(app), 0, std::env::var_os("LOOM_NO_MDNS").is_none())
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
fn media_add(app: State<App>, path: String) -> Res<String> {
    let src = PathBuf::from(&path);
    let ext = src.extension().and_then(|x| x.to_str()).unwrap_or_default().to_string();
    let bytes = std::fs::read(&src).map_err(db::e)?;
    store_media(&app.media_dir, &bytes, &ext)
}

/// Copies any picked media (kind: image | video | audio | file) into Loom's media folder.
/// Returns the url and the file's own name (shown on file blocks).
#[tauri::command]
fn media_add_kind(app: State<App>, path: String, kind: String) -> Res<(String, String)> {
    let src = PathBuf::from(&path);
    let ext = src.extension().and_then(|x| x.to_str()).unwrap_or_default().to_string();
    let bytes = std::fs::read(&src).map_err(db::e)?;
    if bytes.len() > 512 * 1024 * 1024 {
        return Err("That file is over 512 MB".into());
    }
    let name = src.file_name().and_then(|n| n.to_str()).unwrap_or("File").to_string();
    Ok((store_kind(&app.media_dir, &bytes, &ext, &kind)?, name))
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

/// The page Loom was started on, read once by the window when it loads.
#[tauri::command]
fn startup_page() -> Option<String> {
    page_arg(&std::env::args().collect::<Vec<_>>())
}

/// Asks WebView2 to keep its memory low (pages stay loaded and timers keep running) or normal again.
fn lean(w: &tauri::WebviewWindow, low: bool) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;
        let _ = w.with_webview(move |wv| unsafe {
            if let Ok(core) = wv.controller().CoreWebView2() {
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
        // Minimized (also when started with Windows): WebView2 gives memory back until it's shown again
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Resized(_) = event {
                if let Some(w) = window.app_handle().get_webview_window(window.label()) {
                    lean(&w, w.is_minimized().unwrap_or(false));
                }
            }
        })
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
            app.manage(App { db: Mutex::new(conn), media_dir, backups_dir: dir.join("backups") });
            app.manage(sync::net::Hub::default());
            // Weekly automatic backup: checked a minute after start, then every six hours
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(60));
                let state = handle.state::<App>();
                let ran = {
                    let conn = lock(&state);
                    autobackup::due(&conn).then(|| autobackup::run(&conn, &state.media_dir).is_ok())
                };
                if let Some(ok) = ran {
                    let _ = handle.emit("loom://autobackup", ok);
                }
                std::thread::sleep(std::time::Duration::from_secs(6 * 3600));
            });
            if std::env::args().any(|a| a == "--fullscreen") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_fullscreen(true);
                }
            }
            // Started with Windows: wait on the taskbar instead of popping up
            if std::env::args().any(|a| a == "--minimized") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.minimize();
                    lean(&w, true);
                }
            }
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
            backup_preview,
            backup_merge,
            media_path,
            media_add,
            auto_backup_now,
            erase_all,
            data_folder,
            media_add_bytes,
            media_add_kind,
            media_add_kind_bytes,
            open_external,
            startup_page,
            is_installed,
            cli_installed,
            install_cli,
            test_mode,
            test_resize,
            sync_info,
            sync_open,
            sync_close,
            sync_choose,
            sync_unpair,
            test_fake_phone
        ])
        .run(tauri::generate_context!())
        .expect("error while running Loom");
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
