//! `loom`: open Loom, or do quick things from a terminal (see `loom help`).

use loom_lib::{backup, cli, db, paths, quick};
use std::io::{IsTerminal, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() -> ExitCode {
    let color = std::io::stdout().is_terminal() && std::env::var_os("NO_COLOR").is_none() && enable_ansi_support::enable_ansi_support().is_ok();
    let style = cli::Style { color };
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = cli::parse(&args).and_then(|cmd| run(cmd, &style));
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(msg) => {
            let tag = if color { "\x1b[38;2;179;38;30;1mloom:\x1b[0m" } else { "loom:" };
            eprintln!("{tag} {msg}");
            ExitCode::FAILURE
        }
    }
}

fn open_db() -> Result<rusqlite::Connection, String> {
    std::fs::create_dir_all(paths::data_dir()).map_err(|e| e.to_string())?;
    db::open(&paths::db_file(), include_bytes!("../../resources/foods.db"))
}

fn ok(style: &cli::Style, text: &str) {
    let tick = if style.color { "\x1b[38;2;107;142;118;1m✓\x1b[0m" } else { "✓" };
    println!("{tick} {text}");
}

fn run(cmd: cli::Command, style: &cli::Style) -> Result<(), String> {
    match cmd {
        cli::Command::Help { topic: None } => print!("{}", cli::help(style, VERSION)),
        cli::Command::Help { topic: Some(t) } => match cli::help_topic(style, &t) {
            Some(text) => print!("{text}"),
            None => return Err(format!("No help for “{t}”. Run loom help to see every command.")),
        },
        cli::Command::Version => println!("loom {VERSION}"),
        cli::Command::Open { page, fullscreen } => open_app(page.as_deref(), fullscreen)?,
        cli::Command::Add { title, date, section } => {
            let t = quick::add_task(&open_db()?, &title, date.as_deref(), section.as_deref())?;
            let when = if t.date == quick::today(&open_db()?) { "today".to_string() } else { t.date.format("%a %-d %b").to_string() };
            ok(style, &format!("Added “{}” to {} · due {when}", t.title, t.section));
        }
        cli::Command::Water { ml } => {
            let w = quick::add_water(&open_db()?, ml)?;
            let l = |ml: i64| format!("{}", (ml as f64 / 100.0).round() / 10.0);
            let left = if w.total >= w.goal { "goal reached 🎉".to_string() } else { format!("{} L to go", l(w.goal - w.total)) };
            ok(style, &format!("+{} ml · {} / {} L today · {left}", w.added, l(w.total), l(w.goal)));
        }
        cli::Command::Backup { folder } => {
            let dir = match folder {
                Some(f) => PathBuf::from(f),
                None => downloads_dir(),
            };
            if !dir.is_dir() {
                return Err(format!("The folder {} doesn't exist", dir.display()));
            }
            let conn = open_db()?;
            let file = dir.join(format!("Loom_Backup_{}.zip", quick::today(&conn)));
            backup::export_zip(&conn, &paths::media_dir(), &file)?;
            ok(style, &format!("Backup saved: {}", file.display()));
        }
        cli::Command::Import { file, yes } => {
            let path = PathBuf::from(&file);
            if !path.is_file() {
                return Err(format!("Can't find {file}"));
            }
            if !yes && !confirm("This replaces everything in Loom on this computer with the backup. Continue?")? {
                println!("Nothing changed.");
                return Ok(());
            }
            let mut conn = open_db()?;
            backup::write_safety_copy(&conn, &paths::media_dir(), &paths::backups_dir(), "pre-import")
                .map_err(|e| format!("Couldn't save a safety copy, nothing was changed: {e}"))?;
            let r = backup::import(&mut conn, &paths::media_dir(), &path)?;
            ok(style, &format!("Imported {} items and {} media files (a safety copy of the old data is in {})", r.rows, r.media, paths::backups_dir().display()));
        }
    }
    Ok(())
}

fn confirm(question: &str) -> Result<bool, String> {
    print!("{question} [y/N] ");
    std::io::stdout().flush().map_err(|e| e.to_string())?;
    let mut answer = String::new();
    std::io::stdin().read_line(&mut answer).map_err(|e| e.to_string())?;
    Ok(matches!(answer.trim().to_lowercase().as_str(), "y" | "yes"))
}

fn downloads_dir() -> PathBuf {
    let home = paths::home();
    let d = home.join("Downloads");
    if d.is_dir() { d } else { home }
}

/// Starts the window app next to this program (or brings the open one forward) and returns at once.
fn open_app(page: Option<&str>, fullscreen: bool) -> Result<(), String> {
    // Through the Mac's /usr/local/bin/loom link: the real file sits inside Loom.app, next to the app
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = exe.canonicalize().unwrap_or(exe);
    let app = exe.parent().unwrap_or(Path::new(".")).join(format!("loom-app{}", std::env::consts::EXE_SUFFIX));
    if !app.is_file() {
        return Err(format!("Can't find the Loom app next to this command ({})", app.display()));
    }
    let mut cmd = std::process::Command::new(app);
    if let Some(p) = page {
        cmd.args(["--page", p]);
    }
    if fullscreen {
        cmd.arg("--fullscreen");
    }
    cmd.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    cmd.spawn().map_err(|e| format!("Couldn't start Loom: {e}"))?;
    Ok(())
}
