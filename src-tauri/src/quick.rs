//! Quick actions for the `loom` command: add a task, log a drink. Same rules as the app
//! (src/lib/data/tasks.ts quickAdd, HydrationCard addWater), including the "new day starts at" hour.

use crate::db::{self, e};
use chrono::{Duration, Local, NaiveDate, NaiveDateTime};
use rusqlite::Connection;
use serde_json::{json, Map, Value};

fn pref(conn: &Connection, key: &str) -> Option<String> {
    db::prefs(conn, "prefs").ok()?.into_iter().find(|p| p["key"] == key).and_then(|p| p["value"].as_str().map(String::from))
}
fn pref_int(conn: &Connection, key: &str, default: i64) -> i64 {
    pref(conn, key).and_then(|v| v.parse().ok()).unwrap_or(default)
}

/// The logical day at `now`: before the rollover hour it is still the previous day.
pub fn logical_day(now: NaiveDateTime, rollover_hours: i64) -> NaiveDate {
    (now - Duration::hours(rollover_hours)).date()
}

pub fn today(conn: &Connection) -> NaiveDate {
    logical_day(Local::now().naive_local(), pref_int(conn, "day_rollover_hour", 2))
}

/// "today", "tomorrow", "yesterday" or YYYY-MM-DD.
pub fn parse_date(text: &str, today: NaiveDate) -> Result<NaiveDate, String> {
    match text.trim().to_lowercase().as_str() {
        "today" => Ok(today),
        "tomorrow" => Ok(today + Duration::days(1)),
        "yesterday" => Ok(today - Duration::days(1)),
        t => NaiveDate::parse_from_str(t, "%Y-%m-%d").map_err(|_| format!("“{text}” isn't a date. Use today, tomorrow or YYYY-MM-DD.")),
    }
}

#[derive(Debug)]
pub struct AddedTask {
    pub title: String,
    pub date: NaiveDate,
    pub section: String,
}

/// Adds an open task, due on `date` (default today), in `section` (default: the first one).
pub fn add_task(conn: &Connection, title: &str, date: Option<&str>, section: Option<&str>) -> Result<AddedTask, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("The task needs a title, e.g. loom add \"Buy milk\"".into());
    }
    let today = today(conn);
    let date = match date {
        Some(d) => parse_date(d, today)?,
        None => today,
    };
    let sections = db::list(conn, "task_sections", &db::Query { order: Some("orderIndex".into()), ..Default::default() })?;
    let (section_id, section_name) = match section {
        Some(name) => {
            let found = sections.iter().find(|s| s["name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(name.trim())));
            let s = found.ok_or_else(|| {
                let names: Vec<&str> = sections.iter().filter_map(|s| s["name"].as_str()).collect();
                format!("No section called “{name}”. Sections: {}", if names.is_empty() { "none yet".into() } else { names.join(", ") })
            })?;
            (s["id"].as_i64().unwrap_or(1), s["name"].as_str().unwrap_or_default().to_string())
        }
        None => sections
            .first()
            .map(|s| (s["id"].as_i64().unwrap_or(1), s["name"].as_str().unwrap_or_default().to_string()))
            .unwrap_or((1, "Unsectioned".into())),
    };
    let row: Map<String, Value> = serde_json::from_value(json!({
        "id": 0, "title": title, "description": "", "targetDate": date.to_string(), "isCompleted": false, "status": "TO DO",
        "priority": 3, "tagsJson": "[]", "sectionId": section_id, "subtasksJson": "[]", "isRecurring": false,
        "recurringInterval": "NONE", "completionDateMillis": 0
    }))
    .map_err(e)?;
    db::save(conn, "tasks", &row)?;
    Ok(AddedTask { title: title.to_string(), date, section: section_name })
}

/// A random id in the phone's UUID format.
fn uuid() -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut bytes = [0u8; 16];
    for chunk in bytes.chunks_mut(8) {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        chunk.copy_from_slice(&h.finish().to_le_bytes());
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &hex[0..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..32])
}

fn empty_record(date: &str) -> Map<String, Value> {
    serde_json::from_value(json!({
        "dateId": date, "waterIntakeMl": 0, "calories": 0, "protein": 0, "carbs": 0, "fats": 0,
        "completedSkincareRoutinesJson": "[]", "completedSkincareStepsJson": "[]", "consumedFoodsJson": "[]",
        "waterLogsJson": "[]", "diaryEntry": "", "weightLogKg": 0.0, "sleepHours": 0.0, "sleepRating": 0,
        "measurementsJson": "{}", "completedSupplementsJson": "[]", "waterGoalMl": 0
    }))
    .unwrap()
}

#[derive(Debug)]
pub struct Water {
    pub added: i64,
    pub total: i64,
    pub goal: i64,
}

/// Logs one drink (default: the "default water" setting) for today and returns the day's total.
pub fn add_water(conn: &Connection, ml: Option<i64>) -> Result<Water, String> {
    let ml = ml.unwrap_or_else(|| pref_int(conn, "default_water_ml", 250));
    if !(1..=5000).contains(&ml) {
        return Err("The amount must be between 1 and 5000 ml".into());
    }
    let date = today(conn).to_string();
    let mut rec = db::list(conn, "daily_records", &db::Query { eq: Map::from_iter([("dateId".into(), json!(date))]), ..Default::default() })?
        .into_iter()
        .next()
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_else(|| empty_record(&date));
    let (name, emoji) = match ml {
        250 => ("Glass".to_string(), "LocalDrink"),
        600 => ("Shaker".to_string(), "LocalCafe"),
        1500 => ("Bottle".to_string(), "WaterDrop"),
        _ => (format!("{ml}ml Drink"), "LocalDrink"),
    };
    let mut logs: Vec<Value> = rec.get("waterLogsJson").and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or_default();
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(e)?.as_millis() as i64;
    logs.push(json!({"id": uuid(), "containerName": name, "emoji": emoji, "amountMl": ml, "hydrationFactor": 1.0, "timestamp": now}));
    let total = rec.get("waterIntakeMl").and_then(Value::as_i64).unwrap_or(0) + ml;
    rec.insert("waterLogsJson".into(), json!(serde_json::to_string(&logs).map_err(e)?));
    rec.insert("waterIntakeMl".into(), json!(total));
    db::save(conn, "daily_records", &rec)?;
    let goal = pref_int(conn, "water_daily_goal", 3000).max(1);
    sync_water_links(conn, &date, total >= goal)?;
    Ok(Water { added: ml, total, goal })
}

/// Habits linked to the water goal (the "habit_links" setting, as in src/lib/data/links.ts) follow it.
fn sync_water_links(conn: &Connection, date: &str, met: bool) -> Result<(), String> {
    let links: Map<String, Value> = pref(conn, "habit_links").and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    for (id, kind) in links {
        let Ok(habit_id) = id.parse::<i64>() else { continue };
        if kind != "water" || db::list(conn, "habits", &db::Query { eq: Map::from_iter([("id".into(), json!(habit_id))]), ..Default::default() })?.is_empty() {
            continue;
        }
        let key: Map<String, Value> = Map::from_iter([("habitId".into(), json!(habit_id)), ("dateId".into(), json!(date))]);
        if met {
            db::save(conn, "habit_checks", &key)?;
        } else {
            db::delete(conn, "habit_checks", &key)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db(name: &str) -> (Connection, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("loom-quick-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        (db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap(), dir)
    }

    #[test]
    fn logical_day_follows_the_rollover_hour() {
        let at = |s: &str| NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M").unwrap();
        let d = |s: &str| NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap();
        assert_eq!(logical_day(at("2026-12-21 02:00"), 4), d("2026-12-20"));
        assert_eq!(logical_day(at("2026-12-21 04:00"), 4), d("2026-12-21"));
        assert_eq!(logical_day(at("2026-12-21 00:10"), 0), d("2026-12-21"));
    }

    #[test]
    fn parses_dates() {
        let t = NaiveDate::from_ymd_opt(2026, 12, 31).unwrap();
        assert_eq!(parse_date("tomorrow", t).unwrap().to_string(), "2027-01-01");
        assert_eq!(parse_date("Today", t).unwrap(), t);
        assert_eq!(parse_date("2027-02-03", t).unwrap().to_string(), "2027-02-03");
        assert!(parse_date("next week", t).is_err());
    }

    #[test]
    fn adds_tasks_to_the_first_or_named_section() {
        let (conn, dir) = temp_db("task");
        for (id, name, order) in [(7, "Uni", 0), (9, "Code", 1)] {
            db::save(&conn, "task_sections", &serde_json::from_value(json!({"id": id, "name": name, "orderIndex": order})).unwrap()).unwrap();
        }
        let a = add_task(&conn, "  Buy milk ", None, None).unwrap();
        assert_eq!((a.title.as_str(), a.section.as_str(), a.date), ("Buy milk", "Uni", today(&conn)));
        let b = add_task(&conn, "Fix bug", Some("tomorrow"), Some("code")).unwrap();
        assert_eq!(b.section, "Code");
        assert!(add_task(&conn, "x", None, Some("Nope")).unwrap_err().contains("Uni, Code"));
        assert!(add_task(&conn, "  ", None, None).is_err());
        let rows = db::list(&conn, "tasks", &Default::default()).unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[1]["sectionId"], 9);
        assert_eq!(rows[0]["status"], "TO DO");
        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn logs_water_like_the_app() {
        let (conn, dir) = temp_db("water");
        db::set_pref(&conn, "prefs", "water_daily_goal", "int", Some("2000")).unwrap();
        let w = add_water(&conn, None).unwrap();
        assert_eq!((w.added, w.total, w.goal), (250, 250, 2000));
        let w = add_water(&conn, Some(600)).unwrap();
        assert_eq!(w.total, 850);
        assert!(add_water(&conn, Some(0)).is_err());
        let rec = &db::list(&conn, "daily_records", &Default::default()).unwrap()[0];
        let logs: Vec<Value> = serde_json::from_str(rec["waterLogsJson"].as_str().unwrap()).unwrap();
        assert_eq!(logs.len(), 2);
        assert_eq!(logs[1]["containerName"], "Shaker");
        assert_eq!(rec["consumedFoodsJson"], "[]");
        assert_ne!(logs[0]["id"], logs[1]["id"]);

        // A habit linked to the water goal ticks itself once the goal is reached
        db::save(&conn, "habits", &serde_json::from_value(json!({"id": 5, "name": "3L Water Daily", "emoji": "💧", "area": "Body",
            "timeOfDay": "Anytime", "daysOfWeek": "", "orderIndex": 0, "archived": false, "createdAt": 0})).unwrap()).unwrap();
        db::set_pref(&conn, "prefs", "habit_links", "string", Some(r#"{"5":"water","99":"water"}"#)).unwrap();
        let checks = |c: &Connection| db::list(c, "habit_checks", &Default::default()).unwrap().len();
        add_water(&conn, Some(100)).unwrap(); // 950 of 2000
        assert_eq!(checks(&conn), 0);
        add_water(&conn, Some(1050)).unwrap(); // 2000: reached
        assert_eq!(checks(&conn), 1);
        add_water(&conn, Some(250)).unwrap(); // still reached, no duplicate
        assert_eq!(checks(&conn), 1);
        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }
}
