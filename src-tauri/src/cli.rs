//! The `loom` command: what the arguments mean, and the help screen.

pub const PAGES: &[(&str, &str)] = &[
    ("home", "Your day: today list, habits, food, water, tasks"),
    ("tasks", "Home, scrolled to Tasks & Deadlines"),
    ("health", "Workouts, nutrition, sleep, body and more"),
    ("calendar", "Month and week view, birthdays"),
    ("diary", "Your journal"),
    ("habits", "Edit habits, streaks and history"),
    ("spaces", "Notes, boards and pages"),
    ("settings", "Theme, backup and other settings"),
];

#[derive(Debug, PartialEq)]
pub enum Command {
    Open { page: Option<String>, fullscreen: bool },
    Add { title: String, date: Option<String>, section: Option<String> },
    Water { ml: Option<i64> },
    Backup { folder: Option<String> },
    Import { file: String, yes: bool },
    Help { topic: Option<String> },
    Version,
}

pub fn parse(args: &[String]) -> Result<Command, String> {
    // `--fullscreen` goes with opening Loom: `loom --fullscreen`, `loom health --fullscreen`
    let fullscreen = args.iter().any(|a| a == "--fullscreen" || a == "-f");
    let args: Vec<String> = args.iter().filter(|a| *a != "--fullscreen" && *a != "-f").cloned().collect();
    let Some(first) = args.first() else { return Ok(Command::Open { page: None, fullscreen }) };
    let rest = &args[1..];
    let first = first.to_lowercase();
    match first.as_str() {
        "help" | "-h" | "--help" | "/?" => Ok(Command::Help { topic: rest.first().map(|t| t.to_lowercase()) }),
        "--version" | "-v" | "version" => Ok(Command::Version),
        "open" => Ok(Command::Open { page: rest.first().map(|p| p.to_lowercase()), fullscreen }),
        "add" => {
            let mut title = vec![];
            let mut date = None;
            let mut section = None;
            let mut it = rest.iter();
            while let Some(a) = it.next() {
                match a.as_str() {
                    "--date" | "-d" => date = Some(it.next().ok_or("--date needs a value, e.g. --date tomorrow")?.clone()),
                    "--section" | "-s" => section = Some(it.next().ok_or("--section needs a name, e.g. --section Uni")?.clone()),
                    _ => title.push(a.clone()),
                }
            }
            let title = title.join(" ");
            if title.trim().is_empty() {
                return Err("What should the task say? e.g. loom add \"Buy milk\"".into());
            }
            Ok(Command::Add { title, date, section })
        }
        "water" => {
            let ml = match rest.first() {
                None => None,
                Some(t) => Some(
                    t.trim_end_matches("ml").parse::<i64>().map_err(|_| format!("“{t}” isn't an amount. Use e.g. loom water 500"))?,
                ),
            };
            Ok(Command::Water { ml })
        }
        "backup" => Ok(Command::Backup { folder: rest.first().cloned() }),
        "import" => {
            let yes = rest.iter().any(|a| a == "--yes" || a == "-y");
            let file = rest.iter().find(|a| !a.starts_with('-')).ok_or("Which backup? e.g. loom import Loom_Backup.zip")?;
            Ok(Command::Import { file: file.clone(), yes })
        }
        page if PAGES.iter().any(|(p, _)| *p == page) => Ok(Command::Open { page: Some(page.to_string()), fullscreen }),
        other => Err(format!("Unknown command “{other}”. Run loom help to see what Loom can do.")),
    }
}

// ---- Help screen

pub struct Style {
    pub color: bool,
}

impl Style {
    fn paint(&self, code: &str, text: &str) -> String {
        if self.color { format!("\x1b[{code}m{text}\x1b[0m") } else { text.to_string() }
    }
    fn accent(&self, t: &str) -> String {
        self.paint("38;2;107;142;118;1", t) // sage, bold
    }
    fn cmd(&self, t: &str) -> String {
        self.paint("38;2;143;178;154", t)
    }
    fn dim(&self, t: &str) -> String {
        self.paint("2", t)
    }
    fn bold(&self, t: &str) -> String {
        self.paint("1", t)
    }
}

const COMMANDS: &[(&str, &str)] = &[
    ("loom", "Open Loom (or bring the open window to the front)"),
    ("loom <page>", "Open on a page: home, tasks, health, calendar, diary, habits, spaces, settings"),
    ("loom --fullscreen", "Open full screen (also: loom health --fullscreen)"),
    ("loom add \"<task>\"", "Add a task for today, without opening the window"),
    ("loom water [ml]", "Log a drink and see today's total"),
    ("loom backup [folder]", "Save a backup ZIP (Downloads by default)"),
    ("loom import <zip>", "Replace your data with a backup (asks first)"),
    ("loom help [command]", "This screen, or details about one command"),
    ("loom --version", "Show the version"),
];

/// A rounded box around `lines` (plain-text widths), with a title.
fn boxed(s: &Style, title: &str, lines: &[String], widths: &[usize]) -> String {
    let inner = widths.iter().copied().max().unwrap_or(0).max(title.chars().count() + 4) + 2;
    let mut out = String::new();
    let head = format!("─ {title} ");
    out += &s.accent(&format!("╭{head}{}╮", "─".repeat(inner - head.chars().count())));
    out.push('\n');
    for (line, w) in lines.iter().zip(widths) {
        out += &format!("{} {line}{} {}\n", s.accent("│"), " ".repeat(inner - 2 - w), s.accent("│"));
    }
    out += &s.accent(&format!("╰{}╯", "─".repeat(inner)));
    out.push('\n');
    out
}

pub fn help(s: &Style, version: &str) -> String {
    let mut out = String::from("\n");
    let title = format!("{}  {}", s.accent("Loom"), s.dim(&format!("v{version} · your day, on your computer")));
    out += &format!("  {title}\n\n");

    let col = COMMANDS.iter().map(|(c, _)| c.chars().count()).max().unwrap_or(0) + 3;
    let mut lines = vec![];
    let mut widths = vec![];
    for (c, d) in COMMANDS {
        lines.push(format!("{}{}{}", s.cmd(c), " ".repeat(col - c.chars().count()), d));
        widths.push(col + d.chars().count());
    }
    out += &boxed(s, "Commands", &lines, &widths);
    out.push('\n');

    let examples: &[(&str, &str)] = &[
        ("loom tasks", "jump straight to your tasks"),
        ("loom -f", "open full screen"),
        ("loom add \"Email supervisor\" --date tomorrow", "due tomorrow"),
        ("loom add \"Fix login bug\" --section Code", "into the Code section"),
        ("loom water 500", "log half a litre"),
        ("loom backup D:\\Backups", "save a backup there"),
    ];
    let col = examples.iter().map(|(c, _)| c.chars().count()).max().unwrap_or(0) + 3;
    let (lines, widths): (Vec<_>, Vec<_>) = examples
        .iter()
        .map(|(c, d)| (format!("{}{}{}", s.cmd(c), " ".repeat(col - c.chars().count()), s.dim(d)), col + d.chars().count()))
        .unzip();
    out += &boxed(s, "Examples", &lines, &widths);
    out += &format!("\n  {}\n\n", s.dim("Run loom help <command> for details, e.g. loom help add"));
    out
}

pub fn help_topic(s: &Style, topic: &str) -> Option<String> {
    let (usage, about, options): (&str, &str, &[(&str, &str)]) = match topic {
        "add" => (
            "loom add \"<task>\" [--date <when>] [--section <name>]",
            "Adds an open task without opening the window. Open Loom and it's there.",
            &[
                ("--date, -d", "today (default), tomorrow, yesterday or YYYY-MM-DD"),
                ("--section, -s", "a task section by name; default is your first section"),
            ],
        ),
        "water" => (
            "loom water [ml]",
            "Logs a drink for today and shows the total against your daily goal.",
            &[("ml", "how much; default is your \"default water\" amount (usually 250)")],
        ),
        "backup" => (
            "loom backup [folder]",
            "Saves Loom_Backup_<date>.zip with everything (photos too). Import it on the phone or here.",
            &[("folder", "where to save it; default is your Downloads folder")],
        ),
        "import" => (
            "loom import <zip> [--yes]",
            "Replaces all data on this computer with a backup. A safety copy of the current data is saved first.",
            &[("--yes, -y", "don't ask for confirmation")],
        ),
        "open" | "pages" | "page" => (
            "loom [page] [--fullscreen]",
            "Opens Loom. If it's already open, that window comes to the front and goes to the page. --fullscreen (or -f) makes it full screen; F11 or Esc leaves.",
            PAGES,
        ),
        p if PAGES.iter().any(|(x, _)| *x == p) => return help_topic(s, "pages"),
        _ => return None,
    };
    let mut out = format!("\n  {}\n  {}\n\n  {}\n", s.bold("Usage"), s.cmd(usage), about);
    if !options.is_empty() {
        let col = options.iter().map(|(o, _)| o.chars().count()).max().unwrap_or(0) + 3;
        out += &format!("\n  {}\n", s.bold("Options"));
        for (o, d) in options {
            out += &format!("  {}{}{}\n", s.cmd(o), " ".repeat(col - o.chars().count()), d);
        }
    }
    out.push('\n');
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(args: &[&str]) -> Result<Command, String> {
        parse(&args.iter().map(|a| a.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn parses_every_command() {
        assert_eq!(p(&[]).unwrap(), Command::Open { page: None, fullscreen: false });
        assert_eq!(p(&["Health"]).unwrap(), Command::Open { page: Some("health".into()), fullscreen: false });
        assert_eq!(p(&["open", "tasks"]).unwrap(), Command::Open { page: Some("tasks".into()), fullscreen: false });
        assert_eq!(p(&["--fullscreen"]).unwrap(), Command::Open { page: None, fullscreen: true });
        assert_eq!(p(&["health", "-f"]).unwrap(), Command::Open { page: Some("health".into()), fullscreen: true });
        assert_eq!(
            p(&["add", "Buy", "milk", "--date", "tomorrow", "-s", "Uni"]).unwrap(),
            Command::Add { title: "Buy milk".into(), date: Some("tomorrow".into()), section: Some("Uni".into()) }
        );
        assert_eq!(p(&["water"]).unwrap(), Command::Water { ml: None });
        assert_eq!(p(&["water", "500ml"]).unwrap(), Command::Water { ml: Some(500) });
        assert_eq!(p(&["backup", "D:\\B"]).unwrap(), Command::Backup { folder: Some("D:\\B".into()) });
        assert_eq!(p(&["import", "-y", "a.zip"]).unwrap(), Command::Import { file: "a.zip".into(), yes: true });
        assert_eq!(p(&["--help"]).unwrap(), Command::Help { topic: None });
        assert_eq!(p(&["help", "ADD"]).unwrap(), Command::Help { topic: Some("add".into()) });
        assert_eq!(p(&["-v"]).unwrap(), Command::Version);
    }

    #[test]
    fn explains_bad_input() {
        assert!(p(&["add"]).unwrap_err().contains("loom add"));
        assert!(p(&["add", "x", "--date"]).unwrap_err().contains("--date"));
        assert!(p(&["water", "lots"]).unwrap_err().contains("lots"));
        assert!(p(&["import"]).is_err());
        assert!(p(&["dance"]).unwrap_err().contains("loom help"));
    }

    #[test]
    fn help_lists_everything_and_lines_up() {
        let plain = help(&Style { color: false }, "0.1.0");
        for (c, _) in COMMANDS {
            assert!(plain.contains(c), "{c} missing");
        }
        // Inside each box, every line has the same width (the right border lines up)
        let mut box_width = None;
        for line in plain.lines() {
            let w = line.chars().count();
            if line.starts_with('╭') {
                box_width = Some(w);
            } else if line.starts_with(['│', '╰']) {
                assert_eq!(Some(w), box_width, "misaligned: {line}");
            }
        }
        assert!(!plain.contains('\x1b'));
        assert!(help(&Style { color: true }, "0.1.0").contains("\x1b["));
        for t in ["add", "water", "backup", "import", "health", "open"] {
            assert!(help_topic(&Style { color: false }, t).is_some(), "{t}");
        }
        assert!(help_topic(&Style { color: false }, "nope").is_none());
    }
}
