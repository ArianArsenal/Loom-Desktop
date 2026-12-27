//! SQLite storage. The tables are the phone app's own (generated from its Room schema into
//! `schema.json`), so a row here is the same JSON object the phone writes into `backup.json`.
//! Spaces keep their block tree as one JSON document (`space_blocks`), exactly as backups carry it.

use rusqlite::{params_from_iter, types::Value as Sql, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{collections::HashMap, path::Path, sync::OnceLock};

#[derive(Deserialize)]
pub struct Column {
    pub name: String,
    pub kind: String, // int | real | text | bool | json
    #[serde(rename = "notNull")]
    pub not_null: bool,
}

#[derive(Deserialize)]
pub struct Table {
    pub name: String,
    pub columns: Vec<Column>,
    #[serde(rename = "primaryKey")]
    pub primary_key: Vec<String>,
    #[serde(rename = "autoGenerate")]
    pub auto_generate: bool,
    pub fts: bool,
    pub sql: Vec<String>,
}

#[derive(Deserialize)]
struct Schema {
    tables: Vec<Table>,
}

pub fn tables() -> &'static HashMap<String, Table> {
    static TABLES: OnceLock<HashMap<String, Table>> = OnceLock::new();
    TABLES.get_or_init(|| {
        let schema: Schema = serde_json::from_str(include_str!("schema.json")).expect("schema.json");
        schema.tables.into_iter().map(|t| (t.name.clone(), t)).collect()
    })
}

pub fn table(name: &str) -> Result<&'static Table, String> {
    tables().get(name).filter(|t| !t.fts).ok_or_else(|| format!("unknown table {name}"))
}

impl Table {
    fn column(&self, name: &str) -> Result<&Column, String> {
        self.columns.iter().find(|c| c.name == name).ok_or_else(|| format!("unknown column {}.{name}", self.name))
    }
}

/// Our own tables next to the phone's: settings stores and spaces' block trees.
const EXTRA_SQL: &[&str] = &[
    "CREATE TABLE IF NOT EXISTS prefs (store TEXT NOT NULL, key TEXT NOT NULL, type TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(store, key))",
    "CREATE TABLE IF NOT EXISTS space_blocks (spaceId TEXT PRIMARY KEY NOT NULL, blocks TEXT NOT NULL)",
];
const DB_VERSION: i32 = 1;

/// Writes the write-ahead log into the database file and empties it (on quit, after an import), so
/// `loom.db` alone holds everything.
pub fn checkpoint(conn: &Connection) {
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
}

pub fn open(path: &Path, foods_seed: &[u8]) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(e)?;
    // The write-ahead log is cut back to 4 MB after each checkpoint, so it never stays large
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA journal_size_limit=4194304;").map_err(e)?;
    let version: i32 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(e)?;
    if version == 0 {
        let tx = conn.unchecked_transaction().map_err(e)?;
        // FTS tables point at their content table, so plain tables first
        let mut all: Vec<&Table> = tables().values().collect();
        all.sort_by_key(|t| t.fts);
        for t in all {
            for s in &t.sql {
                tx.execute_batch(s).map_err(e)?;
            }
        }
        for s in EXTRA_SQL {
            tx.execute_batch(s).map_err(e)?;
        }
        tx.execute_batch(&format!("PRAGMA user_version = {DB_VERSION}")).map_err(e)?;
        tx.commit().map_err(e)?;
        seed_foods(&conn, path, foods_seed)?;
    }
    seed_english_foods(&conn, path)?;
    Ok(conn)
}

/// English foods (USDA FNDDS, built by scripts/foods_en.py), ids from 1,000,000. Added once, also to a
/// database made before they existed. Laptop only for now: built-in foods never go into backups or sync.
const FOODS_EN: &[u8] = include_bytes!("../../resources/foods_en.db");
pub const ENGLISH_FOODS_FROM: i64 = 1_000_000;
fn seed_english_foods(conn: &Connection, db_path: &Path) -> Result<(), String> {
    let have: i64 = conn
        .query_row("SELECT count(*) FROM food_items WHERE id >= ?1 AND isUserCreated = 0", [ENGLISH_FOODS_FROM], |r| r.get(0))
        .map_err(e)?;
    if have > 0 {
        return Ok(());
    }
    let tmp = db_path.with_file_name("foods_en_seed.db");
    std::fs::write(&tmp, FOODS_EN).map_err(e)?;
    let result = (|| {
        conn.execute("ATTACH DATABASE ?1 AS seed_en", [tmp.to_string_lossy()]).map_err(e)?;
        let r = conn.execute_batch(
            "BEGIN;
             INSERT OR IGNORE INTO food_items (id, name, servingUnit, calories, protein, carbs, fats, isUserCreated)
             SELECT id, name, servingUnit, calories, protein, carbs, fats, 0 FROM seed_en.food_items;
             COMMIT;",
        );
        let _ = conn.execute_batch("DETACH DATABASE seed_en;");
        r.map_err(e)
    })();
    let _ = std::fs::remove_file(&tmp);
    result
}

/// The phone ships ~7,300 foods in its asset database; the laptop gets the same list.
fn seed_foods(conn: &Connection, db_path: &Path, seed: &[u8]) -> Result<(), String> {
    let tmp = db_path.with_file_name("foods_seed.db");
    std::fs::write(&tmp, seed).map_err(e)?;
    let result = (|| {
        conn.execute("ATTACH DATABASE ?1 AS seed", [tmp.to_string_lossy()]).map_err(e)?;
        conn.execute_batch(
            "INSERT OR IGNORE INTO food_items (id, name, servingUnit, calories, protein, carbs, fats, isUserCreated)
             SELECT id, name, servingUnit, calories, protein, carbs, fats, 0 FROM seed.food_items;
             DETACH DATABASE seed;",
        )
        .map_err(e)
    })();
    let _ = std::fs::remove_file(&tmp);
    result
}

pub fn e<T: std::fmt::Display>(err: T) -> String {
    err.to_string()
}

// ---- JSON <-> SQLite values, by the column's kind

fn to_sql(col: &Column, v: &Value) -> Sql {
    match (col.kind.as_str(), v) {
        (_, Value::Null) if !col.not_null => Sql::Null,
        ("bool", v) => Sql::Integer(v.as_bool().map(i64::from).or_else(|| v.as_i64()).unwrap_or(0)),
        ("int", v) => Sql::Integer(v.as_i64().or_else(|| v.as_f64().map(|f| f.round() as i64)).unwrap_or(0)),
        ("real", v) => Sql::Real(v.as_f64().unwrap_or(0.0)),
        ("json", Value::String(s)) => Sql::Text(s.clone()),
        ("json", v) => Sql::Text(if v.is_null() { "[]".into() } else { v.to_string() }),
        (_, Value::String(s)) => Sql::Text(s.clone()),
        (_, Value::Null) => Sql::Text(String::new()),
        (_, v) => Sql::Text(v.to_string()),
    }
}

fn from_sql(col: &Column, v: rusqlite::types::ValueRef) -> Value {
    use rusqlite::types::ValueRef::*;
    match (col.kind.as_str(), v) {
        (_, Null) => Value::Null,
        ("bool", Integer(i)) => Value::Bool(i != 0),
        ("json", Text(t)) => serde_json::from_slice(t).unwrap_or(Value::Array(vec![])),
        (_, Integer(i)) => Value::from(i),
        (_, Real(f)) => Value::from(f),
        (_, Text(t)) => Value::String(String::from_utf8_lossy(t).into_owned()),
        (_, Blob(_)) => Value::Null,
    }
}

// ---- Generic reads and writes used by the UI (all names checked against the schema)

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Query {
    /// column = value
    pub eq: Map<String, Value>,
    /// column >= from AND column <= to (dates are yyyy-MM-dd text, so this works for them too)
    pub range: Option<(String, Value, Value)>,
    pub order: Option<String>,
    pub desc: bool,
    pub limit: Option<i64>,
    /// Only these columns (empty = all): long histories skip the big JSON fields they don't use
    pub columns: Vec<String>,
}

/// The WHERE part of a query (eq and range) and its arguments.
fn where_of(t: &Table, q: &Query) -> Result<(String, Vec<Sql>), String> {
    let mut args: Vec<Sql> = vec![];
    let mut wh: Vec<String> = vec![];
    for (k, v) in &q.eq {
        let c = t.column(k)?;
        wh.push(format!("`{k}` = ?"));
        args.push(to_sql(c, v));
    }
    if let Some((k, from, to)) = &q.range {
        let c = t.column(k)?;
        wh.push(format!("`{k}` >= ? AND `{k}` <= ?"));
        args.push(to_sql(c, from));
        args.push(to_sql(c, to));
    }
    Ok((if wh.is_empty() { String::new() } else { format!(" WHERE {}", wh.join(" AND ")) }, args))
}

/// How many rows a query would list (eq and range only).
pub fn count(conn: &Connection, table_name: &str, q: &Query) -> Result<i64, String> {
    let t = table(table_name)?;
    let (wh, args) = where_of(t, q)?;
    conn.prepare_cached(&format!("SELECT COUNT(*) FROM `{}`{wh}", t.name)).map_err(e)?.query_row(params_from_iter(args), |r| r.get(0)).map_err(e)
}

pub fn list(conn: &Connection, table_name: &str, q: &Query) -> Result<Vec<Value>, String> {
    let t = table(table_name)?;
    let (wh, args) = where_of(t, q)?;
    let cols = if q.columns.is_empty() {
        "*".to_string()
    } else {
        q.columns.iter().map(|c| t.column(c).map(|_| format!("`{c}`"))).collect::<Result<Vec<_>, _>>()?.join(", ")
    };
    let mut sql = format!("SELECT {cols} FROM `{}`{wh}", t.name);
    if let Some(o) = &q.order {
        t.column(o)?;
        sql += &format!(" ORDER BY `{o}` {}", if q.desc { "DESC" } else { "ASC" });
    }
    if let Some(n) = q.limit {
        sql += &format!(" LIMIT {n}");
    }
    rows(conn, t, &sql, args)
}

fn rows(conn: &Connection, t: &Table, sql: &str, args: Vec<Sql>) -> Result<Vec<Value>, String> {
    let mut stmt = conn.prepare_cached(sql).map_err(e)?;
    let names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();
    let cols: Vec<Option<&Column>> = names.iter().map(|n| t.columns.iter().find(|c| &c.name == n)).collect();
    let mut out = vec![];
    let mut rs = stmt.query(params_from_iter(args)).map_err(e)?;
    while let Some(r) = rs.next().map_err(e)? {
        let mut obj = Map::new();
        for (i, c) in cols.iter().enumerate() {
            if let Some(c) = c {
                // Empty optional fields are left out, as the phone's backups do
                let v = from_sql(c, r.get_ref(i).map_err(e)?);
                if !v.is_null() {
                    obj.insert(c.name.clone(), v);
                }
            }
        }
        out.push(Value::Object(obj));
    }
    Ok(out)
}

/// Insert or update one row and return it as stored. Missing columns get the column's empty
/// value; with an auto id, a missing or 0 id inserts a new row (any other id is kept).
pub fn upsert(conn: &Connection, table_name: &str, row: &Map<String, Value>) -> Result<Value, String> {
    let key = save(conn, table_name, row)?;
    list(conn, table_name, &Query { eq: key, ..Default::default() })?
        .into_iter()
        .next()
        .ok_or_else(|| "row not found after save".into())
}

/// Writes one row and returns its primary key.
pub fn save(conn: &Connection, table_name: &str, row: &Map<String, Value>) -> Result<Map<String, Value>, String> {
    let t = table(table_name)?;
    let new_auto = t.auto_generate && row.get(&t.primary_key[0]).and_then(Value::as_i64).unwrap_or(0) == 0;
    let cols: Vec<&Column> = t.columns.iter().filter(|c| !(new_auto && c.name == t.primary_key[0])).collect();
    let names: Vec<String> = cols.iter().map(|c| format!("`{}`", c.name)).collect();
    let args: Vec<Sql> = cols.iter().map(|c| to_sql(c, row.get(&c.name).unwrap_or(&Value::Null))).collect();
    let marks = vec!["?"; cols.len()].join(", ");
    let mut sql = format!("INSERT INTO `{}` ({}) VALUES ({marks})", t.name, names.join(", "));
    if !new_auto {
        // An UPDATE (not REPLACE), so FTS sync triggers and cascades behave
        let pk: Vec<String> = t.primary_key.iter().map(|k| format!("`{k}`")).collect();
        let set: Vec<String> = cols
            .iter()
            .filter(|c| !t.primary_key.contains(&c.name))
            .map(|c| format!("`{0}` = excluded.`{0}`", c.name))
            .collect();
        sql += &if set.is_empty() {
            format!(" ON CONFLICT({}) DO NOTHING", pk.join(", "))
        } else {
            format!(" ON CONFLICT({}) DO UPDATE SET {}", pk.join(", "), set.join(", "))
        };
    }
    conn.prepare_cached(&sql).map_err(e)?.execute(params_from_iter(args)).map_err(e)?;
    Ok(if new_auto {
        Map::from_iter([(t.primary_key[0].clone(), Value::from(conn.last_insert_rowid()))])
    } else {
        t.primary_key.iter().map(|k| (k.clone(), row.get(k).cloned().unwrap_or(Value::Null))).collect()
    })
}

/// Delete rows matching every given column (the primary key, or e.g. `{"dateId": …}`).
pub fn delete(conn: &Connection, table_name: &str, eq: &Map<String, Value>) -> Result<usize, String> {
    let t = table(table_name)?;
    if eq.is_empty() {
        return Err("refusing to delete without a condition".into());
    }
    let mut wh = vec![];
    let mut args = vec![];
    for (k, v) in eq {
        let c = t.column(k)?;
        wh.push(format!("`{k}` = ?"));
        args.push(to_sql(c, v));
    }
    conn.execute(&format!("DELETE FROM `{}` WHERE {}", t.name, wh.join(" AND ")), params_from_iter(args))
        .map_err(e)
}

/// Food search like the phone: full-text prefix match on every word first, then plain "contains".
/// lang: "en" = names without Persian letters, "fa" = names with them, anything else = all
/// English names of Persian dishes (the Persian names are what the food list has), so "kebab" or
/// "ghormeh sabzi" also finds them.
const PERSIAN_ALIASES: &[(&str, &str)] = &[
    ("kebab", "کباب"), ("kabab", "کباب"), ("kabob", "کباب"), ("koobideh", "کوبیده"), ("joojeh", "جوجه"), ("jujeh", "جوجه"),
    ("ghormeh", "قورمه"), ("ghorme", "قورمه"), ("sabzi", "سبزی"), ("gheymeh", "قیمه"), ("fesenjan", "فسنجان"), ("fesenjoon", "فسنجان"),
    ("tahdig", "ته دیگ"), ("polo", "پلو"), ("polow", "پلو"), ("chelo", "چلو"), ("zereshk", "زرشک"), ("baghali", "باقالی"),
    ("ash", "آش"), ("reshteh", "رشته"), ("abgoosht", "آبگوشت"), ("dizi", "دیزی"), ("kotlet", "کتلت"), ("kuku", "کوکو"), ("kookoo", "کوکو"),
    ("halim", "حلیم"), ("sholeh", "شله"), ("doogh", "دوغ"), ("kashk", "کشک"), ("lavash", "لواش"), ("barbari", "بربری"), ("sangak", "سنگک"),
    ("taftoon", "تافتون"), ("mast", "ماست"), ("khoresh", "خورش"), ("khoresht", "خورش"), ("adas", "عدس"), ("dolmeh", "دلمه"),
    ("mirza ghasemi", "میرزا قاسمی"), ("kashke bademjan", "کشک بادمجان"), ("bademjan", "بادمجان"), ("faloodeh", "فالوده"), ("bastani", "بستنی"),
];
/// Other spellings people type for foods in the English list
const SPELLINGS: &[(&str, &str)] = &[("nan", "naan"), ("yoghurt", "yogurt"), ("yoghourt", "yogurt"), ("donut", "doughnut"), ("ketchup", "catsup"), ("bbq", "barbecue"), ("hummous", "hummus"), ("houmous", "hummus")];
/// Words that make a food the usual one ("chicken breast", "rice, white, cooked") or an odd cut
const COMMON: &[&str] = &["breast", "white", "cooked", "raw", "plain", "boiled", "grilled", "roasted", "steamed", "fresh", "whole", "baked"];
const ODD: &[&str] = &["feet", "skin", "kiev", "back", "liver", "gizzard", "giblets", "neck", "heart", "cake", "milk", "chips", "split", "dirty"];

/// How well a food's name fits the words typed (lower is better): the name itself, the words at the
/// start, whole words rather than parts of words ("nan" isn't "banana"), then usual foods and short names.
fn food_rank(name: &str, words: &[String]) -> (u8, u8, u8, i32, usize) {
    let lower = name.to_lowercase();
    let name_words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    let typed = words.join(" ");
    let exact = (lower.trim() == typed) as u8 ^ 1;
    let starts = (lower.starts_with(&typed) || name_words.first().is_some_and(|w| words.first().is_some_and(|q| w == q))) as u8 ^ 1;
    let whole = words.iter().all(|q| name_words.iter().any(|w| w == q || (w.starts_with(q.as_str()) && q.chars().count() >= 4))) as u8 ^ 1;
    let usual = name_words.iter().filter(|w| COMMON.contains(w)).count() as i32 - 2 * name_words.iter().filter(|w| ODD.contains(w)).count() as i32;
    (exact, whole, starts, -usual, name.chars().count())
}

pub fn search_foods(conn: &Connection, text: &str, limit: i64, lang: &str) -> Result<Vec<Value>, String> {
    let filter = match lang {
        "fa" => " AND food_items.name GLOB '*[\u{0600}-\u{06FF}]*'",
        "en" => " AND NOT food_items.name GLOB '*[\u{0600}-\u{06FF}]*'",
        _ => "",
    };
    let t = table("food_items")?;
    // Arabic-keyboard letters (ي ك ى) are the Persian ones (ی ک), and a half-space (ZWNJ) splits words
    // like a space does
    let text = text.replace('ي', "ی").replace('ى', "ی").replace('ك', "ک").replace(['\u{200c}', '\u{200d}'], " ");
    let clean = |s: &str| -> Vec<String> {
        s.split_whitespace().map(|w| w.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()).filter(|w| !w.is_empty()).collect()
    };
    let words: Vec<String> = clean(&text).into_iter().map(|w| SPELLINGS.iter().find(|(a, _)| *a == w).map(|(_, b)| b.to_string()).unwrap_or(w)).collect();
    if words.is_empty() {
        return Ok(vec![]);
    }
    let fts = |ws: &[String]| -> Result<Vec<Value>, String> {
        rows(
            conn,
            t,
            &format!(
                "SELECT food_items.* FROM food_items JOIN food_items_fts ON food_items.rowid = food_items_fts.rowid
                 WHERE food_items_fts MATCH ?{filter} LIMIT 600"
            ),
            vec![Sql::Text(ws.iter().map(|w| format!("{w}*")).collect::<Vec<_>>().join(" "))],
        )
    };
    // The best matches first: own foods, then by how well the name fits
    let mut found = fts(&words)?;
    found.sort_by_key(|f| (f["isUserCreated"] != Value::Bool(true), food_rank(f["name"].as_str().unwrap_or_default(), &words)));
    found.truncate(limit as usize);
    // English words for a Persian dish: its Persian foods follow the English ones
    if lang != "en" {
        let typed = words.join(" ");
        let persian: Vec<String> = PERSIAN_ALIASES.iter().filter(|(en, _)| typed.contains(en)).map(|(_, fa)| fa.to_string()).collect();
        if !persian.is_empty() {
            let mut more = fts(&clean(&persian.join(" ")))?;
            more.sort_by_key(|f| f["name"].as_str().unwrap_or_default().chars().count());
            for m in more {
                if (found.len() as i64) < limit && !found.iter().any(|f| f["id"] == m["id"]) {
                    found.push(m);
                }
            }
        }
    }
    if (found.len() as i64) < limit {
        let mut more = rows(
            conn,
            t,
            &format!(
                "SELECT * FROM food_items WHERE replace(replace(replace(replace(name, 'ي', 'ی'), 'ى', 'ی'), 'ك', 'ک'), char(8204), ' ') LIKE '%' || ? || '%'{filter}
                 ORDER BY isUserCreated DESC, length(name) LIMIT ?"
            ),
            vec![Sql::Text(text.split_whitespace().collect::<Vec<_>>().join(" ")), Sql::Integer(limit)],
        )?;
        more.sort_by_key(|f| food_rank(f["name"].as_str().unwrap_or_default(), &words));
        for m in more {
            if (found.len() as i64) < limit && !found.iter().any(|f| f["id"] == m["id"]) {
                found.push(m);
            }
        }
    }
    Ok(found)
}

// ---- Settings stores ("prefs" = the phone's DataStore, "templates", "reminders" = SharedPreferences)

pub fn prefs(conn: &Connection, store: &str) -> Result<Vec<Value>, String> {
    let mut stmt = conn.prepare_cached("SELECT key, type, value FROM prefs WHERE store = ? ORDER BY key").map_err(e)?;
    let it = stmt
        .query_map([store], |r| {
            Ok(serde_json::json!({"key": r.get::<_, String>(0)?, "type": r.get::<_, String>(1)?, "value": r.get::<_, String>(2)?}))
        })
        .map_err(e)?;
    it.collect::<Result<_, _>>().map_err(e)
}

pub fn set_pref(conn: &Connection, store: &str, key: &str, typ: &str, value: Option<&str>) -> Result<(), String> {
    match value {
        Some(v) => conn.execute(
            "INSERT INTO prefs (store, key, type, value) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(store, key) DO UPDATE SET type = excluded.type, value = excluded.value",
            [store, key, typ, v],
        ),
        None => conn.execute("DELETE FROM prefs WHERE store = ?1 AND key = ?2", [store, key]),
    }
    .map(|_| ())
    .map_err(e)
}

// ---- Spaces' block trees

pub fn space_blocks(conn: &Connection, space_id: &str) -> Result<Value, String> {
    let text: Option<String> = conn
        .query_row("SELECT blocks FROM space_blocks WHERE spaceId = ?", [space_id], |r| r.get(0))
        .optional()
        .map_err(e)?;
    Ok(text.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Array(vec![])))
}

pub fn set_space_blocks(conn: &Connection, space_id: &str, blocks: &Value) -> Result<(), String> {
    conn.execute(
        "INSERT INTO space_blocks (spaceId, blocks) VALUES (?1, ?2)
         ON CONFLICT(spaceId) DO UPDATE SET blocks = excluded.blocks",
        [space_id, &blocks.to_string()],
    )
    .map(|_| ())
    .map_err(e)
}
