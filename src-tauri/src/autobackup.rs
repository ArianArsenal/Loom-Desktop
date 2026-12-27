//! Weekly automatic backup: a backup ZIP in the folder the user picked, once a week, keeping the last
//! four. Its settings live in the laptop-only `laptop` store (never in phone backups):
//! `auto_backup_folder`, `auto_backup_last` (epoch millis) and `auto_backup_error`.

use crate::{backup, db};
use rusqlite::Connection;
use std::path::{Path, PathBuf};

const STORE: &str = "laptop";
const WEEK_MS: i64 = 7 * 24 * 3_600_000;
const KEEP: usize = 4;
const PREFIX: &str = "Loom_AutoBackup_";

fn pref(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row("SELECT value FROM prefs WHERE store = ?1 AND key = ?2", [STORE, key], |r| r.get(0)).ok()
}

fn now_ms() -> i64 {
    chrono::Local::now().timestamp_millis()
}

/// Writes a backup into `folder` now and keeps only the newest four automatic ones there.
pub fn backup_into(json: &serde_json::Value, media_dir: &Path, folder: &Path) -> Result<PathBuf, String> {
    if !folder.is_dir() {
        return Err(format!("The backup folder can't be found: {}", folder.display()));
    }
    let dest = folder.join(format!("{PREFIX}{}.zip", chrono::Local::now().format("%Y-%m-%d")));
    backup::write_zip(json, Some(media_dir), &dest)?;
    // Older automatic backups beyond the newest four go (the user's own backups are never touched)
    let mut old: Vec<PathBuf> = std::fs::read_dir(folder)
        .map_err(db::e)?
        .filter_map(|f| f.ok().map(|f| f.path()))
        .filter(|p| p.is_file() && p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with(PREFIX) && n.ends_with(".zip")))
        .collect();
    old.sort();
    while old.len() > KEEP {
        let _ = std::fs::remove_file(old.remove(0));
    }
    Ok(dest)
}

/// Backs up now (the "Back up now" button, or when a week has passed) and records the result.
pub fn run(conn: &Connection, media_dir: &Path) -> Result<PathBuf, String> {
    run_with(|| conn, media_dir)
}

/// `run`, taking the database only to read the data and to note the result: the photos are zipped
/// without it, so Loom keeps answering during a long backup.
pub fn run_with<G: std::ops::Deref<Target = Connection>>(lock: impl Fn() -> G, media_dir: &Path) -> Result<PathBuf, String> {
    let (folder, json) = {
        let conn = lock();
        let folder = pref(&conn, "auto_backup_folder").filter(|f| !f.is_empty()).ok_or("Choose a backup folder first")?;
        (folder, backup::build_json(&conn)?)
    };
    let result = backup_into(&json, media_dir, Path::new(&folder));
    let conn = lock();
    let conn = &*conn;
    match result {
        Ok(path) => {
            db::set_pref(conn, STORE, "auto_backup_last", "long", Some(&now_ms().to_string()))?;
            db::set_pref(conn, STORE, "auto_backup_error", "string", None)?;
            Ok(path)
        }
        Err(err) => {
            db::set_pref(conn, STORE, "auto_backup_error", "string", Some(&err))?;
            Err(err)
        }
    }
}

/// True when weekly backups are on and the last one is a week old (or there's none yet).
pub fn due(conn: &Connection) -> bool {
    let on = pref(conn, "auto_backup_folder").is_some_and(|f| !f.is_empty());
    let last = pref(conn, "auto_backup_last").and_then(|v| v.parse::<i64>().ok()).unwrap_or(0);
    on && now_ms() - last >= WEEK_MS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backs_up_weekly_into_the_folder_and_keeps_four() {
        let dir = std::env::temp_dir().join(format!("loom-auto-{}", std::process::id()));
        let out = dir.join("out");
        std::fs::create_dir_all(&out).unwrap();
        let conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();
        assert!(!due(&conn));
        assert!(run(&conn, &dir.join("media")).is_err());
        db::set_pref(&conn, STORE, "auto_backup_folder", "string", Some(out.to_str().unwrap())).unwrap();
        assert!(due(&conn));
        // Old automatic backups beyond four are removed; other files stay
        for d in ["2026-01-01", "2026-01-08", "2026-01-15", "2026-01-22", "2026-01-29"] {
            std::fs::write(out.join(format!("{PREFIX}{d}.zip")), b"old").unwrap();
        }
        std::fs::write(out.join("Loom_Backup_mine.zip"), b"mine").unwrap();
        let path = run(&conn, &dir.join("media")).unwrap();
        assert!(path.is_file());
        assert!(!due(&conn));
        let names: Vec<String> = std::fs::read_dir(&out).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
        assert_eq!(names.iter().filter(|n| n.starts_with(PREFIX)).count(), KEEP);
        assert!(names.contains(&"Loom_Backup_mine.zip".to_string()));
        assert!(!names.contains(&format!("{PREFIX}2026-01-01.zip")));
        // A missing folder is reported and remembered
        db::set_pref(&conn, STORE, "auto_backup_folder", "string", Some(dir.join("gone").to_str().unwrap())).unwrap();
        assert!(run(&conn, &dir.join("media")).is_err());
        assert!(pref(&conn, "auto_backup_error").is_some());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
