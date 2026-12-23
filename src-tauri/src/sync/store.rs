//! What the laptop remembers between syncs (the id links and each device's base), and writing a
//! sync's result into the laptop's database. None of it goes into backups.

use super::engine::{self, Items, Link, Links, NextIds, Ops, Row, State};
use crate::backup::SPACE_FIELDS;
use crate::db::{self, e};
use rusqlite::{params, Connection};
use serde_json::{json, Map, Value};

const SQL: &str = "
CREATE TABLE IF NOT EXISTS sync_map (list TEXT NOT NULL, uid TEXT NOT NULL, phone TEXT, laptop TEXT, pending INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(list, uid));
CREATE TABLE IF NOT EXISTS sync_base (side TEXT NOT NULL, list TEXT NOT NULL, uid TEXT NOT NULL, row TEXT NOT NULL, PRIMARY KEY(side, list, uid));
";

pub fn ensure(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(SQL).map_err(e)
}

/// Forget everything about earlier syncs (after this computer's data was replaced or erased): the
/// next sync matches items again as the first one does
pub fn reset(conn: &Connection) -> Result<(), String> {
    ensure(conn)?;
    conn.execute_batch("DELETE FROM sync_map; DELETE FROM sync_base;").map_err(e)
}

pub fn load(conn: &Connection) -> Result<State, String> {
    ensure(conn)?;
    let mut st = State::default();
    let mut q = conn.prepare("SELECT list, uid, phone, laptop, pending FROM sync_map").map_err(e)?;
    let rows = q
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, Option<String>>(3)?, r.get::<_, i64>(4)?)))
        .map_err(e)?;
    for row in rows {
        let (list, uid, phone, laptop, pending) = row.map_err(e)?;
        // A phone id given in a sync that didn't finish may not exist there: not trusted
        let phone = if pending != 0 { None } else { phone };
        if phone.is_none() && laptop.is_none() {
            continue;
        }
        st.links.entry(list).or_default().insert(uid, Link { phone, laptop });
    }
    let mut q = conn.prepare("SELECT side, list, uid, row FROM sync_base").map_err(e)?;
    let rows = q.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?))).map_err(e)?;
    for row in rows {
        let (side, list, uid, text) = row.map_err(e)?;
        let Ok(Value::Object(r)) = serde_json::from_str(&text) else { continue };
        let target = if side == "p" { &mut st.base_phone } else { &mut st.base_laptop };
        target.entry(list).or_default().insert(uid, r);
    }
    Ok(st)
}

/// Saves the links before the phone writes (new phone ids marked as not yet confirmed)
pub fn save_links(conn: &Connection, links: &Links, confirmed: &Links) -> Result<(), String> {
    ensure(conn)?;
    let tx = conn.unchecked_transaction().map_err(e)?;
    tx.execute("DELETE FROM sync_map", []).map_err(e)?;
    {
        let mut ins = tx.prepare("INSERT INTO sync_map (list, uid, phone, laptop, pending) VALUES (?1, ?2, ?3, ?4, ?5)").map_err(e)?;
        for (list, m) in links {
            for (uid, l) in m {
                let was = confirmed.get(list).and_then(|c| c.get(uid)).and_then(|c| c.phone.as_ref());
                let pending = l.phone.is_some() && was != l.phone.as_ref();
                ins.execute(params![list, uid, l.phone, l.laptop, pending as i64]).map_err(e)?;
            }
        }
    }
    tx.commit().map_err(e)
}

/// After both devices wrote: links confirmed and the new bases (inside the caller's transaction)
pub fn commit(tx: &Connection, links: &Links, base_phone: &Items, base_laptop: &Items) -> Result<(), String> {
    tx.execute_batch("DELETE FROM sync_map; DELETE FROM sync_base;").map_err(e)?;
    let mut ins = tx.prepare("INSERT INTO sync_map (list, uid, phone, laptop, pending) VALUES (?1, ?2, ?3, ?4, 0)").map_err(e)?;
    for (list, m) in links {
        for (uid, l) in m {
            ins.execute(params![list, uid, l.phone, l.laptop]).map_err(e)?;
        }
    }
    let mut ins = tx.prepare("INSERT INTO sync_base (side, list, uid, row) VALUES (?1, ?2, ?3, ?4)").map_err(e)?;
    for (side, items) in [("p", base_phone), ("l", base_laptop)] {
        for (list, m) in items {
            for (uid, r) in m {
                ins.execute(params![side, list, uid, serde_json::to_string(r).map_err(e)?]).map_err(e)?;
            }
        }
    }
    Ok(())
}

/// The next free id per numbered list on this computer
pub fn next_ids(conn: &Connection) -> Result<NextIds, String> {
    let mut out = NextIds::new();
    for (list, table) in engine::int_lists() {
        let max: i64 = conn.query_row(&format!("SELECT COALESCE(MAX(id), 0) FROM `{table}`"), [], |r| r.get(0)).map_err(e)?;
        let seq: i64 = conn.query_row("SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = ?1), 0)", [table], |r| r.get(0)).unwrap_or(0);
        out.insert(list.to_string(), max.max(seq) + 1);
    }
    Ok(out)
}

fn rows(v: &Value) -> impl Iterator<Item = &Row> {
    v.as_array().into_iter().flatten().filter_map(Value::as_object)
}

/// Writes a sync's result here (inside the caller's transaction)
pub fn apply(tx: &Connection, ops: &Ops) -> Result<(), String> {
    for (list, items) in &ops.delete {
        let keys = items.as_array().cloned().unwrap_or_default();
        match list.as_str() {
            "notionSpaces" => {
                for k in keys {
                    let id = k.as_str().unwrap_or_default();
                    tx.execute("DELETE FROM space_blocks WHERE spaceId = ?1", [id]).map_err(e)?;
                    tx.execute("DELETE FROM notion_spaces WHERE id = ?1", [id]).map_err(e)?;
                }
            }
            "preferences" | "templatePrefs" => {
                let store = if list == "preferences" { "prefs" } else { "templates" };
                for k in keys {
                    db::set_pref(tx, store, k.as_str().unwrap_or_default(), "string", None)?;
                }
            }
            "habitChecks" => {
                for k in keys {
                    tx.execute("DELETE FROM habit_checks WHERE habitId = ?1 AND dateId = ?2", params![k["habitId"].as_i64(), k["dateId"].as_str()]).map_err(e)?;
                }
            }
            _ => {
                let Some(table) = engine::table_of(list) else { continue };
                let pk = db::table(table)?.primary_key[0].clone();
                for k in keys {
                    db::delete(tx, table, &Map::from_iter([(pk.clone(), k)]))?;
                }
            }
        }
    }
    // Sections and habits before the tasks and ticks that point at them
    let mut lists: Vec<&String> = ops.upsert.keys().collect();
    let rank = |l: &str| match l {
        "taskSections" | "habits" => 0,
        "notionSpaces" => 2,
        _ => 1,
    };
    lists.sort_by_key(|l| rank(l));
    for list in lists {
        let items = &ops.upsert[list];
        match list.as_str() {
            "notionSpaces" => {
                for sp in rows(items) {
                    let row: Map<String, Value> = SPACE_FIELDS.iter().filter_map(|k| sp.get(*k).map(|v| ((*k).to_string(), v.clone()))).collect();
                    db::save(tx, "notion_spaces", &row)?;
                    db::set_space_blocks(tx, sp.get("id").and_then(Value::as_str).unwrap_or_default(), sp.get("blocks").unwrap_or(&json!([])))?;
                }
            }
            "preferences" | "templatePrefs" => {
                let store = if list == "preferences" { "prefs" } else { "templates" };
                for p in rows(items) {
                    let get = |k: &str| p.get(k).and_then(Value::as_str).unwrap_or_default();
                    db::set_pref(tx, store, get("key"), get("type"), Some(get("value")))?;
                }
            }
            "habitChecks" => {
                for c in rows(items) {
                    tx.execute("INSERT OR IGNORE INTO habit_checks (habitId, dateId) VALUES (?1, ?2)", params![c["habitId"].as_i64(), c["dateId"].as_str()]).map_err(e)?;
                }
            }
            _ => {
                let Some(table) = engine::table_of(list) else { continue };
                for r in rows(items) {
                    db::save(tx, table, r)?;
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backup;

    /// A sync written into a real database comes back out as the merged data, and the second sync
    /// has nothing left to do
    #[test]
    fn a_sync_written_here_round_trips() {
        let dir = std::env::temp_dir().join(format!("loom-sync-store-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../../resources/foods.db")).unwrap();
        db::save(&conn, "task_sections", &Map::from_iter([("id".into(), json!(4)), ("name".into(), json!("Today")), ("orderIndex".into(), json!(0))])).unwrap();

        let phone: Row = json!({
            "taskSections": [{"id": 1, "name": "Today", "orderIndex": 0}, {"id": 2, "name": "Gym", "orderIndex": 1}],
            "tasks": [{"id": 7, "title": "Leg day", "description": "", "targetDate": "", "isCompleted": false, "status": "TODO", "priority": 0,
                "tagsJson": "[]", "sectionId": 2, "subtasksJson": "[]", "isRecurring": false, "recurringInterval": "NONE", "completionDateMillis": 0}],
            "habits": [{"id": 3, "name": "Read", "emoji": "📖", "area": "Mind", "timeOfDay": "Evening", "daysOfWeek": "", "orderIndex": 0, "archived": false, "createdAt": 1}],
            "habitChecks": [{"habitId": 3, "dateId": "2026-12-22"}],
            "foodItems": [{"id": 50, "name": "My shake", "servingUnit": "glass", "calories": 400.0, "protein": 40.0, "carbs": 30.0, "fats": 10.0, "isUserCreated": true}],
            "notionSpaces": [{"id": "S", "title": "Ideas", "icon": "💡", "bannerUrl": "", "updatedAt": 1, "isPinned": false, "tagsJson": "[]",
                "isPrivate": false, "isDeleted": false, "deletedAt": 0, "blocks": [{"id": "b", "type": "TEXT", "content": "hi", "children": []}]}],
            "preferences": [{"key": "supplements_roster", "type": "string", "value": "[]"}, {"key": "app_theme", "type": "string", "value": "Dark"}]
        })
        .as_object()
        .unwrap()
        .clone();
        let st = load(&conn).unwrap();
        let laptop = backup::build_json(&conn).unwrap().as_object().unwrap().clone();
        let p = engine::plan(&phone, &laptop, &st);
        assert!(p.conflicts.is_empty());
        let mut links = p.lifted.links.clone();
        let ops = engine::lower(&p.merged, engine::Side::Laptop, &laptop, &p.lifted.laptop, &mut links, &mut next_ids(&conn).unwrap());
        let tx = conn.transaction().unwrap();
        apply(&tx, &ops).unwrap();
        tx.commit().unwrap();

        let after = backup::build_json(&conn).unwrap();
        let gym = after["taskSections"].as_array().unwrap().iter().find(|s| s["name"] == "Gym").unwrap()["id"].clone();
        assert_eq!(after["tasks"][0]["sectionId"], gym);
        assert_eq!(after["taskSections"].as_array().unwrap().len(), 2, "Today is shared, not doubled");
        assert_eq!(after["habitChecks"][0]["habitId"], after["habits"][0]["id"]);
        assert_eq!(after["foodItems"][0]["name"], "My shake");
        assert_eq!(after["notionSpaces"][0]["blocks"][0]["content"], "hi");
        let prefs = db::prefs(&conn, "prefs").unwrap();
        assert!(prefs.iter().any(|p| p["key"] == "supplements_roster"));
        assert!(!prefs.iter().any(|p| p["key"] == "app_theme"), "settings stay on each device");

        // Record the bases, then a second sync has nothing to do
        let after = after.as_object().unwrap().clone();
        let (bp, bl) = engine::base_of(&phone, &after, &links);
        let tx = conn.transaction().unwrap();
        commit(&tx, &links, &bp, &bl).unwrap();
        tx.commit().unwrap();
        let st = load(&conn).unwrap();
        let p = engine::plan(&phone, &after, &st);
        let mut links = p.lifted.links.clone();
        assert!(engine::lower(&p.merged, engine::Side::Laptop, &after, &p.lifted.laptop, &mut links, &mut next_ids(&conn).unwrap()).is_empty());
        assert!(engine::lower(&p.merged, engine::Side::Phone, &phone, &p.lifted.phone, &mut links, &mut NextIds::new()).is_empty());

        reset(&conn).unwrap();
        assert!(load(&conn).unwrap().links.is_empty());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// The user's real backup: as the phone sends it vs imported here, a first sync must find nothing
/// to change or ask. `LOOM_REAL_BACKUP=<zip> cargo test real_sync -- --ignored --nocapture`
#[cfg(test)]
mod real_sync {
    use super::*;
    use crate::backup;

    #[test]
    #[ignore]
    fn real_backup_first_sync_changes_nothing() {
        let Some(src) = std::env::var_os("LOOM_REAL_BACKUP") else { return };
        let src = std::path::PathBuf::from(src);
        let dir = std::env::temp_dir().join(format!("loom-real-sync-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../../resources/foods.db")).unwrap();
        backup::import(&mut conn, &dir.join("media"), &src).unwrap();
        let phone = backup::read_backup(&src).unwrap().root;
        let laptop = backup::build_json(&conn).unwrap().as_object().unwrap().clone();

        let p = engine::plan(&phone, &laptop, &State::default());
        for c in &p.conflicts {
            println!("conflict: {} {:?}", c.label, c.fields.iter().map(|f| (&f.field, f.phone.to_string().chars().take(80).collect::<String>(), f.laptop.to_string().chars().take(80).collect::<String>())).collect::<Vec<_>>());
        }
        let mut links = p.lifted.links.clone();
        let to_phone = engine::lower(&p.merged, engine::Side::Phone, &phone, &p.lifted.phone, &mut links, &mut NextIds::new());
        let to_laptop = engine::lower(&p.merged, engine::Side::Laptop, &laptop, &p.lifted.laptop, &mut links, &mut next_ids(&conn).unwrap());
        let sizes = |o: &Ops| o.upsert.iter().map(|(k, v)| format!("{k}:{}", v.as_array().map_or(0, Vec::len))).chain(o.delete.iter().map(|(k, v)| format!("-{k}:{}", v.as_array().map_or(0, Vec::len)))).collect::<Vec<_>>();
        println!("items: {}", p.lifted.phone.values().map(|m| m.len()).sum::<usize>());
        println!("to phone: {:?}", sizes(&to_phone));
        println!("to laptop: {:?}", sizes(&to_laptop));
        assert!(p.conflicts.is_empty());
        assert!(to_phone.is_empty(), "the phone would get writes");
        assert!(to_laptop.is_empty(), "the laptop would get writes");

        // Record the bases as a finished sync does
        let (bp, bl) = engine::base_of(&phone, &laptop, &links);
        let tx = conn.transaction().unwrap();
        commit(&tx, &links, &bp, &bl).unwrap();
        tx.commit().unwrap();

        // Edits on both: a block and a drink on the phone, a task on the laptop
        let mut phone = phone;
        let first_block = phone["notionSpaces"].as_array_mut().and_then(|a| a.iter_mut().find(|s| s["blocks"].as_array().is_some_and(|b| !b.is_empty())));
        let space_id = first_block.as_ref().map(|s| s["id"].as_str().unwrap().to_string());
        if let Some(s) = first_block {
            s["blocks"][0]["content"] = serde_json::json!("Edited on the phone");
        }
        if let Some(day) = phone["dailyRecords"].as_array_mut().and_then(|a| a.last_mut()) {
            let mut logs: Vec<Value> = serde_json::from_str(day["waterLogsJson"].as_str().unwrap_or("[]")).unwrap_or_default();
            logs.push(serde_json::json!({"id": "sync-test-drink", "amountMl": 250, "hydrationFactor": 1.0, "timestamp": 1}));
            day["waterLogsJson"] = serde_json::json!(serde_json::to_string(&logs).unwrap());
            day["waterIntakeMl"] = serde_json::json!(day["waterIntakeMl"].as_i64().unwrap_or(0) + 250);
        }
        let task_id: Option<i64> = conn.query_row("SELECT id FROM tasks ORDER BY id LIMIT 1", [], |r| r.get(0)).ok();
        if let Some(id) = task_id {
            conn.execute("UPDATE tasks SET title = 'Edited on the laptop' WHERE id = ?1", [id]).unwrap();
        }
        let laptop = backup::build_json(&conn).unwrap().as_object().unwrap().clone();
        let st = load(&conn).unwrap();
        let p = engine::plan(&phone, &laptop, &st);
        assert!(p.conflicts.is_empty(), "{:?}", p.conflicts.iter().map(|c| &c.label).collect::<Vec<_>>());
        let mut links = p.lifted.links.clone();
        let to_phone = engine::lower(&p.merged, engine::Side::Phone, &phone, &p.lifted.phone, &mut links, &mut NextIds::new());
        let to_laptop = engine::lower(&p.merged, engine::Side::Laptop, &laptop, &p.lifted.laptop, &mut links, &mut next_ids(&conn).unwrap());
        println!("second sync, to phone: {:?}", sizes(&to_phone));
        println!("second sync, to laptop: {:?}", sizes(&to_laptop));
        if task_id.is_some() {
            assert_eq!(to_phone.upsert["tasks"].as_array().unwrap().len(), 1);
        }
        let mut phone_after = phone.clone();
        engine::apply_to_root(&mut phone_after, &to_phone);
        let tx = conn.transaction().unwrap();
        apply(&tx, &to_laptop).unwrap();
        let laptop_after = backup::build_json(&tx).unwrap().as_object().unwrap().clone();
        let (bp, bl) = engine::base_of(&phone_after, &laptop_after, &links);
        commit(&tx, &links, &bp, &bl).unwrap();
        tx.commit().unwrap();
        if let Some(id) = space_id {
            assert_eq!(db::space_blocks(&conn, &id).unwrap()[0]["content"], "Edited on the phone");
        }
        let total: i64 = conn.query_row("SELECT waterIntakeMl FROM daily_records ORDER BY dateId DESC LIMIT 1", [], |r| r.get(0)).unwrap();
        println!("latest day's water on the laptop: {total}");

        // Third: nothing left
        let st = load(&conn).unwrap();
        let p = engine::plan(&phone_after, &laptop_after, &st);
        assert!(p.conflicts.is_empty());
        let mut links = p.lifted.links.clone();
        assert!(engine::lower(&p.merged, engine::Side::Phone, &phone_after, &p.lifted.phone, &mut links, &mut NextIds::new()).is_empty());
        assert!(engine::lower(&p.merged, engine::Side::Laptop, &laptop_after, &p.lifted.laptop, &mut links, &mut next_ids(&conn).unwrap()).is_empty());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
