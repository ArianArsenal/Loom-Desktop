//! Backup ZIPs in the phone's format: `backup.json` (the phone's `LoomBackup`) plus `media/media_*`.
//! A laptop export imports on the phone and the other way round.

use crate::db::{self, e};
use rusqlite::Connection;
use serde_json::{json, Map, Value};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};

/// backup.json list key -> table, in the phone's field order
pub(crate) const LISTS: &[(&str, &str)] = &[
    ("dailyRecords", "daily_records"),
    ("tasks", "tasks"),
    ("taskSections", "task_sections"),
    ("exercises", "exercises"),
    ("workoutPresets", "workout_presets"),
    ("exerciseTemplates", "exercise_templates"),
    ("diaryNotes", "diary_notes"),
    ("noteTags", "note_tags"),
    ("skincareProducts", "skincare_products"),
    ("skincareRoutines", "skincare_routines"),
    ("foodItems", "food_items"),
];
/// Written after the spaces and settings, like the phone does
pub(crate) const LATE_LISTS: &[(&str, &str)] = &[
    ("habits", "habits"),
    ("habitChecks", "habit_checks"),
    ("fastingSessions", "fasting_sessions"),
    ("birthdays", "birthdays"),
];
/// Old top-level settings (backups made before every setting was in `preferences`)
pub(crate) const SCALARS: &[(&str, &str, &str, &str)] = &[
    ("targetCalories", "target_calories", "int", "2800"),
    ("targetProtein", "target_protein", "int", "140"),
    ("targetCarbs", "target_carbs", "int", "350"),
    ("targetFats", "target_fats", "int", "75"),
    ("defaultWaterIncrement", "default_water_ml", "int", "250"),
    ("appTheme", "app_theme", "string", "System"),
    ("isBiometricEnabled", "biometric_enabled", "bool", "true"),
    ("dayRolloverHour", "day_rollover_hour", "int", "2"),
];
/// backup.json key -> settings store
pub(crate) const STORES: &[(&str, &str)] = &[("preferences", "prefs"), ("templatePrefs", "templates"), ("reminderPrefs", "reminders")];
pub(crate) const SPACE_FIELDS: &[&str] = &["id", "title", "icon", "bannerUrl", "updatedAt", "isPinned", "tagsJson", "isPrivate", "isDeleted", "deletedAt"];
const BACKUP_VERSION: i64 = 2;

pub(crate) fn is_media_name(name: &str) -> bool {
    name.starts_with("media_") && !name.contains(['/', '\\']) && !name.contains("..")
}

pub fn build_json(conn: &Connection) -> Result<Value, String> {
    let mut out = Map::new();
    out.insert("backupVersion".into(), json!(BACKUP_VERSION));
    let all = db::Query::default();
    for (key, table) in LISTS {
        let rows = if *table == "food_items" {
            // Built-in foods come with the app; only your own are backed up (as on the phone)
            db::list(conn, table, &db::Query { eq: Map::from_iter([("isUserCreated".into(), json!(true))]), ..Default::default() })?
        } else {
            db::list(conn, table, &all)?
        };
        out.insert((*key).into(), Value::Array(rows));
    }
    let mut spaces = vec![];
    for mut s in db::list(conn, "notion_spaces", &all)? {
        let id = s["id"].as_str().unwrap_or_default().to_string();
        s["blocks"] = db::space_blocks(conn, &id)?;
        spaces.push(s);
    }
    out.insert("notionSpaces".into(), Value::Array(spaces));

    let prefs = db::prefs(conn, "prefs")?;
    let pref = |k: &str| prefs.iter().find(|p| p["key"] == k).and_then(|p| p["value"].as_str().map(String::from));
    for (field, key, typ, default) in SCALARS {
        let raw = pref(key).unwrap_or_else(|| default.to_string());
        out.insert(
            (*field).into(),
            match *typ {
                "int" => json!(raw.parse::<i64>().unwrap_or_default()),
                "bool" => json!(raw == "true"),
                _ => json!(raw),
            },
        );
    }
    for (field, store) in STORES {
        out.insert((*field).into(), Value::Array(db::prefs(conn, store)?));
    }
    for (key, table) in LATE_LISTS {
        out.insert((*key).into(), Value::Array(db::list(conn, table, &all)?));
    }
    Ok(Value::Object(out))
}

pub fn export_zip(conn: &Connection, media_dir: &Path, dest: &Path) -> Result<(), String> {
    let json = build_json(conn)?;
    let tmp = dest.with_extension("part");
    {
        let mut zip = zip::ZipWriter::new(fs::File::create(&tmp).map_err(e)?);
        let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        zip.start_file("backup.json", opts).map_err(e)?;
        zip.write_all(serde_json::to_string(&json).map_err(e)?.as_bytes()).map_err(e)?;
        if let Ok(dir) = fs::read_dir(media_dir) {
            for f in dir.flatten() {
                let name = f.file_name().to_string_lossy().into_owned();
                if is_media_name(&name) && f.path().is_file() {
                    zip.start_file(format!("media/{name}"), opts).map_err(e)?;
                    zip.write_all(&fs::read(f.path()).map_err(e)?).map_err(e)?;
                }
            }
        }
        zip.finish().map_err(e)?;
    }
    fs::rename(&tmp, dest).map_err(e)
}

pub struct ImportResult {
    pub rows: usize,
    pub media: usize,
}

/// A backup's contents: backup.json's top level and the media files (name, bytes).
pub struct Backup {
    pub root: Map<String, Value>,
    pub media: Vec<(String, Vec<u8>)>,
}

/// Reads a backup (a ZIP, or a bare backup.json from older phone versions) without changing anything.
pub fn read_backup(src: &Path) -> Result<Backup, String> {
    let bytes = fs::read(src).map_err(e)?;
    let mut media: Vec<(String, Vec<u8>)> = vec![];
    let text = if bytes.starts_with(b"PK") {
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(&bytes)).map_err(e)?;
        let mut text = None;
        for i in 0..zip.len() {
            let mut f = zip.by_index(i).map_err(e)?;
            let name = f.name().map_err(e)?.to_string();
            if name == "backup.json" {
                let mut s = String::new();
                f.read_to_string(&mut s).map_err(e)?;
                text = Some(s);
            } else if let Some(file) = name.strip_prefix("media/").filter(|n| is_media_name(n)) {
                let mut buf = vec![];
                f.read_to_end(&mut buf).map_err(e)?;
                media.push((file.to_string(), buf));
            }
        }
        text.ok_or("This ZIP has no backup.json, so it isn't a Loom backup")?
    } else {
        String::from_utf8(bytes).map_err(|_| "This file isn't a Loom backup")?
    };
    let root: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|err| format!("The backup can't be read: {err}"))?;
    let root = root.as_object().ok_or("The backup can't be read")?;
    if !LISTS.iter().chain(LATE_LISTS).any(|(k, _)| root.contains_key(*k)) && !root.contains_key("notionSpaces") {
        return Err("This file isn't a Loom backup".into());
    }
    Ok(Backup { root: root.clone(), media })
}

/// Copies the backup's media files that aren't on this computer yet (names are unique per file).
pub fn add_media(media_dir: &Path, media: &[(String, Vec<u8>)]) -> Result<usize, String> {
    fs::create_dir_all(media_dir).map_err(e)?;
    let mut n = 0;
    for (name, data) in media {
        let dest = media_dir.join(name);
        if !dest.exists() {
            fs::write(dest, data).map_err(e)?;
            n += 1;
        }
    }
    Ok(n)
}

/// Replaces everything with the backup.
pub fn import(conn: &mut Connection, media_dir: &Path, src: &Path) -> Result<ImportResult, String> {
    let Backup { root, media } = read_backup(src)?;
    let root = &root;

    let tx = conn.transaction().map_err(e)?;
    // Old rows out (built-in foods stay)
    for (_, table) in LISTS.iter().chain(LATE_LISTS) {
        let sql = if *table == "food_items" { "DELETE FROM food_items WHERE isUserCreated = 1".into() } else { format!("DELETE FROM `{table}`") };
        tx.execute(&sql, []).map_err(e)?;
    }
    tx.execute_batch("DELETE FROM notion_spaces; DELETE FROM space_blocks;").map_err(e)?;

    let mut rows = 0;
    for (key, table) in LISTS.iter().chain(LATE_LISTS) {
        for item in root.get(*key).and_then(Value::as_array).into_iter().flatten() {
            if let Some(obj) = item.as_object() {
                let mut obj = obj.clone();
                if *table == "food_items" {
                    obj.insert("isUserCreated".into(), json!(true));
                }
                // The phone's ids are kept (tasks point at section ids, checks at habit ids…)
                db::save(&tx, table, &obj)?;
                rows += 1;
            }
        }
    }
    for s in root.get("notionSpaces").and_then(Value::as_array).into_iter().flatten() {
        let Some(s) = s.as_object() else { continue };
        let Some(id) = s.get("id").and_then(Value::as_str) else { continue };
        let row: Map<String, Value> = SPACE_FIELDS.iter().filter_map(|k| s.get(*k).map(|v| ((*k).to_string(), v.clone()))).collect();
        db::save(&tx, "notion_spaces", &row)?;
        let blocks = match s.get("blocks") {
            Some(b @ Value::Array(_)) => b.clone(),
            _ => s.get("blocksJson").and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or(json!([])),
        };
        db::set_space_blocks(&tx, id, &blocks)?;
        rows += 1;
    }
    for (field, store) in STORES {
        if let Some(list) = root.get(*field).and_then(Value::as_array) {
            tx.execute("DELETE FROM prefs WHERE store = ?", [store]).map_err(e)?;
            for p in list {
                if let (Some(k), Some(t), Some(v)) = (p["key"].as_str(), p["type"].as_str(), p["value"].as_str()) {
                    db::set_pref(&tx, store, k, t, Some(v))?;
                }
            }
        }
    }
    if root.get("preferences").map_or(true, Value::is_null) {
        for (field, key, typ, _) in SCALARS {
            if let Some(v) = root.get(*field).filter(|v| !v.is_null()) {
                let text = v.as_str().map(String::from).unwrap_or_else(|| v.to_string());
                db::set_pref(&tx, "prefs", key, typ, Some(&text))?;
            }
        }
    }
    tx.commit().map_err(e)?;
    // The data here was replaced: the next sync with the phone matches everything again
    crate::sync::store::reset(conn)?;

    fs::create_dir_all(media_dir).map_err(e)?;
    for (name, data) in &media {
        fs::write(media_dir.join(name), data).map_err(e)?;
    }
    Ok(ImportResult { rows, media: media.len() })
}

/// Keeps the newest safety copies (written before an import replaces everything).
/// Deletes every log, task, entry, space and setting (built-in foods and the laptop's own window
/// settings stay) and the copied photos. The caller writes a safety copy first.
pub fn erase_all(conn: &mut Connection, media_dir: &Path) -> Result<(), String> {
    let tx = conn.transaction().map_err(e)?;
    for (_, table) in LISTS.iter().chain(LATE_LISTS) {
        let sql = if *table == "food_items" { "DELETE FROM food_items WHERE isUserCreated = 1".into() } else { format!("DELETE FROM `{table}`") };
        tx.execute(&sql, []).map_err(e)?;
    }
    tx.execute_batch("DELETE FROM notion_spaces; DELETE FROM space_blocks; DELETE FROM prefs WHERE store IN ('prefs', 'templates', 'reminders');")
        .map_err(e)?;
    tx.commit().map_err(e)?;
    crate::sync::store::reset(conn)?;
    if let Ok(dir) = fs::read_dir(media_dir) {
        for f in dir.flatten() {
            if is_media_name(&f.file_name().to_string_lossy()) {
                let _ = fs::remove_file(f.path());
            }
        }
    }
    Ok(())
}

pub fn write_safety_copy(conn: &Connection, media_dir: &Path, dir: &Path, label: &str) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(e)?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(e)?.as_millis();
    export_zip(conn, media_dir, &dir.join(format!("{label}-{stamp}.zip")))?;
    prune_safety_copies(dir);
    Ok(())
}

/// Keeps the five newest safety copies, oldest by their time stamp (not their name, so a new
/// "pre-erase" copy isn't taken for older than "pre-import" ones). Other files are never touched.
fn prune_safety_copies(dir: &Path) {
    let stamp = |p: &Path| -> Option<u128> {
        let name = p.file_stem()?.to_str()?;
        let rest = name.strip_prefix("pre-import-").or_else(|| name.strip_prefix("pre-erase-")).or_else(|| name.strip_prefix("pre-sync-"))?;
        rest.parse().ok()
    };
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut copies: Vec<(u128, std::path::PathBuf)> = entries
        .flatten()
        .map(|f| f.path())
        .filter(|p| p.extension().is_some_and(|x| x == "zip"))
        .filter_map(|p| stamp(&p).map(|t| (t, p)))
        .collect();
    copies.sort();
    while copies.len() > 5 {
        let _ = fs::remove_file(copies.remove(0).1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_newest_safety_copies_by_time_and_nothing_else() {
        let dir = std::env::temp_dir().join(format!("loom-safety-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for t in 1..=6 {
            fs::write(dir.join(format!("pre-import-{t}.zip")), b"x").unwrap();
        }
        fs::write(dir.join("pre-erase-7.zip"), b"x").unwrap();
        fs::write(dir.join("Loom_Backup_mine.zip"), b"x").unwrap();
        prune_safety_copies(&dir);
        let mut names: Vec<String> = fs::read_dir(&dir).unwrap().flatten().map(|f| f.file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["Loom_Backup_mine.zip", "pre-erase-7.zip", "pre-import-4.zip", "pre-import-5.zip", "pre-import-6.zip", "pre-import-3.zip"].iter().map(|s| s.to_string()).collect::<std::collections::BTreeSet<_>>().into_iter().collect::<Vec<_>>());
        let _ = fs::remove_dir_all(&dir);
    }

    fn backup_json() -> Value {
        json!({
            "backupVersion": 2,
            "dailyRecords": [{"dateId": "2026-12-12", "waterIntakeMl": 750, "calories": 1200, "protein": 80, "carbs": 100, "fats": 30,
                "completedSkincareRoutinesJson": "[\"Morning\"]", "completedSkincareStepsJson": "[]", "consumedFoodsJson": "[]",
                "waterLogsJson": "[]", "diaryEntry": "", "weightLogKg": 66.5, "sleepHours": 7.5, "sleepRating": 0,
                "measurementsJson": "{}", "completedSupplementsJson": "[]", "waterGoalMl": 3000}],
            "tasks": [{"id": 2, "title": "Thesis Project", "description": "", "targetDate": "", "isCompleted": false, "status": "IN PROGRESS",
                "priority": 5, "tagsJson": "[]", "sectionId": 7, "subtasksJson": "[]", "isRecurring": false, "recurringInterval": "NONE", "completionDateMillis": 0}],
            "taskSections": [{"id": 7, "name": "Next Task", "orderIndex": 1}],
            "workoutPresets": [{"id": 3, "presetName": "PPL – Push", "exercises": [{"name": "Bench Press", "sets": 4, "reps": 8, "weight": 0.0,
                "weightListJson": "[]", "isTimeBased": false, "durationInSeconds": 0}]}],
            "foodItems": [{"id": 9001, "name": "My shake", "servingUnit": "1 glass", "calories": 400.0, "protein": 40.0, "carbs": 30.0, "fats": 10.0, "isUserCreated": true}],
            "notionSpaces": [{"id": "s1", "title": "Voice", "icon": "🎤", "bannerUrl": "", "updatedAt": 5, "isPinned": false, "tagsJson": "[]",
                "isPrivate": false, "isDeleted": false, "deletedAt": 0, "blocks": [{"id": "b1", "type": "TEXT", "content": "سلام", "children": []}]}],
            "preferences": [{"key": "target_calories", "type": "int", "value": "3122"}],
            "reminderPrefs": [],
            "habits": [{"id": 1, "name": "Gym", "emoji": "🏋️", "area": "Body", "timeOfDay": "Afternoon", "daysOfWeek": "SAT,MON",
                "orderIndex": 0, "archived": false, "createdAt": 1}],
            "habitChecks": [{"habitId": 1, "dateId": "2026-12-12"}]
        })
    }

    #[test]
    fn erase_removes_everything_but_built_in_foods_and_window_settings() {
        let dir = std::env::temp_dir().join(format!("loom-erase-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();
        let src = dir.join("in.zip");
        {
            let mut zip = zip::ZipWriter::new(fs::File::create(&src).unwrap());
            let o = zip::write::SimpleFileOptions::default();
            zip.start_file("backup.json", o).unwrap();
            zip.write_all(backup_json().to_string().as_bytes()).unwrap();
            zip.start_file("media/media_1.jpg", o).unwrap();
            zip.write_all(b"jpg").unwrap();
            zip.finish().unwrap();
        }
        let media = dir.join("media");
        import(&mut conn, &media, &src).unwrap();
        db::set_pref(&conn, "laptop", "sidebar_collapsed", "bool", Some("true")).unwrap();
        erase_all(&mut conn, &media).unwrap();
        let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
        for t in ["daily_records", "tasks", "habits", "habit_checks", "workout_presets", "notion_spaces"] {
            assert_eq!(count(&format!("SELECT count(*) FROM {t}")), 0, "{t}");
        }
        assert_eq!(count("SELECT count(*) FROM food_items WHERE isUserCreated = 1"), 0);
        assert!(count("SELECT count(*) FROM food_items") > 7000);
        assert_eq!(count("SELECT count(*) FROM prefs WHERE store = 'prefs'"), 0);
        assert_eq!(count("SELECT count(*) FROM prefs WHERE store = 'laptop'"), 1);
        assert!(!media.join("media_1.jpg").exists());
        drop(conn);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn import_then_export_keeps_the_data() {
        let dir = std::env::temp_dir().join(format!("loom-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();
        let builtin: i64 = conn.query_row("SELECT count(*) FROM food_items", [], |r| r.get(0)).unwrap();
        assert!(builtin > 7000);

        let src = dir.join("in.zip");
        {
            let mut zip = zip::ZipWriter::new(fs::File::create(&src).unwrap());
            let o = zip::write::SimpleFileOptions::default();
            zip.start_file("backup.json", o).unwrap();
            zip.write_all(backup_json().to_string().as_bytes()).unwrap();
            zip.start_file("media/media_1.jpg", o).unwrap();
            zip.write_all(b"jpg").unwrap();
            zip.start_file("media/../evil", o).unwrap();
            zip.write_all(b"x").unwrap();
            zip.finish().unwrap();
        }
        let media = dir.join("media");
        let r = import(&mut conn, &media, &src).unwrap();
        assert_eq!(r.media, 1);
        assert!(media.join("media_1.jpg").is_file());

        let out = build_json(&conn).unwrap();
        let input = backup_json();
        for key in ["dailyRecords", "tasks", "taskSections", "workoutPresets", "habits", "habitChecks", "foodItems"] {
            assert_eq!(out[key], input[key], "{key}");
        }
        assert_eq!(out["notionSpaces"][0]["blocks"], input["notionSpaces"][0]["blocks"]);
        assert_eq!(out["targetCalories"], json!(3122));
        assert_eq!(out["preferences"], input["preferences"]);

        // Built-in foods stay, our food is searchable
        let n: i64 = conn.query_row("SELECT count(*) FROM food_items", [], |r| r.get(0)).unwrap();
        assert_eq!(n, builtin + 1);
        assert_eq!(db::search_foods(&conn, "my sha", 5, "all").unwrap()[0]["name"], "My shake");

        // English foods are there too, and the language filter keeps them apart
        let en = db::search_foods(&conn, "egg fried", 10, "en").unwrap();
        assert!(!en.is_empty() && en.iter().all(|f| f["id"].as_i64().unwrap() >= db::ENGLISH_FOODS_FROM), "{en:?}");
        let fa = db::search_foods(&conn, "آب", 10, "fa").unwrap();
        assert!(!fa.is_empty() && fa.iter().all(|f| f["id"].as_i64().unwrap() < db::ENGLISH_FOODS_FROM));
        assert!(db::search_foods(&conn, "آب", 10, "en").unwrap().is_empty());
        // Built-in English foods never go into a backup
        assert!(build_json(&conn).unwrap()["foodItems"].as_array().unwrap().iter().all(|f| f["isUserCreated"] == json!(true)));

        // Importing again replaces, never duplicates
        import(&mut conn, &media, &src).unwrap();
        assert_eq!(build_json(&conn).unwrap()["tasks"].as_array().unwrap().len(), 1);

        // A laptop export round-trips
        export_zip(&conn, &media, &dir.join("out.zip")).unwrap();
        import(&mut conn, &media, &dir.join("out.zip")).unwrap();
        assert_eq!(build_json(&conn).unwrap(), out);
        drop(conn);
        let _ = fs::remove_dir_all(&dir);
    }
}

/// Checks a real phone backup end to end: `LOOM_REAL_BACKUP=<zip> cargo test real_backup -- --ignored --nocapture`
#[cfg(test)]
mod real_backup {
    use super::*;

    #[test]
    #[ignore]
    fn real_backup_round_trips() {
        let Some(src) = std::env::var_os("LOOM_REAL_BACKUP") else { return };
        let src = std::path::PathBuf::from(src);
        let dir = std::env::temp_dir().join(format!("loom-real-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();

        // The original backup.json
        let mut zip = zip::ZipArchive::new(fs::File::open(&src).unwrap()).unwrap();
        let mut text = String::new();
        zip.by_name("backup.json").unwrap().read_to_string(&mut text).unwrap();
        let original: Value = serde_json::from_str(&text).unwrap();

        let media = dir.join("media");
        let r = import(&mut conn, &media, &src).unwrap();
        println!("imported {} items, {} media files", r.rows, r.media);
        let out = build_json(&conn).unwrap();

        let mut problems = 0;
        for (key, value) in original.as_object().unwrap() {
            let Some(list) = value.as_array() else { continue };
            let back = out[key].as_array().map(|a| a.len()).unwrap_or(0);
            // Order doesn't matter (the phone lists rows in its own order): compare as sorted sets
            // Field order inside a row doesn't matter either
            fn canonical(v: &Value) -> String {
                match v {
                    Value::Object(m) => {
                        let mut keys: Vec<_> = m.keys().collect();
                        keys.sort();
                        let parts: Vec<String> = keys.iter().map(|k| format!("{k:?}:{}", canonical(&m[*k]))).collect();
                        format!("{{{}}}", parts.join(","))
                    }
                    Value::Array(a) => format!("[{}]", a.iter().map(canonical).collect::<Vec<_>>().join(",")),
                    other => other.to_string(),
                }
            }
            let sorted = |v: &Value| {
                let mut items: Vec<String> = v.as_array().into_iter().flatten().map(canonical).collect();
                items.sort();
                items
            };
            let same = sorted(&out[key]) == sorted(value);
            println!("{key:<20} {:>4} -> {:>4}  {}", list.len(), back, if same { "identical" } else { "DIFFERENT" });
            if !same {
                problems += 1;
                // Show what differs, matching rows by their id-like field
                let id = |x: &Value| ["id", "dateId", "name", "key"].iter().find_map(|k| x.get(*k).map(|v| v.to_string())).unwrap_or_default();
                for a in list {
                    let b = out[key].as_array().into_iter().flatten().find(|b| id(b) == id(a));
                    match b {
                        None => println!("    missing: {}", id(a)),
                        Some(b) if b != a => {
                            for (k, v) in a.as_object().into_iter().flatten() {
                                if b.get(k) != Some(v) {
                                    let short = |x: String| x.chars().take(120).collect::<String>();
                                    println!("    {} {k}: {} -> {}", id(a), short(v.to_string()), short(b.get(k).map(|x| x.to_string()).unwrap_or("(missing)".into())));
                                }
                            }
                            for k in b.as_object().into_iter().flatten().map(|(k, _)| k) {
                                if a.get(k).is_none() {
                                    println!("    {} extra field {k}", id(a));
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
        for key in ["targetCalories", "targetProtein", "dayRolloverHour", "appTheme"] {
            println!("{key:<20} {} -> {}", original[key], out[key]);
        }
        // Media files byte for byte
        for i in 0..zip.len() {
            let mut f = zip.by_index(i).unwrap();
            if let Some(name) = f.name().unwrap().strip_prefix("media/").map(String::from) {
                let mut a = vec![];
                f.read_to_end(&mut a).unwrap();
                assert_eq!(fs::read(media.join(&name)).unwrap(), a, "media {name}");
            }
        }
        drop(conn);
        let _ = fs::remove_dir_all(&dir);
        assert_eq!(problems, 0, "some lists changed");
    }
}
