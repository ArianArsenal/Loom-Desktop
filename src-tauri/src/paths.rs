//! Where Loom keeps its data. The app and the `loom` command must always agree on this.

use std::path::PathBuf;

/// "com.arian.loom", or another identity set when building (Loom Test Features: com.arian.loom.features)
pub const IDENTIFIER: &str = match option_env!("LOOM_IDENTIFIER") {
    Some(id) => id,
    None => "com.arian.loom",
};

/// `LOOM_DATA_DIR` (used by the tests), else Tauri's app data folder:
/// Windows %APPDATA%\com.arian.loom, macOS ~/Library/Application Support/com.arian.loom.
pub fn data_dir() -> PathBuf {
    if let Some(d) = std::env::var_os("LOOM_DATA_DIR") {
        return PathBuf::from(d);
    }
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
    #[cfg(target_os = "macos")]
    let base = home().join("Library").join("Application Support");
    #[cfg(not(any(windows, target_os = "macos")))]
    let base = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).unwrap_or_else(|| home().join(".local").join("share"));
    base.join(IDENTIFIER)
}

/// The user's home folder.
pub fn home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."))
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
