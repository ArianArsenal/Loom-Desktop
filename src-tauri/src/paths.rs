//! Where Loom keeps its data. The app and the `loom` command must always agree on this.

use std::path::PathBuf;

pub const IDENTIFIER: &str = "com.arian.loom";

/// `LOOM_DATA_DIR` (used by the tests), else %APPDATA%\com.arian.loom (Tauri's app data folder).
pub fn data_dir() -> PathBuf {
    if let Some(d) = std::env::var_os("LOOM_DATA_DIR") {
        return PathBuf::from(d);
    }
    let base = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
    base.join(IDENTIFIER)
}

pub fn db_file() -> PathBuf {
    data_dir().join("loom.db")
}
pub fn media_dir() -> PathBuf {
    data_dir().join("media")
}
pub fn backups_dir() -> PathBuf {
    data_dir().join("backups")
}
