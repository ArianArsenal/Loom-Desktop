//! Importing a backup on top of what's already here, area by area. For each area the user picks:
//! - "both": add what's new from the file, skipping exact duplicates; same-day logs are combined and
//!   things that match by name (sections, habits, exercises, tags…) are shared, not doubled;
//! - "mine": the file's part is ignored;
//! - "theirs": this area is replaced by the file's.
//! The full "replace everything" import stays in backup.rs.

use crate::backup::{self, Backup, SCALARS, SPACE_FIELDS};
use crate::db::{self, e};
use rusqlite::{Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::path::Path;

/// key, label, the backup.json lists it holds (the first is the one counted)
pub const AREAS: &[(&str, &str, &[&str])] = &[
    ("tasks", "Tasks", &["tasks", "taskSections"]),
    ("habits", "Habits", &["habits", "habitChecks"]),
    ("workouts", "Workout logs", &["exercises"]),
    ("library", "Exercise library", &["exerciseTemplates"]),
    ("routines", "Workout routines", &["workoutPresets"]),
    ("days", "Daily logs: meals, water, sleep, weight", &["dailyRecords", "foodItems"]),
    ("skincare", "Skincare", &["skincareRoutines", "skincareProducts"]),
    ("diary", "Journal", &["diaryNotes", "noteTags"]),
    ("spaces", "Spaces", &["notionSpaces", "templatePrefs"]),
    ("birthdays", "Birthdays", &["birthdays"]),
    ("fasting", "Fasting", &["fastingSessions"]),
    ("settings", "Settings, goals and supplements", &["preferences", "reminderPrefs"]),
];

/// backup.json list -> table
fn table_of(list: &str) -> Option<&'static str> {
    backup::LISTS.iter().chain(backup::LATE_LISTS).find(|(k, _)| *k == list).map(|(_, t)| *t)
}

fn items<'a>(root: &'a Map<String, Value>, key: &str) -> Vec<&'a Map<String, Value>> {
    root.get(key).and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_object).collect()
}
fn s<'a>(m: &'a Map<String, Value>, k: &str) -> &'a str {
    m.get(k).and_then(Value::as_str).unwrap_or("")
}
fn n(m: &Map<String, Value>, k: &str) -> f64 {
    m.get(k).and_then(Value::as_f64).unwrap_or(0.0)
}
fn key(t: &str) -> String {
    t.trim().to_lowercase()
}
fn count(conn: &Connection, sql: &str) -> Result<i64, String> {
    conn.query_row(sql, [], |r| r.get(0)).map_err(e)
}
fn all(conn: &Connection, table: &str) -> Result<Vec<Map<String, Value>>, String> {
    Ok(db::list(conn, table, &db::Query::default())?.into_iter().filter_map(|v| v.as_object().cloned()).collect())
}

/// One row of the import dialog.
#[derive(serde::Serialize)]
pub struct AreaCount {
    pub key: &'static str,
    pub label: &'static str,
    pub mine: i64,
    pub file: i64,
}

fn file_count(root: &Map<String, Value>, area: &str, lists: &[&str]) -> i64 {
    match area {
        "settings" => root.get("preferences").and_then(Value::as_array).map_or_else(
            || SCALARS.iter().filter(|(f, ..)| root.get(*f).is_some_and(|v| !v.is_null())).count(),
            Vec::len,
        ) as i64,
        "days" => items(root, "dailyRecords").len() as i64 + items(root, "foodItems").len() as i64,
        "skincare" => items(root, "skincareRoutines").len() as i64 + items(root, "skincareProducts").len() as i64,
        _ => items(root, lists[0]).len() as i64,
    }
}

fn mine_count(conn: &Connection, area: &str) -> Result<i64, String> {
    count(
        conn,
        match area {
            "tasks" => "SELECT COUNT(*) FROM tasks",
            "habits" => "SELECT COUNT(*) FROM habits",
            "workouts" => "SELECT COUNT(*) FROM exercises",
            "library" => "SELECT COUNT(*) FROM exercise_templates",
            "routines" => "SELECT COUNT(*) FROM workout_presets",
            "days" => "SELECT (SELECT COUNT(*) FROM daily_records) + (SELECT COUNT(*) FROM food_items WHERE isUserCreated = 1)",
            "skincare" => "SELECT (SELECT COUNT(*) FROM skincare_routines) + (SELECT COUNT(*) FROM skincare_products)",
            "diary" => "SELECT COUNT(*) FROM diary_notes",
            "spaces" => "SELECT COUNT(*) FROM notion_spaces",
            "birthdays" => "SELECT COUNT(*) FROM birthdays",
            "fasting" => "SELECT COUNT(*) FROM fasting_sessions",
            _ => "SELECT COUNT(*) FROM prefs WHERE store = 'prefs'",
        },
    )
}

/// What the file holds and what's here already, per area.
pub fn preview(conn: &Connection, src: &Path) -> Result<Vec<AreaCount>, String> {
    let b = backup::read_backup(src)?;
    AREAS
        .iter()
        .map(|(k, label, lists)| Ok(AreaCount { key: k, label, mine: mine_count(conn, k)?, file: file_count(&b.root, k, lists) }))
        .collect()
}

#[derive(Default, serde::Serialize)]
pub struct MergeResult {
    pub added: usize,
    pub skipped: usize,
    pub combined: usize,
    pub replaced: usize,
    pub media: usize,
}

/// Applies the chosen action to each area. Missing choices mean "both".
pub fn merge(conn: &mut Connection, media_dir: &Path, src: &Path, choices: &HashMap<String, String>) -> Result<MergeResult, String> {
    merge_backup(conn, media_dir, backup::read_backup(src)?, choices)
}

/// `merge` with the backup already read (the app reads it before taking the database).
pub fn merge_backup(conn: &mut Connection, media_dir: &Path, b: Backup, choices: &HashMap<String, String>) -> Result<MergeResult, String> {
    let Backup { root, media } = b;
    let mut r = MergeResult::default();
    let tx = conn.transaction().map_err(e)?;
    for (area, _, lists) in AREAS {
        let choice = choices.get(*area).map(String::as_str).unwrap_or("both");
        match choice {
            "mine" => {}
            "theirs" => replace_area(&tx, &root, area, lists, &mut r)?,
            _ => add_area(&tx, &root, area, &mut r)?,
        }
    }
    tx.commit().map_err(e)?;
    if choices.values().any(|c| c != "mine") || choices.len() < AREAS.len() {
        r.media = backup::add_media(media_dir, &media)?;
    }
    Ok(r)
}

// ---------------------------------------------------------------- "theirs": this area only, replaced

fn replace_area(tx: &Connection, root: &Map<String, Value>, area: &str, lists: &[&str], r: &mut MergeResult) -> Result<(), String> {
    match area {
        "spaces" => {
            tx.execute_batch("DELETE FROM notion_spaces; DELETE FROM space_blocks;").map_err(e)?;
            for sp in items(root, "notionSpaces") {
                insert_space(tx, sp, None, &HashMap::new())?;
                r.replaced += 1;
            }
            replace_store(tx, root, "templatePrefs", "templates")?;
            return Ok(());
        }
        "settings" => {
            replace_store(tx, root, "preferences", "prefs")?;
            replace_store(tx, root, "reminderPrefs", "reminders")?;
            if root.get("preferences").map_or(true, Value::is_null) {
                for (field, k, typ, _) in SCALARS {
                    if let Some(v) = root.get(*field).filter(|v| !v.is_null()) {
                        let text = v.as_str().map(String::from).unwrap_or_else(|| v.to_string());
                        db::set_pref(tx, "prefs", k, typ, Some(&text))?;
                    }
                }
            }
            r.replaced += file_count(root, "settings", lists) as usize;
            return Ok(());
        }
        _ => {}
    }
    for list in lists {
        let Some(table) = table_of(list) else { continue };
        let sql = if table == "food_items" { "DELETE FROM food_items WHERE isUserCreated = 1".to_string() } else { format!("DELETE FROM `{table}`") };
        tx.execute(&sql, []).map_err(e)?;
        for item in items(root, list) {
            let mut row = item.clone();
            if table == "food_items" {
                row.insert("isUserCreated".into(), json!(true));
                row.insert("id".into(), json!(0));
            }
            db::save(tx, table, &row)?;
            r.replaced += 1;
        }
    }
    Ok(())
}

/// A settings store takes the file's list as it is (only when the file has that list).
fn replace_store(tx: &Connection, root: &Map<String, Value>, field: &str, store: &str) -> Result<(), String> {
    let Some(list) = root.get(field).and_then(Value::as_array) else { return Ok(()) };
    tx.execute("DELETE FROM prefs WHERE store = ?", [store]).map_err(e)?;
    for p in list {
        if let (Some(k), Some(t), Some(v)) = (p["key"].as_str(), p["type"].as_str(), p["value"].as_str()) {
            db::set_pref(tx, store, k, t, Some(v))?;
        }
    }
    Ok(())
}

// ---------------------------------------------------------------- "both": add what's new

fn add_area(tx: &Connection, root: &Map<String, Value>, area: &str, r: &mut MergeResult) -> Result<(), String> {
    match area {
        "tasks" => add_tasks(tx, root, r),
        "habits" => add_habits(tx, root, r),
        "workouts" => add_unique(tx, root, "exercises", "exercises", r, |m| {
            format!("{}|{}|{}|{}|{}|{}|{}|{}", s(m, "dateId"), key(s(m, "exerciseName")), n(m, "sets"), n(m, "reps"), n(m, "weight"), s(m, "setLogJson"), m.get("isTimeBased").and_then(Value::as_bool).unwrap_or(false), n(m, "durationInSeconds"))
        }),
        "library" => add_unique(tx, root, "exerciseTemplates", "exercise_templates", r, |m| key(s(m, "name"))),
        "routines" => add_named(tx, root, "workoutPresets", "workout_presets", "presetName", "exercises", r),
        "days" => {
            add_days(tx, root, r)?;
            add_foods(tx, root, r)
        }
        "skincare" => {
            add_unique(tx, root, "skincareProducts", "skincare_products", r, |m| key(s(m, "name")))?;
            add_named(tx, root, "skincareRoutines", "skincare_routines", "name", "productsJson", r)
        }
        "diary" => {
            add_tags(tx, root, r)?;
            add_diary(tx, root, r)
        }
        "spaces" => {
            add_spaces(tx, root, r)?;
            add_store(tx, root, "templatePrefs", "templates")
        }
        "birthdays" => add_unique(tx, root, "birthdays", "birthdays", r, |m| format!("{}|{}|{}|{}", key(s(m, "name")), n(m, "month"), n(m, "day"), s(m, "calendar"))),
        "fasting" => add_unique(tx, root, "fastingSessions", "fasting_sessions", r, |m| format!("{}", n(m, "startMillis"))),
        _ => {
            add_store(tx, root, "preferences", "prefs")?;
            add_store(tx, root, "reminderPrefs", "reminders")?;
            if root.get("preferences").map_or(true, Value::is_null) {
                for (field, k, typ, _) in SCALARS {
                    let have = tx.query_row("SELECT 1 FROM prefs WHERE store = 'prefs' AND key = ?", [k], |_| Ok(())).optional().map_err(e)?.is_some();
                    if let Some(v) = root.get(*field).filter(|v| !v.is_null() && !have) {
                        let text = v.as_str().map(String::from).unwrap_or_else(|| v.to_string());
                        db::set_pref(tx, "prefs", k, typ, Some(&text))?;
                    }
                }
            }
            Ok(())
        }
    }
}

/// New rows (with new ids) for items whose `ident` isn't here yet; the rest are duplicates.
fn add_unique(tx: &Connection, root: &Map<String, Value>, list: &str, table: &str, r: &mut MergeResult, ident: impl Fn(&Map<String, Value>) -> String) -> Result<(), String> {
    let mut have: HashSet<String> = all(tx, table)?.iter().map(&ident).collect();
    for item in items(root, list) {
        if !have.insert(ident(item)) {
            r.skipped += 1;
            continue;
        }
        let mut row = item.clone();
        row.insert("id".into(), json!(0));
        db::save(tx, table, &row)?;
        r.added += 1;
    }
    Ok(())
}

/// Things known by name (routines): the same name with the same contents is a duplicate; the same
/// name with different contents is added as "Name (imported)".
fn add_named(tx: &Connection, root: &Map<String, Value>, list: &str, table: &str, name_col: &str, body_col: &str, r: &mut MergeResult) -> Result<(), String> {
    let mine = all(tx, table)?;
    let mut names: HashMap<String, Vec<Value>> = HashMap::new();
    for m in &mine {
        names.entry(key(s(m, name_col))).or_default().push(m.get(body_col).cloned().unwrap_or(Value::Null));
    }
    for item in items(root, list) {
        let body = item.get(body_col).cloned().unwrap_or(Value::Null);
        let k = key(s(item, name_col));
        let mut row = item.clone();
        row.insert("id".into(), json!(0));
        match names.get(&k) {
            Some(bodies) if bodies.contains(&body) => {
                r.skipped += 1;
                continue;
            }
            Some(_) => {
                row.insert(name_col.into(), json!(format!("{} (imported)", s(item, name_col).trim())));
            }
            None => {}
        }
        names.entry(k).or_default().push(body);
        db::save(tx, table, &row)?;
        r.added += 1;
    }
    Ok(())
}

fn add_tasks(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    // Sections with the same name are shared; others are added at the end
    let mine = all(tx, "task_sections")?;
    let mut by_name: HashMap<String, i64> = mine.iter().map(|m| (key(s(m, "name")), n(m, "id") as i64)).collect();
    let mut order = mine.iter().map(|m| n(m, "orderIndex") as i64).max().unwrap_or(-1);
    let mut section: HashMap<i64, i64> = HashMap::new();
    for item in items(root, "taskSections") {
        let k = key(s(item, "name"));
        let id = match by_name.get(&k) {
            Some(id) => *id,
            None => {
                order += 1;
                let mut row = item.clone();
                row.insert("id".into(), json!(0));
                row.insert("orderIndex".into(), json!(order));
                let id = db::save(tx, "task_sections", &row)?["id"].as_i64().unwrap_or(0);
                by_name.insert(k, id);
                r.added += 1;
                id
            }
        };
        section.insert(n(item, "id") as i64, id);
    }
    let fallback = by_name.values().copied().min().unwrap_or(0);
    let ident = |m: &Map<String, Value>| format!("{}|{}|{}", key(s(m, "title")), s(m, "targetDate"), s(m, "description").trim());
    let mut have: HashSet<String> = all(tx, "tasks")?.iter().map(ident).collect();
    for item in items(root, "tasks") {
        if !have.insert(ident(item)) {
            r.skipped += 1;
            continue;
        }
        let mut row = item.clone();
        row.insert("id".into(), json!(0));
        let sid = section.get(&(n(item, "sectionId") as i64)).copied().unwrap_or(fallback);
        row.insert("sectionId".into(), json!(sid));
        db::save(tx, "tasks", &row)?;
        r.added += 1;
    }
    Ok(())
}

fn add_habits(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    // A habit with the same name is the same habit: its ticks join yours
    let mine = all(tx, "habits")?;
    let mut by_name: HashMap<String, i64> = mine.iter().map(|m| (key(s(m, "name")), n(m, "id") as i64)).collect();
    let mut order = mine.iter().map(|m| n(m, "orderIndex") as i64).max().unwrap_or(-1);
    let mut map: HashMap<i64, i64> = HashMap::new();
    for item in items(root, "habits") {
        let k = key(s(item, "name"));
        let id = match by_name.get(&k) {
            Some(id) => {
                r.skipped += 1;
                *id
            }
            None => {
                order += 1;
                let mut row = item.clone();
                row.insert("id".into(), json!(0));
                row.insert("orderIndex".into(), json!(order));
                let id = db::save(tx, "habits", &row)?["id"].as_i64().unwrap_or(0);
                by_name.insert(k, id);
                r.added += 1;
                id
            }
        };
        map.insert(n(item, "id") as i64, id);
    }
    let mut ins = tx.prepare("INSERT OR IGNORE INTO habit_checks (habitId, dateId) VALUES (?1, ?2)").map_err(e)?;
    for c in items(root, "habitChecks") {
        let Some(hid) = map.get(&(n(c, "habitId") as i64)) else { continue };
        if ins.execute(rusqlite::params![hid, s(c, "dateId")]).map_err(e)? > 0 {
            r.added += 1;
        } else {
            r.skipped += 1;
        }
    }
    Ok(())
}

/// A JSON list stored as text.
fn list_of(text: &str) -> Vec<Value> {
    serde_json::from_str::<Vec<Value>>(text).unwrap_or_default()
}

fn add_days(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    for item in items(root, "dailyRecords") {
        let date = s(item, "dateId");
        let mine = db::list(tx, "daily_records", &db::Query { eq: Map::from_iter([("dateId".into(), json!(date))]), ..Default::default() })?;
        let Some(mine) = mine.first().and_then(Value::as_object) else {
            db::save(tx, "daily_records", item)?;
            r.added += 1;
            continue;
        };
        // Same day on both: combine
        let mut day = mine.clone();
        let mut changed = false;
        // Meals: the file's that aren't here (by id, or same food at the same moment), with their totals
        let mut foods = list_of(s(mine, "consumedFoodsJson"));
        let ident = |f: &Value| (f["id"].as_str().unwrap_or("").to_string(), format!("{}|{}", f["foodName"].as_str().unwrap_or(""), f["timestamp"]));
        let (mut ids, mut sigs): (HashSet<String>, HashSet<String>) = foods.iter().map(ident).unzip();
        for f in list_of(s(item, "consumedFoodsJson")) {
            let (id, sig) = ident(&f);
            if (!id.is_empty() && ids.contains(&id)) || sigs.contains(&sig) {
                continue;
            }
            for k in ["calories", "protein", "carbs", "fats"] {
                let total = day.get(k).and_then(Value::as_f64).unwrap_or(0.0) + f[k].as_f64().unwrap_or(0.0);
                day.insert(k.into(), json!(total.round() as i64));
            }
            ids.insert(id);
            sigs.insert(sig);
            foods.push(f);
            changed = true;
        }
        day.insert("consumedFoodsJson".into(), json!(serde_json::to_string(&foods).map_err(e)?));
        // Drinks: by id, adding to the day's water
        let mut water = list_of(s(mine, "waterLogsJson"));
        let mut wids: HashSet<String> = water.iter().filter_map(|w| w["id"].as_str().map(String::from)).collect();
        for w in list_of(s(item, "waterLogsJson")) {
            let id = w["id"].as_str().unwrap_or("").to_string();
            if !id.is_empty() && !wids.insert(id) {
                continue;
            }
            let ml = w["amountMl"].as_f64().unwrap_or(0.0) * w["hydrationFactor"].as_f64().unwrap_or(1.0);
            day.insert("waterIntakeMl".into(), json!((n(&day, "waterIntakeMl") + ml).round() as i64));
            water.push(w);
            changed = true;
        }
        day.insert("waterLogsJson".into(), json!(serde_json::to_string(&water).map_err(e)?));
        // Ticks: both sets
        for col in ["completedSkincareRoutinesJson", "completedSkincareStepsJson", "completedSupplementsJson"] {
            let mut list = list_of(s(mine, col));
            for v in list_of(s(item, col)) {
                if !list.contains(&v) {
                    list.push(v);
                    changed = true;
                }
            }
            day.insert(col.into(), json!(serde_json::to_string(&list).map_err(e)?));
        }
        // Single values: yours, or the file's where you have none
        for col in ["weightLogKg", "sleepHours", "sleepRating", "waterGoalMl"] {
            if n(&day, col) == 0.0 && n(item, col) != 0.0 {
                day.insert(col.into(), item[col].clone());
                changed = true;
            }
        }
        if s(&day, "diaryEntry").trim().is_empty() && !s(item, "diaryEntry").trim().is_empty() {
            day.insert("diaryEntry".into(), item["diaryEntry"].clone());
            changed = true;
        }
        let mut meas: Map<String, Value> = serde_json::from_str(s(mine, "measurementsJson")).unwrap_or_default();
        let theirs: Map<String, Value> = serde_json::from_str(s(item, "measurementsJson")).unwrap_or_default();
        for (k, v) in theirs {
            if !meas.contains_key(&k) {
                meas.insert(k, v);
                changed = true;
            }
        }
        day.insert("measurementsJson".into(), json!(serde_json::to_string(&meas).map_err(e)?));
        if changed {
            db::save(tx, "daily_records", &day)?;
            r.combined += 1;
        } else {
            r.skipped += 1;
        }
    }
    Ok(())
}

fn add_foods(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    // Your own foods: a name already in the food list (built-in or yours) is a duplicate
    for item in items(root, "foodItems") {
        let exists = tx
            .query_row("SELECT 1 FROM food_items WHERE lower(trim(name)) = ?1 LIMIT 1", [key(s(item, "name"))], |_| Ok(()))
            .optional()
            .map_err(e)?
            .is_some();
        if exists {
            r.skipped += 1;
            continue;
        }
        let mut row = item.clone();
        row.insert("id".into(), json!(0));
        row.insert("isUserCreated".into(), json!(true));
        db::save(tx, "food_items", &row)?;
        r.added += 1;
    }
    Ok(())
}

fn add_tags(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    let mut have: HashSet<String> = all(tx, "note_tags")?.iter().map(|m| key(s(m, "name"))).collect();
    for item in items(root, "noteTags") {
        if have.insert(key(s(item, "name"))) {
            db::save(tx, "note_tags", item)?;
            r.added += 1;
        }
    }
    Ok(())
}

fn add_diary(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    let mine = all(tx, "diary_notes")?;
    let mut by_day: HashMap<String, Map<String, Value>> = mine.iter().filter(|m| !s(m, "dateId").is_empty()).map(|m| (s(m, "dateId").to_string(), m.clone())).collect();
    let same = |a: &Map<String, Value>, b: &Map<String, Value>| s(a, "title") == s(b, "title") && s(a, "blocksJson") == s(b, "blocksJson") && s(a, "content") == s(b, "content");
    let undated: Vec<Map<String, Value>> = mine.iter().filter(|m| s(m, "dateId").is_empty()).cloned().collect();
    for item in items(root, "diaryNotes") {
        let date = s(item, "dateId").to_string();
        let existing = if date.is_empty() { undated.iter().find(|m| same(m, item)).cloned() } else { by_day.get(&date).cloned() };
        let Some(mut note) = existing else {
            let mut row = item.clone();
            row.insert("id".into(), json!(0));
            let id = db::save(tx, "diary_notes", &row)?["id"].clone();
            row.insert("id".into(), id);
            if !date.is_empty() {
                by_day.insert(date, row);
            }
            r.added += 1;
            continue;
        };
        // One entry a day: the file's text goes under yours (locked entries can't be combined)
        let locked = |m: &Map<String, Value>| s(m, "blocksJson").starts_with("enc") || s(m, "title").starts_with("enc");
        if same(&note, item) || locked(&note) || locked(item) {
            r.skipped += 1;
            continue;
        }
        let mut blocks = list_of(s(&note, "blocksJson"));
        let have: HashSet<String> = blocks.iter().filter_map(|b| b["id"].as_str().map(String::from)).collect();
        let mut added = false;
        for mut b in list_of(s(item, "blocksJson")) {
            if blocks.contains(&b) {
                continue;
            }
            if b["id"].as_str().is_some_and(|id| have.contains(id)) {
                b["id"] = json!(format!("imported-{}", b["id"].as_str().unwrap_or_default()));
                // Brought over by an earlier import already
                if blocks.contains(&b) {
                    continue;
                }
            }
            blocks.push(b);
            added = true;
        }
        let mut images = list_of(s(&note, "imagesJson"));
        for i in list_of(s(item, "imagesJson")) {
            if !images.contains(&i) {
                images.push(i);
                added = true;
            }
        }
        if s(&note, "title").trim().is_empty() && !s(item, "title").trim().is_empty() {
            note.insert("title".into(), item["title"].clone());
            added = true;
        }
        if !added {
            r.skipped += 1;
            continue;
        }
        note.insert("blocksJson".into(), json!(serde_json::to_string(&blocks).map_err(e)?));
        note.insert("imagesJson".into(), json!(serde_json::to_string(&images).map_err(e)?));
        db::save(tx, "diary_notes", &note)?;
        by_day.insert(date, note);
        r.combined += 1;
    }
    Ok(())
}

/// Writes a space and its blocks; `new_id` gives it a fresh id, `ids` re-points links to remapped spaces.
fn insert_space(tx: &Connection, sp: &Map<String, Value>, new_id: Option<&str>, ids: &HashMap<String, String>) -> Result<(), String> {
    let mut row: Map<String, Value> = SPACE_FIELDS.iter().filter_map(|k| sp.get(*k).map(|v| ((*k).to_string(), v.clone()))).collect();
    if let Some(id) = new_id {
        row.insert("id".into(), json!(id));
    }
    let id = s(&row, "id").to_string();
    db::save(tx, "notion_spaces", &row)?;
    let mut blocks = match sp.get("blocks") {
        Some(b @ Value::Array(_)) => b.clone(),
        _ => sp.get("blocksJson").and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or(json!([])),
    };
    relink(&mut blocks, ids);
    db::set_space_blocks(tx, &id, &blocks)
}

/// Links (space links, database cells…) to a space that got a new id follow it.
fn relink(v: &mut Value, ids: &HashMap<String, String>) {
    match v {
        Value::String(t) => {
            if let Some(n) = ids.get(t.as_str()) {
                *t = n.clone();
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|x| relink(x, ids)),
        Value::Object(o) => o.values_mut().for_each(|x| relink(x, ids)),
        _ => {}
    }
}

fn add_spaces(tx: &Connection, root: &Map<String, Value>, r: &mut MergeResult) -> Result<(), String> {
    let blocks_of = |sp: &Map<String, Value>| match sp.get("blocks") {
        Some(b @ Value::Array(_)) => b.clone(),
        _ => sp.get("blocksJson").and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or(json!([])),
    };
    // What's here: id -> (title, blocks)
    let mut here: Vec<(String, String, Value)> = vec![];
    for m in all(tx, "notion_spaces")? {
        let id = s(&m, "id").to_string();
        let blocks = db::space_blocks(tx, &id)?;
        here.push((id, s(&m, "title").to_string(), blocks));
    }
    let find = |title: &str, blocks: &Value, here: &[(String, String, Value)]| here.iter().find(|(_, t, b)| t == title && b == blocks).map(|(id, ..)| id.clone());
    let spaces = items(root, "notionSpaces");
    // 1. Spaces already here (the same title and blocks, under any id): links to them point there
    let mut ids: HashMap<String, String> = HashMap::new();
    let mut done: HashSet<String> = HashSet::new();
    for sp in &spaces {
        let id = s(sp, "id").to_string();
        if let Some(found) = find(s(sp, "title"), &blocks_of(sp), &here) {
            if found != id {
                ids.insert(id.clone(), found);
            }
            done.insert(id);
        }
    }
    // 2. The rest: a new id where yours already uses theirs (links follow), unless, with links
    //    re-pointed, the space turns out to be here already
    for sp in &spaces {
        let id = s(sp, "id").to_string();
        if !done.contains(&id) && here.iter().any(|(h, ..)| *h == id) {
            ids.insert(id, uuid());
        }
    }
    for sp in spaces {
        let id = s(sp, "id").to_string();
        if done.contains(&id) {
            r.skipped += 1;
            continue;
        }
        let mut blocks = blocks_of(sp);
        relink(&mut blocks, &ids);
        if find(s(sp, "title"), &blocks, &here).is_some() {
            r.skipped += 1;
            continue;
        }
        let new_id = ids.get(&id).cloned();
        insert_space(tx, sp, new_id.as_deref(), &ids)?;
        here.push((new_id.unwrap_or(id), s(sp, "title").to_string(), blocks));
        r.added += 1;
    }
    Ok(())
}

/// A random id in the phone's UUID form.
fn uuid() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// Settings you don't have yet come from the file; yours stay as they are.
fn add_store(tx: &Connection, root: &Map<String, Value>, field: &str, store: &str) -> Result<(), String> {
    let Some(list) = root.get(field).and_then(Value::as_array) else { return Ok(()) };
    for p in list {
        let (Some(k), Some(t), Some(v)) = (p["key"].as_str(), p["type"].as_str(), p["value"].as_str()) else { continue };
        let mine: Option<String> = tx.query_row("SELECT value FROM prefs WHERE store = ?1 AND key = ?2", [store, k], |r| r.get(0)).optional().map_err(e)?;
        match mine {
            None => db::set_pref(tx, store, k, t, Some(v))?,
            // Lists (e.g. saved layouts): both, without doubles
            Some(m) => {
                if let (Ok(Value::Array(mut a)), Ok(Value::Array(b))) = (serde_json::from_str::<Value>(&m), serde_json::from_str::<Value>(v)) {
                    let before = a.len();
                    for x in b {
                        if !a.contains(&x) {
                            a.push(x);
                        }
                    }
                    if a.len() != before {
                        db::set_pref(tx, store, k, t, Some(&serde_json::to_string(&a).map_err(e)?))?;
                    }
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(conn: &Connection, sql: &str) -> Vec<String> {
        let mut st = conn.prepare(sql).unwrap();
        st.query_map([], |r| r.get::<_, String>(0)).unwrap().map(Result::unwrap).collect()
    }

    #[test]
    fn adds_on_top_per_area() {
        let dir = std::env::temp_dir().join(format!("loom-merge-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();
        // Your data
        conn.execute_batch(
            r#"
            INSERT INTO exercise_templates (id, name, category) VALUES (1, 'Bench Press', 'Chest'), (2, 'Jaw Exercise', '');
            INSERT INTO task_sections (id, name, orderIndex) VALUES (1, 'Uni', 0);
            INSERT INTO tasks (id, title, description, targetDate, isCompleted, status, priority, tagsJson, sectionId, subtasksJson, isRecurring, recurringInterval, completionDateMillis)
              VALUES (1, 'Essay', '', '2026-01-02', 0, 'TO DO', 1, '[]', 1, '[]', 0, 'NONE', 0);
            INSERT INTO habits (id, name, emoji, area, timeOfDay, daysOfWeek, orderIndex, archived, createdAt) VALUES (1, 'Read', '📖', 'Mind', 'Evening', '', 0, 0, 0);
            INSERT INTO habit_checks (habitId, dateId) VALUES (1, '2026-01-01');
            INSERT INTO daily_records (dateId, waterIntakeMl, calories, protein, carbs, fats, completedSkincareRoutinesJson, completedSkincareStepsJson, consumedFoodsJson, waterLogsJson, diaryEntry, weightLogKg, sleepHours, sleepRating, measurementsJson, completedSupplementsJson, waterGoalMl)
              VALUES ('2026-01-01', 250, 100, 10, 10, 1, '["Morning"]', '[]', '[{"id":"f1","foodName":"Oats","calories":100,"protein":10,"carbs":10,"fats":1,"timestamp":1}]', '[{"id":"w1","amountMl":250,"hydrationFactor":1.0}]', '', 70.0, 0, 0, '{}', '[]', 0);
            INSERT INTO diary_notes (id, title, content, timestamp, tag, imageUri, imagesJson, blocksJson, isFavorite, isPrivate, isPinned, isChecklistMode, dateId, mood, feelingsJson)
              VALUES (1, 'Mine', '', 0, 'Personal', NULL, '[]', '[{"id":"a","type":"text","content":"my day"}]', 0, 0, 0, 0, '2026-01-01', 3, '[]');
            INSERT INTO fasting_sessions (id, startMillis, endMillis, goalHours) VALUES (1, 10, 20, 16);
            INSERT INTO birthdays (id, name, calendar, month, day, year, note, remindDaysBefore, createdAt) VALUES (1, 'Mum', 'Gregorian', 5, 1, NULL, '', 0, 0);
            INSERT INTO notion_spaces (id, title, icon, bannerUrl, updatedAt, isPinned, tagsJson, isPrivate, isDeleted, deletedAt) VALUES ('S', 'Mine', '📄', '', 0, 0, '[]', 0, 0, 0);
            "#,
        )
        .unwrap();
        db::set_space_blocks(&conn, "S", &json!([{"id": "b", "type": "TEXT", "content": "mine"}])).unwrap();
        db::set_pref(&conn, "prefs", "target_calories", "int", Some("2000")).unwrap();
        db::set_pref(&conn, "prefs", "favorite_foods", "stringSet", Some(r#"["Oats"]"#)).unwrap();

        // The file
        let file = json!({
            "backupVersion": 2,
            "exerciseTemplates": [{"id": 9, "name": "bench press", "category": "Chest"}, {"id": 10, "name": "Squat", "category": "Legs"}],
            "taskSections": [{"id": 7, "name": "uni", "orderIndex": 0}, {"id": 8, "name": "Work", "orderIndex": 1}],
            "tasks": [
                {"id": 3, "title": "Essay", "description": "", "targetDate": "2026-01-02", "isCompleted": false, "status": "TO DO", "priority": 1, "tagsJson": "[]", "sectionId": 7, "subtasksJson": "[]", "isRecurring": false, "recurringInterval": "NONE", "completionDateMillis": 0},
                {"id": 4, "title": "Report", "description": "", "targetDate": "", "isCompleted": false, "status": "TO DO", "priority": 1, "tagsJson": "[]", "sectionId": 8, "subtasksJson": "[]", "isRecurring": false, "recurringInterval": "NONE", "completionDateMillis": 0}
            ],
            "habits": [
                {"id": 5, "name": "read", "emoji": "📖", "area": "Mind", "timeOfDay": "Evening", "daysOfWeek": "", "orderIndex": 0, "archived": false, "createdAt": 0},
                {"id": 6, "name": "Gym", "emoji": "🏋", "area": "Body", "timeOfDay": "Any", "daysOfWeek": "", "orderIndex": 1, "archived": false, "createdAt": 0}
            ],
            "habitChecks": [{"habitId": 5, "dateId": "2026-01-01"}, {"habitId": 5, "dateId": "2026-01-02"}, {"habitId": 6, "dateId": "2026-01-01"}],
            "dailyRecords": [
                {"dateId": "2026-01-01", "waterIntakeMl": 350, "calories": 150, "protein": 15, "carbs": 15, "fats": 2, "completedSkincareRoutinesJson": "[\"Night\"]", "completedSkincareStepsJson": "[]",
                 "consumedFoodsJson": "[{\"id\":\"f1\",\"foodName\":\"Oats\",\"calories\":100,\"protein\":10,\"carbs\":10,\"fats\":1,\"timestamp\":1},{\"id\":\"f2\",\"foodName\":\"Egg\",\"calories\":50,\"protein\":5,\"carbs\":5,\"fats\":1,\"timestamp\":2}]",
                 "waterLogsJson": "[{\"id\":\"w2\",\"amountMl\":100,\"hydrationFactor\":1.0}]", "diaryEntry": "", "weightLogKg": 71.0, "sleepHours": 7.5, "sleepRating": 4, "measurementsJson": "{}", "completedSupplementsJson": "[]", "waterGoalMl": 0},
                {"dateId": "2026-01-05", "waterIntakeMl": 0, "calories": 0, "protein": 0, "carbs": 0, "fats": 0, "completedSkincareRoutinesJson": "[]", "completedSkincareStepsJson": "[]", "consumedFoodsJson": "[]", "waterLogsJson": "[]", "diaryEntry": "", "weightLogKg": 0.0, "sleepHours": 8.0, "sleepRating": 0, "measurementsJson": "{}", "completedSupplementsJson": "[]", "waterGoalMl": 0}
            ],
            "diaryNotes": [{"id": 2, "title": "", "content": "", "timestamp": 0, "tag": "Gym", "imagesJson": "[]", "blocksJson": "[{\"id\":\"a\",\"type\":\"text\",\"content\":\"from the phone\"}]",
                            "isFavorite": false, "isPrivate": false, "isPinned": false, "isChecklistMode": false, "dateId": "2026-01-01", "mood": 0, "feelingsJson": "[]"}],
            "fastingSessions": [{"id": 1, "startMillis": 99, "endMillis": 100, "goalHours": 16}],
            "birthdays": [{"id": 4, "name": "Leo", "calendar": "Gregorian", "month": 2, "day": 3, "year": null, "note": "", "remindDaysBefore": 0, "createdAt": 0}],
            "notionSpaces": [
                {"id": "S", "title": "Theirs", "icon": "📄", "bannerUrl": "", "updatedAt": 1, "isPinned": false, "tagsJson": "[]", "isPrivate": false, "isDeleted": false, "deletedAt": 0, "blocks": [{"id": "c", "type": "TEXT", "content": "theirs"}]},
                {"id": "T", "title": "Links", "icon": "📄", "bannerUrl": "", "updatedAt": 1, "isPinned": false, "tagsJson": "[]", "isPrivate": false, "isDeleted": false, "deletedAt": 0, "blocks": [{"id": "l", "type": "SPACE", "url": "S"}]}
            ],
            "preferences": [
                {"key": "target_calories", "type": "int", "value": "3000"},
                {"key": "week_start", "type": "string", "value": "MONDAY"},
                {"key": "favorite_foods", "type": "stringSet", "value": "[\"Egg\"]"}
            ]
        });
        let src = dir.join("backup.json");
        std::fs::write(&src, serde_json::to_string(&file).unwrap()).unwrap();

        // The counts shown before importing
        let p = preview(&conn, &src).unwrap();
        let lib = p.iter().find(|a| a.key == "library").unwrap();
        assert_eq!((lib.mine, lib.file), (2, 2));

        let choices = HashMap::from([("birthdays".to_string(), "theirs".to_string()), ("fasting".to_string(), "mine".to_string())]);
        merge(&mut conn, &dir.join("media"), &src, &choices).unwrap();

        // Library: "bench press" is the same exercise
        assert_eq!(rows(&conn, "SELECT name FROM exercise_templates ORDER BY name"), ["Bench Press", "Jaw Exercise", "Squat"]);
        // Tasks: the same task once; the new one in a new section
        assert_eq!(rows(&conn, "SELECT name FROM task_sections ORDER BY orderIndex"), ["Uni", "Work"]);
        assert_eq!(rows(&conn, "SELECT t.title || '/' || s.name FROM tasks t JOIN task_sections s ON s.id = t.sectionId ORDER BY t.title"), ["Essay/Uni", "Report/Work"]);
        // Habits: "read" is your Read, its ticks join yours
        assert_eq!(rows(&conn, "SELECT h.name || '@' || c.dateId FROM habit_checks c JOIN habits h ON h.id = c.habitId ORDER BY 1"), ["Gym@2026-01-01", "Read@2026-01-01", "Read@2026-01-02"]);
        // Same day: meals and drinks combined with their totals, your weight kept, missing sleep filled
        let day: (i64, i64, f64, f64, String) = conn
            .query_row("SELECT calories, waterIntakeMl, weightLogKg, sleepHours, completedSkincareRoutinesJson FROM daily_records WHERE dateId = '2026-01-01'", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .unwrap();
        assert_eq!(day, (150, 350, 70.0, 7.5, r#"["Morning","Night"]"#.to_string()));
        assert_eq!(rows(&conn, "SELECT dateId FROM daily_records ORDER BY dateId"), ["2026-01-01", "2026-01-05"]);
        // Diary: one entry that day, the file's text under yours
        let blocks: String = conn.query_row("SELECT blocksJson FROM diary_notes", [], |r| r.get(0)).unwrap();
        assert!(blocks.contains("my day") && blocks.contains("from the phone") && blocks.contains("imported-a"), "{blocks}");
        assert_eq!(rows(&conn, "SELECT title FROM diary_notes"), ["Mine"]);
        // Spaces: a different space with your id is added as a copy, and links follow it
        let titles = rows(&conn, "SELECT title FROM notion_spaces ORDER BY title");
        assert_eq!(titles, ["Links", "Mine", "Theirs"]);
        let copy: String = conn.query_row("SELECT id FROM notion_spaces WHERE title = 'Theirs'", [], |r| r.get(0)).unwrap();
        assert_ne!(copy, "S");
        assert_eq!(db::space_blocks(&conn, "T").unwrap()[0]["url"], json!(copy));
        assert_eq!(db::space_blocks(&conn, "S").unwrap()[0]["content"], json!("mine"));
        // Settings: yours stay, new ones are added, lists are joined
        let pref = |k: &str| conn.query_row("SELECT value FROM prefs WHERE store = 'prefs' AND key = ?", [k], |r| r.get::<_, String>(0)).unwrap();
        assert_eq!(pref("target_calories"), "2000");
        assert_eq!(pref("week_start"), "MONDAY");
        assert_eq!(pref("favorite_foods"), r#"["Oats","Egg"]"#);
        // "theirs" replaced birthdays; "mine" ignored the file's fasting
        assert_eq!(rows(&conn, "SELECT name FROM birthdays"), ["Leo"]);
        assert_eq!(rows(&conn, "SELECT CAST(startMillis AS TEXT) FROM fasting_sessions"), ["10"]);

        // Importing the same file again adds nothing new
        let again = merge(&mut conn, &dir.join("media"), &src, &choices).unwrap();
        assert_eq!(again.added + again.combined, 0, "second import added {} and combined {}", again.added, again.combined);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
