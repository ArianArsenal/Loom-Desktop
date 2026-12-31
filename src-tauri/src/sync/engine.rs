//! The sync's brain: phone now, laptop now and what each held after the last sync, merged item by
//! item and field by field. Pure functions on backup-shaped JSON (the format both apps already
//! write), so everything here is tested without a phone or a database.
//!
//! - Items get a sync id ("uid"): spaces, blocks, days, diary tags and settings keep their own key;
//!   rows numbered by each device (tasks, habits…) are linked phone id <-> uid <-> laptop id.
//! - Each side is compared with its own base (its state after the last sync), so differences in how
//!   the two apps write the same value never look like a change.
//! - A field changed on one side wins; changed on both to different values is a conflict for the
//!   user, except where the meaning allows combining (water and meals added on both, ticks…).

use crate::backup::SPACE_FIELDS;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

pub type Row = Map<String, Value>;
/// list -> uid -> row
pub type Items = BTreeMap<String, BTreeMap<String, Row>>;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Link {
    pub phone: Option<String>,
    pub laptop: Option<String>,
}
/// list -> uid -> where it lives on each device
pub type Links = BTreeMap<String, BTreeMap<String, Link>>;

#[derive(Clone, Debug, Default)]
pub struct State {
    pub links: Links,
    pub base_phone: Items,
    pub base_laptop: Items,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Side {
    Phone,
    Laptop,
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    /// numbered by each device
    Int,
    /// keyed by this field on both
    Natural(&'static str),
    /// habit ticks: (habit, day)
    Checks,
}

/// backup.json list, table, kind; referenced lists come first
const DEFS: &[(&str, &str, Kind)] = &[
    ("taskSections", "task_sections", Kind::Int),
    ("tasks", "tasks", Kind::Int),
    ("habits", "habits", Kind::Int),
    ("habitChecks", "habit_checks", Kind::Checks),
    ("dailyRecords", "daily_records", Kind::Natural("dateId")),
    ("exercises", "exercises", Kind::Int),
    ("workoutPresets", "workout_presets", Kind::Int),
    ("exerciseTemplates", "exercise_templates", Kind::Int),
    ("diaryNotes", "diary_notes", Kind::Int),
    ("noteTags", "note_tags", Kind::Natural("name")),
    ("skincareProducts", "skincare_products", Kind::Int),
    ("skincareRoutines", "skincare_routines", Kind::Int),
    ("foodItems", "food_items", Kind::Int),
    ("fastingSessions", "fasting_sessions", Kind::Int),
    ("birthdays", "birthdays", Kind::Int),
];
/// Settings that are really data, so they travel (everything else in Settings stays per device)
pub const SYNCED_PREFS: &[&str] = &["supplements_roster", "supplement_categories"];
/// Settings that hold data by entry (merged entry by entry): (setting, the list its keys are ids of, or "" for
/// keys that are days and the same on both). Ids differ per device, so keys are turned into sync ids and back.
const DATA_MAPS: &[(&str, &str)] = &[
    ("journal_tags", "diaryNotes"),
    ("exercise_notes", "exercises"),
    ("habit_links", "habits"),
    ("workout_seconds", ""),
    ("progress_photos", ""),
    ("diary_voice", ""),
];
/// Settings that are data as a whole value (my_birthday_id holds a birthday's id)
const DATA_PLAIN: &[&str] = &["private_tags", "habit_areas", "profile_photo", "enc_salt", "my_birthday_id"];
/// pseudo lists: (sync list, backup.json key)
const STORE_LISTS: &[(&str, &str)] = &[("supplements", "preferences"), ("templates", "templatePrefs")];

pub fn table_of(list: &str) -> Option<&'static str> {
    DEFS.iter().find(|d| d.0 == list).map(|d| d.1)
}
pub fn int_lists() -> impl Iterator<Item = (&'static str, &'static str)> {
    DEFS.iter().filter(|d| d.2 == Kind::Int).map(|d| (d.0, d.1))
}

// ---------------------------------------------------------------- small helpers

fn s<'a>(m: &'a Row, k: &str) -> &'a str {
    m.get(k).and_then(Value::as_str).unwrap_or("")
}
fn num(m: &Row, k: &str) -> f64 {
    m.get(k).and_then(Value::as_f64).unwrap_or(0.0)
}
fn local_id(v: Option<&Value>) -> Option<String> {
    match v? {
        Value::Number(n) => n.as_i64().map(|i| i.to_string()),
        Value::String(t) if !t.is_empty() => Some(t.clone()),
        _ => None,
    }
}
fn lower_key(t: &str) -> String {
    t.trim().to_lowercase()
}
pub fn new_uid() -> String {
    uuid::Uuid::new_v4().to_string()
}
fn items_of<'a>(root: &'a Row, key: &str) -> impl Iterator<Item = &'a Row> {
    root.get(key).and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_object)
}

/// Equal in meaning: numbers by value (2 == 2.0), objects whatever their key order, a field one app
/// leaves out equal to its empty default (`"isTimeBased": false`), and JSON kept as text compared as JSON
pub fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Object(x), Value::Object(y)) => {
            x.iter().all(|(k, v)| y.get(k).map_or_else(|| is_blank(v), |w| same(v, w))) && y.iter().all(|(k, w)| x.contains_key(k) || is_blank(w))
        }
        (Value::Array(x), Value::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(v, w)| same(v, w)),
        (Value::String(x), Value::String(y)) if x != y => {
            let looks = |t: &str| matches!(t.trim_start().as_bytes().first(), Some(b'[') | Some(b'{'));
            if !looks(x) || !looks(y) {
                return false;
            }
            match (serde_json::from_str::<Value>(x), serde_json::from_str::<Value>(y)) {
                (Ok(p), Ok(q)) => same(&p, &q),
                _ => false,
            }
        }
        _ => a == b,
    }
}
/// Does writing `new` over `old` change anything `old`'s device knows about? Fields the device
/// doesn't have (a laptop-only field going to the phone) don't count.
pub fn differs(new: &Value, old: &Value) -> bool {
    match (new, old) {
        (Value::Object(n), Value::Object(o)) => n.iter().any(|(k, v)| o.get(k).is_some_and(|w| differs(v, w))),
        (Value::Array(n), Value::Array(o)) => n.len() != o.len() || n.iter().zip(o).any(|(v, w)| differs(v, w)),
        _ => !same(new, old),
    }
}
fn row_differs(new: &Row, old: &Row) -> bool {
    new.iter().any(|(k, v)| old.get(k).is_some_and(|w| differs(v, w)))
}

/// The phone writes media urls into its own folder (`file:///data/user/0/<app>/files/media_x`),
/// which differs between installs; compare them as one form.
pub fn canon_media(text: &str) -> String {
    const CANON: &str = "file:///data/user/0/com.example.loom/files/";
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(i) = rest.find("file://") {
        out.push_str(&rest[..i]);
        let tail = &rest[i..];
        let end = tail.find(|c: char| c == '"' || c == '\\' || c.is_whitespace()).unwrap_or(tail.len());
        let url = &tail[..end];
        match url.find("/files/media_") {
            Some(j) => {
                out.push_str(CANON);
                out.push_str(&url[j + "/files/".len()..]);
            }
            None => out.push_str(url),
        }
        rest = &tail[end..];
    }
    out.push_str(rest);
    out
}
fn canon_value(v: &mut Value) {
    match v {
        Value::String(t) if t.contains("file://") => *t = canon_media(t),
        Value::Array(a) => a.iter_mut().for_each(canon_value),
        Value::Object(o) => o.values_mut().for_each(canon_value),
        _ => {}
    }
}

/// What makes two rows "the same thing" when neither device has linked them yet (the first sync,
/// or the same item made on both)
fn ident(list: &str, m: &Row) -> String {
    match list {
        "taskSections" | "habits" | "exerciseTemplates" | "skincareProducts" | "skincareRoutines" | "foodItems" => lower_key(s(m, "name")),
        "workoutPresets" => lower_key(s(m, "presetName")),
        "tasks" => format!("{}|{}|{}", lower_key(s(m, "title")), s(m, "targetDate"), s(m, "description").trim()),
        "exercises" => format!("{}|{}|{}|{}|{}|{}", s(m, "dateId"), lower_key(s(m, "exerciseName")), num(m, "sets"), num(m, "reps"), num(m, "weight"), s(m, "setLogJson")),
        "diaryNotes" => {
            if s(m, "dateId").is_empty() {
                format!("|{}|{}", s(m, "title"), num(m, "timestamp"))
            } else {
                s(m, "dateId").to_string()
            }
        }
        "fastingSessions" => format!("{}", num(m, "startMillis")),
        "birthdays" => format!("{}|{}|{}", lower_key(s(m, "name")), num(m, "month"), num(m, "day")),
        _ => String::new(),
    }
}

// ---------------------------------------------------------------- lifting: device rows -> uid rows

/// A device row in uid form: no local id, references as uids, media urls in one form
fn prepare(list: &str, row: &Row, refs: &HashMap<&str, HashMap<String, String>>) -> Row {
    let mut r = row.clone();
    r.remove("id");
    if list == "foodItems" {
        r.remove("isUserCreated");
    }
    if list == "tasks" {
        let sec = local_id(r.get("sectionId")).and_then(|id| refs.get("taskSections").and_then(|m| m.get(&id)).cloned()).unwrap_or_default();
        r.insert("sectionId".into(), json!(sec));
    }
    let mut v = Value::Object(r);
    canon_value(&mut v);
    match v {
        Value::Object(r) => r,
        _ => unreachable!(),
    }
}

pub struct Lifted {
    pub phone: Items,
    pub laptop: Items,
    pub links: Links,
}

/// Both devices' data in uid form. Rows not linked yet are matched across the devices by what they
/// are (see `ident`), preferring the same local id (a laptop that started from a phone backup).
/// `known_only`: skip unlinked rows instead of giving them uids (used to record the bases).
pub fn lift(phone: &Row, laptop: &Row, state_links: &Links, known_only: bool) -> Lifted {
    let mut links = state_links.clone();
    let mut out_p = Items::new();
    let mut out_l = Items::new();
    // local id -> uid, per list and side, filled as lists are linked (tasks need their sections)
    let mut refs_p: HashMap<&str, HashMap<String, String>> = HashMap::new();
    let mut refs_l: HashMap<&str, HashMap<String, String>> = HashMap::new();

    for &(list, _, kind) in DEFS {
        let rows_p: Vec<&Row> = items_of(phone, list).collect();
        let rows_l: Vec<&Row> = items_of(laptop, list).collect();
        let lp = out_p.entry(list.to_string()).or_default();
        let ll = out_l.entry(list.to_string()).or_default();
        match kind {
            Kind::Natural(field) => {
                for r in rows_p {
                    if !s(r, field).is_empty() {
                        lp.insert(s(r, field).to_string(), prepare(list, r, &refs_p));
                    }
                }
                for r in rows_l {
                    if !s(r, field).is_empty() {
                        ll.insert(s(r, field).to_string(), prepare(list, r, &refs_l));
                    }
                }
            }
            Kind::Checks => {
                for (rows, refs, out) in [(&rows_p, &refs_p, &mut *lp), (&rows_l, &refs_l, &mut *ll)] {
                    for r in rows {
                        let Some(h) = local_id(r.get("habitId")).and_then(|id| refs.get("habits").and_then(|m| m.get(&id)).cloned()) else { continue };
                        let day = s(r, "dateId").to_string();
                        out.insert(format!("{h}|{day}"), Row::from_iter([("habitId".into(), json!(h)), ("dateId".into(), json!(day))]));
                    }
                }
            }
            Kind::Int => {
                let lk = links.entry(list.to_string()).or_default();
                let by_p: HashMap<String, String> = lk.iter().filter_map(|(u, l)| l.phone.clone().map(|id| (id, u.clone()))).collect();
                let by_l: HashMap<String, String> = lk.iter().filter_map(|(u, l)| l.laptop.clone().map(|id| (id, u.clone()))).collect();
                // Rows with no link to the other device: (local id, uid if linked on this side, row)
                let mut pool_p: Vec<(String, Option<String>, &Row)> = vec![];
                let mut pool_l: Vec<(String, Option<String>, &Row)> = vec![];
                let mut seen_p = HashSet::new();
                let mut seen_l = HashSet::new();
                for r in &rows_p {
                    let Some(id) = local_id(r.get("id")) else { continue };
                    if !seen_p.insert(id.clone()) {
                        continue;
                    }
                    match by_p.get(&id) {
                        Some(u) if lk[u].laptop.is_some() => {}
                        Some(u) => pool_p.push((id, Some(u.clone()), r)),
                        None => pool_p.push((id, None, r)),
                    }
                }
                for r in &rows_l {
                    let Some(id) = local_id(r.get("id")) else { continue };
                    if !seen_l.insert(id.clone()) {
                        continue;
                    }
                    match by_l.get(&id) {
                        Some(u) if lk[u].phone.is_some() => {}
                        Some(u) => pool_l.push((id, Some(u.clone()), r)),
                        None => pool_l.push((id, None, r)),
                    }
                }
                if !known_only {
                    // Match the pools by what the rows are; the same local id first
                    let mut by_ident: HashMap<String, Vec<usize>> = HashMap::new();
                    for (i, (_, _, r)) in pool_l.iter().enumerate() {
                        by_ident.entry(ident(list, r)).or_default().push(i);
                    }
                    let mut taken = vec![false; pool_l.len()];
                    for (pid, puid, r) in &pool_p {
                        let key = ident(list, r);
                        let found = by_ident.get(&key).and_then(|c| {
                            let free: Vec<usize> = c.iter().copied().filter(|&i| !taken[i]).collect();
                            free.iter().copied().find(|&i| &pool_l[i].0 == pid).or_else(|| free.first().copied())
                        });
                        let uid = match found {
                            Some(i) => {
                                taken[i] = true;
                                let (lid, luid, _) = &pool_l[i];
                                let uid = luid.clone().or_else(|| puid.clone()).unwrap_or_else(new_uid);
                                if let Some(other) = puid.as_ref().filter(|u| **u != uid) {
                                    lk.remove(other);
                                }
                                let e = lk.entry(uid.clone()).or_default();
                                e.laptop = Some(lid.clone());
                                uid
                            }
                            None => puid.clone().unwrap_or_else(new_uid),
                        };
                        lk.entry(uid).or_default().phone = Some(pid.clone());
                    }
                    for (i, (lid, luid, _)) in pool_l.iter().enumerate() {
                        if !taken[i] && luid.is_none() {
                            lk.entry(new_uid()).or_default().laptop = Some(lid.clone());
                        }
                    }
                }
                let by_p: HashMap<String, String> = lk.iter().filter_map(|(u, l)| l.phone.clone().map(|id| (id, u.clone()))).collect();
                let by_l: HashMap<String, String> = lk.iter().filter_map(|(u, l)| l.laptop.clone().map(|id| (id, u.clone()))).collect();
                for r in &rows_p {
                    if let Some(u) = local_id(r.get("id")).and_then(|id| by_p.get(&id)) {
                        lp.insert(u.clone(), prepare(list, r, &refs_p));
                    }
                }
                for r in &rows_l {
                    if let Some(u) = local_id(r.get("id")).and_then(|id| by_l.get(&id)) {
                        ll.insert(u.clone(), prepare(list, r, &refs_l));
                    }
                }
                refs_p.insert(list, by_p);
                refs_l.insert(list, by_l);
            }
        }
    }
    lift_spaces(phone, &mut out_p);
    lift_spaces(laptop, &mut out_l);
    lift_stores(phone, &mut out_p);
    lift_stores(laptop, &mut out_l);
    lift_data(phone, &refs_p, &mut out_p);
    lift_data(laptop, &refs_l, &mut out_l);
    Lifted { phone: out_p, laptop: out_l, links }
}

fn blocks_of(sp: &Row) -> Vec<Value> {
    match sp.get("blocks") {
        Some(Value::Array(b)) => b.clone(),
        _ => sp.get("blocksJson").and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or_default(),
    }
}

/// Spaces as three lists: the space rows, one row per block (its parent as `_parent`), and the
/// order of each parent's children
fn lift_spaces(root: &Row, out: &mut Items) {
    let mut spaces = BTreeMap::new();
    let mut blocks = BTreeMap::new();
    let mut order = BTreeMap::new();
    fn walk(space: &str, parent: &str, list: &[Value], blocks: &mut BTreeMap<String, Row>, order: &mut BTreeMap<String, Row>) {
        let mut ids = vec![];
        for b in list {
            let Some(b) = b.as_object() else { continue };
            let Some(id) = b.get("id").and_then(Value::as_str).filter(|i| !i.is_empty()) else { continue };
            let key = format!("{space}/{id}");
            if blocks.contains_key(&key) {
                continue;
            }
            let mut row = b.clone();
            let children = match row.remove("children") {
                Some(Value::Array(c)) => c,
                _ => vec![],
            };
            row.insert("_space".into(), json!(space));
            row.insert("_parent".into(), json!(parent));
            let mut v = Value::Object(row);
            canon_value(&mut v);
            blocks.insert(key, v.as_object().cloned().unwrap_or_default());
            ids.push(json!(id));
            walk(space, id, &children, blocks, order);
        }
        if !ids.is_empty() {
            order.insert(format!("{space}/{parent}"), Row::from_iter([("ids".into(), Value::Array(ids))]));
        }
    }
    for sp in items_of(root, "notionSpaces") {
        let id = s(sp, "id");
        if id.is_empty() {
            continue;
        }
        let mut row: Row = SPACE_FIELDS.iter().filter(|k| **k != "id").filter_map(|k| sp.get(*k).map(|v| ((*k).to_string(), v.clone()))).collect();
        let mut v = Value::Object(std::mem::take(&mut row));
        canon_value(&mut v);
        spaces.insert(id.to_string(), v.as_object().cloned().unwrap_or_default());
        walk(id, "", &blocks_of(sp), &mut blocks, &mut order);
    }
    out.insert("spaces".into(), spaces);
    out.insert("blocks".into(), blocks);
    out.insert("order".into(), order);
}

fn lift_stores(root: &Row, out: &mut Items) {
    for (list, key) in STORE_LISTS {
        let mut m = BTreeMap::new();
        for p in items_of(root, key) {
            let k = s(p, "key");
            if k.is_empty() || (*list == "supplements" && !SYNCED_PREFS.contains(&k)) {
                continue;
            }
            m.insert(k.to_string(), Row::from_iter([("type".into(), json!(s(p, "type"))), ("value".into(), json!(s(p, "value")))]));
        }
        out.insert((*list).into(), m);
    }
}

/// The data settings as items: "m|setting|key" for one entry of a map, "p|setting" for a whole value.
/// An entry whose item isn't known (not synced yet) is left out until it is.
fn lift_data(root: &Row, refs: &HashMap<&str, HashMap<String, String>>, out: &mut Items) {
    let mut m = BTreeMap::new();
    for p in items_of(root, "preferences") {
        let k = s(p, "key");
        if let Some((_, list)) = DATA_MAPS.iter().find(|d| d.0 == k) {
            let Ok(Value::Object(map)) = serde_json::from_str::<Value>(s(p, "value")) else { continue };
            for (ek, ev) in map {
                let key = if list.is_empty() { Some(ek.clone()) } else { refs.get(list).and_then(|r| r.get(&ek)).cloned() };
                if let Some(key) = key {
                    m.insert(format!("m|{k}|{key}"), Row::from_iter([("value".into(), ev)]));
                }
            }
        } else if DATA_PLAIN.contains(&k) {
            let mut v = s(p, "value").to_string();
            if k == "my_birthday_id" {
                match refs.get("birthdays").and_then(|r| r.get(&v)) {
                    Some(u) => v = u.clone(),
                    None => continue,
                }
            }
            m.insert(format!("p|{k}"), Row::from_iter([("type".into(), json!(s(p, "type"))), ("value".into(), json!(v))]));
        }
    }
    out.insert("data".into(), m);
}

/// Writes back the data settings that changed, each whole, with this device's own ids.
fn lower_data(merged: &BTreeMap<String, BTreeMap<String, (Row, Row)>>, side: Side, now: &Items, local: &HashMap<&str, HashMap<String, String>>, ops: &mut Ops) {
    let empty = BTreeMap::new();
    let m = merged.get("data").unwrap_or(&empty);
    let none: BTreeMap<String, Row> = BTreeMap::new();
    let have = now.get("data").unwrap_or(&none);
    let pick = |x: &(Row, Row)| if side == Side::Phone { x.0.clone() } else { x.1.clone() };
    let setting = |k: &str| k.split('|').nth(1).unwrap_or("").to_string();
    let mut touched = BTreeSet::new();
    for (k, x) in m {
        if have.get(k).is_none_or(|h| row_differs(&pick(x), h)) {
            touched.insert(setting(k));
        }
    }
    for k in have.keys().filter(|k| !m.contains_key(*k)) {
        touched.insert(setting(k));
    }
    for name in touched {
        if let Some((_, list)) = DATA_MAPS.iter().find(|d| d.0 == name) {
            let prefix = format!("m|{name}|");
            let mut obj = serde_json::Map::new();
            for (k, x) in m.range(prefix.clone()..) {
                let Some(key) = k.strip_prefix(&prefix) else { break };
                let key = if list.is_empty() { Some(key.to_string()) } else { local.get(list).and_then(|l| l.get(key)).cloned() };
                if let Some(key) = key {
                    obj.insert(key, pick(x).get("value").cloned().unwrap_or(Value::Null));
                }
            }
            if obj.is_empty() {
                ops.del("preferences", json!(name));
            } else {
                ops.up("preferences", json!({"key": name, "type": "string", "value": Value::Object(obj).to_string()}));
            }
        } else {
            match m.get(&format!("p|{name}")) {
                Some(x) => {
                    let r = pick(x);
                    let mut v = s(&r, "value").to_string();
                    if name == "my_birthday_id" {
                        match local.get("birthdays").and_then(|l| l.get(&v)) {
                            Some(id) => v = id.clone(),
                            None => continue,
                        }
                    }
                    ops.up("preferences", json!({"key": name, "type": s(&r, "type"), "value": v}));
                }
                None => ops.del("preferences", json!(name)),
            }
        }
        ops.changed += 1;
    }
}

// ---------------------------------------------------------------- merging

#[derive(Serialize, Clone, Debug)]
pub struct FieldDiff {
    pub field: String,
    pub phone: Value,
    pub laptop: Value,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    pub id: usize,
    pub list: String,
    pub uid: String,
    pub label: String,
    /// "edit", "phoneDeleted" (deleted on the phone, edited here) or "laptopDeleted"
    pub what: String,
    pub fields: Vec<FieldDiff>,
    pub can_keep_both: bool,
    #[serde(skip)]
    phone_pick: Option<Row>,
    #[serde(skip)]
    laptop_pick: Option<Row>,
}

/// The merge before the user's choices: each item's row for the phone and for the laptop
/// (the same except where each keeps its own way of writing an unchanged value)
pub struct Plan {
    pub merged: BTreeMap<String, BTreeMap<String, (Row, Row)>>,
    pub conflicts: Vec<Conflict>,
    pub lifted: Lifted,
}

enum Outcome {
    Keep(Row, Row),
    Drop,
    Conflict { what: &'static str, fields: Vec<FieldDiff>, phone_pick: Option<Row>, laptop_pick: Option<Row> },
}

fn changed(now: &Row, base: &Row) -> bool {
    now.iter().any(|(k, v)| !base.get(k).is_some_and(|b| same(v, b))) || base.keys().any(|k| !now.contains_key(k))
}

/// Empty enough that the other device's value simply fills it (only when there's no base)
fn is_blank(v: &Value) -> bool {
    match v {
        Value::Null => true,
        Value::Bool(b) => !b,
        Value::Number(n) => n.as_f64() == Some(0.0),
        Value::String(t) => matches!(t.trim(), "" | "[]" | "{}" | "null"),
        Value::Array(a) => a.is_empty(),
        Value::Object(o) => o.is_empty(),
    }
}

/// Three-way merge of a sequence (children order): one side's reorder wins, both sides'
/// additions and removals are kept. Never a conflict.
fn merge_seq(b: Option<&[Value]>, p: &[Value], l: &[Value]) -> Vec<Value> {
    if p == l {
        return p.to_vec();
    }
    if let Some(b) = b {
        if p == b {
            return l.to_vec();
        }
        if l == b {
            return p.to_vec();
        }
    }
    let base: Vec<Value> = b.map(<[Value]>::to_vec).unwrap_or_else(|| l.to_vec());
    let mut out: Vec<Value> = l.iter().filter(|x| !(base.contains(x) && !p.contains(x))).cloned().collect();
    let mut prev: Option<&Value> = None;
    for x in p {
        if !base.contains(x) && !out.contains(x) {
            let at = prev.and_then(|pv| out.iter().position(|y| y == pv)).map(|i| i + 1).unwrap_or(0);
            out.insert(at, x.clone());
        }
        if out.contains(x) {
            prev = Some(x);
        }
    }
    out
}

fn json_list(v: Option<&Value>) -> Vec<Value> {
    v.and_then(Value::as_str).and_then(|t| serde_json::from_str::<Vec<Value>>(t).ok()).unwrap_or_default()
}

/// Lists inside a day merged as sets: (field, key of an element)
fn day_set_key(field: &str, x: &Value) -> String {
    match field {
        "consumedFoodsJson" => match x["id"].as_str().filter(|i| !i.is_empty()) {
            Some(id) => id.to_string(),
            None => format!("{}|{}", x["foodName"].as_str().unwrap_or(""), x["timestamp"]),
        },
        "waterLogsJson" => x["id"].as_str().map(String::from).unwrap_or_else(|| x.to_string()),
        _ => x.to_string(),
    }
}
const DAY_SETS: &[&str] = &["consumedFoodsJson", "waterLogsJson", "completedSkincareRoutinesJson", "completedSkincareStepsJson", "completedSupplementsJson"];
const DAY_FOOD_TOTALS: &[&str] = &["calories", "protein", "carbs", "fats"];

/// Three-way set merge (each side against its own base); returns the merged list and the elements
/// only the phone added (used for totals when there's no base)
fn merge_set(field: &str, bp: Option<&Value>, bl: Option<&Value>, p: Option<&Value>, l: Option<&Value>) -> (Vec<Value>, Vec<Value>) {
    let (pl, ll) = (json_list(p), json_list(l));
    let key = |x: &Value| day_set_key(field, x);
    let p_keys: HashMap<String, &Value> = pl.iter().map(|x| (key(x), x)).collect();
    let l_keys: HashSet<String> = ll.iter().map(key).collect();
    let bp_keys: Option<HashMap<String, Value>> = bp.map(|v| json_list(Some(v)).into_iter().map(|x| (key(&x), x)).collect());
    let bl_keys: Option<HashMap<String, Value>> = bl.map(|v| json_list(Some(v)).into_iter().map(|x| (key(&x), x)).collect());
    let mut out = vec![];
    for x in &ll {
        let k = key(x);
        // removed on the phone since the last sync
        if bp_keys.as_ref().is_some_and(|b| b.contains_key(&k)) && !p_keys.contains_key(&k) {
            continue;
        }
        // edited on the phone (and not on the laptop): the phone's version
        let laptop_kept = bl_keys.as_ref().and_then(|b| b.get(&k)).is_some_and(|b| same(b, x));
        let phone_edited = p_keys.get(&k).is_some_and(|pv| bp_keys.as_ref().and_then(|b| b.get(&k)).is_some_and(|b| !same(b, pv)));
        out.push(if laptop_kept && phone_edited { (*p_keys[&k]).clone() } else { x.clone() });
    }
    let mut phone_added = vec![];
    for x in &pl {
        let k = key(x);
        let new_on_phone = match &bp_keys {
            Some(b) => !b.contains_key(&k),
            None => true,
        };
        // removed on the laptop since the last sync
        let laptop_removed = bl_keys.as_ref().is_some_and(|b| b.contains_key(&k)) && !l_keys.contains(&k);
        if new_on_phone && !l_keys.contains(&k) && !laptop_removed {
            out.push(x.clone());
            phone_added.push(x.clone());
        }
    }
    (out, phone_added)
}

/// Field by field. Returns the row for each device and the fields in conflict (left at the laptop's value).
fn merge_fields(list: &str, bp: Option<&Row>, bl: Option<&Row>, p: &Row, l: &Row) -> (Row, Row, Vec<FieldDiff>) {
    let mut out_p = Row::new();
    let mut out_l = Row::new();
    let mut conflicts = vec![];
    let based = bp.is_some() && bl.is_some();
    let mut done: HashSet<&str> = HashSet::new();

    if list == "dailyRecords" {
        let mut phone_added: HashMap<&str, Vec<Value>> = HashMap::new();
        for f in DAY_SETS {
            let (pv, lv) = (p.get(*f), l.get(*f));
            if pv.is_none() || lv.is_none() {
                continue;
            }
            let (merged, added) = merge_set(f, bp.and_then(|b| b.get(*f)), bl.and_then(|b| b.get(*f)), pv, lv);
            let text = json!(serde_json::to_string(&merged).unwrap_or_default());
            // Untouched lists keep each device's own text
            let unchanged = same(&json!(json_list(pv)), &json!(json_list(lv))) || json_list(lv).len() == merged.len() && same(&json!(json_list(lv)), &json!(merged));
            out_l.insert((*f).into(), if unchanged { lv.unwrap().clone() } else { text.clone() });
            out_p.insert((*f).into(), if same(&json!(json_list(pv)), &json!(merged)) { pv.unwrap().clone() } else { text });
            phone_added.insert(f, added);
            done.insert(f);
        }
        // Totals add up: the laptop's plus what the phone added since the last sync
        let additive: Vec<(&str, Option<&str>)> =
            DAY_FOOD_TOTALS.iter().map(|k| (*k, Some("consumedFoodsJson"))).chain([("waterIntakeMl", Some("waterLogsJson"))]).collect();
        for (k, source) in additive {
            let (Some(pv), Some(lv)) = (p.get(k).and_then(Value::as_f64), l.get(k).and_then(Value::as_f64)) else { continue };
            let total = match (bp.and_then(|b| b.get(k)).and_then(Value::as_f64), bl.and_then(|b| b.get(k)).and_then(Value::as_f64)) {
                (Some(bpv), Some(blv)) => {
                    let (pc, lc) = (pv != bpv, lv != blv);
                    match (pc, lc) {
                        (false, _) => lv,
                        (true, false) => pv,
                        (true, true) => lv + (pv - bpv),
                    }
                }
                _ if pv == lv => lv,
                _ => {
                    let added = phone_added.get(source.unwrap_or("")).cloned().unwrap_or_default();
                    let extra: f64 = if k == "waterIntakeMl" {
                        added.iter().map(|w| w["amountMl"].as_f64().unwrap_or(0.0) * w["hydrationFactor"].as_f64().unwrap_or(1.0)).sum()
                    } else {
                        added.iter().map(|f| f[k].as_f64().unwrap_or(0.0)).sum()
                    };
                    lv + extra
                }
            };
            let total = json!(total.max(0.0).round() as i64);
            out_l.insert(k.into(), if lv == total.as_f64().unwrap_or(0.0) { l[k].clone() } else { total.clone() });
            out_p.insert(k.into(), if pv == total.as_f64().unwrap_or(0.0) { p[k].clone() } else { total });
            done.insert(k);
        }
    }

    let keys: BTreeSet<&String> = p.keys().chain(l.keys()).collect();
    for k in keys {
        if done.contains(k.as_str()) {
            continue;
        }
        let (pv, lv) = (p.get(k), l.get(k));
        let (pv, lv) = match (pv, lv) {
            (Some(pv), None) => {
                out_p.insert(k.clone(), pv.clone());
                out_l.insert(k.clone(), pv.clone());
                continue;
            }
            (None, Some(lv)) => {
                out_p.insert(k.clone(), lv.clone());
                out_l.insert(k.clone(), lv.clone());
                continue;
            }
            (Some(pv), Some(lv)) => (pv, lv),
            (None, None) => continue,
        };
        // A device that doesn't know a field never "changed" it
        let pc = bp.map_or(true, |b| b.get(k).map_or(false, |bv| !same(pv, bv)));
        let lc = bl.map_or(true, |b| b.get(k).map_or(false, |bv| !same(lv, bv)));
        let pick = if same(pv, lv) {
            None
        } else {
            match (pc, lc) {
                (true, false) => Some(pv.clone()),
                (false, true) => Some(lv.clone()),
                (false, false) => None,
                (true, true) => {
                    if list == "spaces" && k == "updatedAt" {
                        Some(if pv.as_f64() > lv.as_f64() { pv.clone() } else { lv.clone() })
                    } else if list == "order" && k == "ids" {
                        let b = bl.and_then(|b| b.get(k)).and_then(Value::as_array).map(Vec::as_slice);
                        Some(Value::Array(merge_seq(b, pv.as_array().map(Vec::as_slice).unwrap_or(&[]), lv.as_array().map(Vec::as_slice).unwrap_or(&[]))))
                    } else if !based && is_blank(lv) {
                        Some(pv.clone())
                    } else if !based && is_blank(pv) {
                        Some(lv.clone())
                    } else {
                        conflicts.push(FieldDiff { field: k.clone(), phone: pv.clone(), laptop: lv.clone() });
                        Some(lv.clone())
                    }
                }
            }
        };
        match pick {
            // Unchanged (or the same on both): each keeps its own
            None => {
                out_p.insert(k.clone(), pv.clone());
                out_l.insert(k.clone(), lv.clone());
            }
            Some(v) => {
                out_p.insert(k.clone(), v.clone());
                out_l.insert(k.clone(), v);
            }
        }
    }
    (out_p, out_l, conflicts)
}

fn merge_item(list: &str, bp: Option<&Row>, bl: Option<&Row>, p: Option<&Row>, l: Option<&Row>) -> Outcome {
    // A children order is only a hint for the tree (never a question): whatever is left of it stays
    if list == "order" && (p.is_none() || l.is_none()) {
        return match p.or(l) {
            Some(r) => Outcome::Keep(r.clone(), r.clone()),
            None => Outcome::Drop,
        };
    }
    match (p, l) {
        (Some(p), Some(l)) => {
            let (out_p, out_l, fields) = merge_fields(list, bp, bl, p, l);
            if fields.is_empty() {
                return Outcome::Keep(out_p, out_l);
            }
            let mut phone_pick = out_l.clone();
            for f in &fields {
                phone_pick.insert(f.field.clone(), f.phone.clone());
            }
            Outcome::Conflict { what: "edit", fields, phone_pick: Some(phone_pick), laptop_pick: Some(out_l) }
        }
        (Some(p), None) => match bl {
            // Deleted on the laptop: gone, unless the phone changed it since
            Some(_) if bp.is_some_and(|b| changed(p, b)) => Outcome::Conflict { what: "laptopDeleted", fields: vec![], phone_pick: Some(p.clone()), laptop_pick: None },
            Some(_) => Outcome::Drop,
            None => Outcome::Keep(p.clone(), p.clone()),
        },
        (None, Some(l)) => match bp {
            Some(_) if bl.is_some_and(|b| changed(l, b)) => Outcome::Conflict { what: "phoneDeleted", fields: vec![], phone_pick: None, laptop_pick: Some(l.clone()) },
            Some(_) => Outcome::Drop,
            None => Outcome::Keep(l.clone(), l.clone()),
        },
        (None, None) => Outcome::Drop,
    }
}

/// Lists in merge order (the order lists last so they see the final blocks)
fn all_lists() -> Vec<&'static str> {
    DEFS.iter().map(|d| d.0).chain(["spaces", "blocks", "order"]).chain(STORE_LISTS.iter().map(|s| s.0)).chain(["data"]).collect()
}

pub fn plan(phone: &Row, laptop: &Row, state: &State) -> Plan {
    let lifted = lift(phone, laptop, &state.links, false);
    let mut merged: BTreeMap<String, BTreeMap<String, (Row, Row)>> = BTreeMap::new();
    let mut conflicts = vec![];
    let empty = BTreeMap::new();
    for list in all_lists() {
        let (p, l) = (lifted.phone.get(list).unwrap_or(&empty), lifted.laptop.get(list).unwrap_or(&empty));
        let (bp, bl) = (state.base_phone.get(list).unwrap_or(&empty), state.base_laptop.get(list).unwrap_or(&empty));
        let uids: BTreeSet<&String> = p.keys().chain(l.keys()).chain(bp.keys()).chain(bl.keys()).collect();
        let out = merged.entry(list.to_string()).or_default();
        for uid in uids {
            match merge_item(list, bp.get(uid), bl.get(uid), p.get(uid), l.get(uid)) {
                Outcome::Keep(rp, rl) => {
                    out.insert(uid.clone(), (rp, rl));
                }
                Outcome::Drop => {}
                Outcome::Conflict { what, fields, phone_pick, laptop_pick } => {
                    // Until chosen, the laptop's version stands
                    if let Some(r) = &laptop_pick {
                        out.insert(uid.clone(), (r.clone(), r.clone()));
                    }
                    let can_keep_both = what == "edit" && matches!(list, "blocks") || (what == "edit" && DEFS.iter().any(|d| d.0 == list && d.2 == Kind::Int));
                    conflicts.push(Conflict {
                        id: conflicts.len(),
                        list: list.to_string(),
                        uid: uid.clone(),
                        label: String::new(),
                        what: what.to_string(),
                        fields,
                        can_keep_both,
                        phone_pick,
                        laptop_pick,
                    });
                }
            }
        }
    }
    // A section is shown by its name, not its sync id
    for c in conflicts.iter_mut().filter(|c| c.list == "tasks") {
        for f in c.fields.iter_mut().filter(|f| f.field == "sectionId") {
            let name = |items: &Items, v: &Value| {
                v.as_str().and_then(|u| items.get("taskSections").and_then(|m| m.get(u))).map(|r| json!(s(r, "name"))).unwrap_or(json!("(none)"))
            };
            f.phone = name(&lifted.phone, &f.phone);
            f.laptop = name(&lifted.laptop, &f.laptop);
        }
    }
    let mut plan = Plan { merged, conflicts, lifted };
    for i in 0..plan.conflicts.len() {
        let c = &plan.conflicts[i];
        let row = c.laptop_pick.as_ref().or(c.phone_pick.as_ref()).cloned().unwrap_or_default();
        plan.conflicts[i].label = label(&c.list.clone(), &c.uid.clone(), &row, &plan);
    }
    plan
}

fn excerpt(t: &str) -> String {
    let t = t.trim();
    let short: String = t.chars().take(40).collect();
    if short.chars().count() < t.chars().count() { format!("{short}…") } else { short }
}

/// How an item is called on the conflict screen
fn label(list: &str, uid: &str, r: &Row, plan: &Plan) -> String {
    let q = |t: &str| format!("“{}”", excerpt(t));
    match list {
        "tasks" => format!("Task {}", q(s(r, "title"))),
        "taskSections" => format!("Task section {}", q(s(r, "name"))),
        "habits" => format!("Habit {}", q(s(r, "name"))),
        "dailyRecords" => format!("Daily log of {uid}"),
        "exercises" => format!("Workout: {} on {}", s(r, "exerciseName"), s(r, "dateId")),
        "workoutPresets" => format!("Workout routine {}", q(s(r, "presetName"))),
        "exerciseTemplates" => format!("Exercise {}", q(s(r, "name"))),
        "diaryNotes" => {
            let t = s(r, "title");
            if t.trim().is_empty() { format!("Journal entry of {}", s(r, "dateId")) } else { format!("Journal entry {}", q(t)) }
        }
        "noteTags" => format!("Journal tag {}", q(uid)),
        "skincareProducts" => format!("Skincare product {}", q(s(r, "name"))),
        "skincareRoutines" => format!("Skincare routine {}", q(s(r, "name"))),
        "foodItems" => format!("Food {}", q(s(r, "name"))),
        "fastingSessions" => "Fasting session".into(),
        "birthdays" => format!("Birthday {}", q(s(r, "name"))),
        "spaces" => format!("Space {}", q(s(r, "title"))),
        "blocks" => {
            let space = s(r, "_space");
            let title = plan.merged.get("spaces").and_then(|m| m.get(space)).map(|x| s(&x.1, "title").to_string()).unwrap_or_default();
            let what = if s(r, "content").trim().is_empty() { s(r, "type").to_lowercase() } else { q(s(r, "content")) };
            format!("Block {what} in {}", q(&title))
        }
        "supplements" => "Supplement list".into(),
        "templates" => "Space template".into(),
        "data" => match uid.split('|').nth(1).unwrap_or("") {
            "journal_tags" => "Tags of a journal entry".into(),
            "exercise_notes" => "Note on an exercise".into(),
            "habit_links" => "Habit that completes automatically".into(),
            "workout_seconds" => format!("Workout time on {}", uid.rsplit('|').next().unwrap_or("")),
            "progress_photos" => format!("Progress photo of {}", uid.rsplit('|').next().unwrap_or("")),
            "diary_voice" => format!("Voice notes of {}", uid.rsplit('|').next().unwrap_or("")),
            "private_tags" => "Private journal tags".into(),
            "habit_areas" => "Habit areas".into(),
            "profile_photo" => "Profile picture".into(),
            "my_birthday_id" => "Your own birthday".into(),
            _ => "Setting".into(),
        },
        _ => list.to_string(),
    }
}

// ---------------------------------------------------------------- the user's choices

/// conflict id -> "phone" | "laptop" | "both"
pub fn resolve(plan: &mut Plan, choices: &HashMap<usize, String>) -> Result<(), String> {
    let conflicts = std::mem::take(&mut plan.conflicts);
    for c in conflicts {
        let choice = choices.get(&c.id).map(String::as_str).ok_or_else(|| format!("No choice for {}", c.label))?;
        let out = plan.merged.entry(c.list.clone()).or_default();
        let pick = |r: &Option<Row>| r.clone();
        match choice {
            "phone" => match pick(&c.phone_pick) {
                Some(r) => {
                    out.insert(c.uid.clone(), (r.clone(), r));
                }
                None => {
                    out.remove(&c.uid);
                }
            },
            "laptop" => match pick(&c.laptop_pick) {
                Some(r) => {
                    out.insert(c.uid.clone(), (r.clone(), r));
                }
                None => {
                    out.remove(&c.uid);
                }
            },
            "both" if c.can_keep_both => {
                let (Some(l), Some(p)) = (c.laptop_pick.clone(), c.phone_pick.clone()) else { return Err("Can't keep both".into()) };
                out.insert(c.uid.clone(), (l.clone(), l));
                if c.list == "blocks" {
                    // A copy of the block right after it
                    let new_id = new_uid();
                    let mut p = p;
                    p.insert("id".into(), json!(new_id));
                    let (space, parent) = (s(&p, "_space").to_string(), s(&p, "_parent").to_string());
                    let old_id = c.uid.rsplit('/').next().unwrap_or_default().to_string();
                    out.insert(format!("{space}/{new_id}"), (p.clone(), p));
                    let order = plan.merged.entry("order".into()).or_default();
                    let entry = order.entry(format!("{space}/{parent}")).or_insert_with(|| {
                        let r = Row::from_iter([("ids".into(), json!([]))]);
                        (r.clone(), r)
                    });
                    for r in [&mut entry.0, &mut entry.1] {
                        let ids = r.entry("ids").or_insert(json!([]));
                        if let Some(a) = ids.as_array_mut() {
                            let at = a.iter().position(|x| x.as_str() == Some(old_id.as_str())).map(|i| i + 1).unwrap_or(a.len());
                            a.insert(at, json!(new_id));
                        }
                    }
                } else {
                    out.insert(new_uid(), (p.clone(), p));
                }
            }
            _ => return Err(format!("Unknown choice for {}", c.label)),
        }
    }
    Ok(())
}

// ---------------------------------------------------------------- lowering: uid rows -> device writes

/// Writes for one device in backup.json's shape: `upsert` lists of rows (spaces with their block
/// tree), `delete` lists of local keys
#[derive(Serialize, Deserialize, Default, Debug, Clone)]
pub struct Ops {
    #[serde(default)]
    pub upsert: Map<String, Value>,
    #[serde(default)]
    pub delete: Map<String, Value>,
    #[serde(skip)]
    pub added: usize,
    #[serde(skip)]
    pub changed: usize,
    #[serde(skip)]
    pub removed: usize,
}

impl Ops {
    fn up(&mut self, list: &str, v: Value) {
        self.upsert.entry(list).or_insert(json!([])).as_array_mut().unwrap().push(v);
    }
    fn del(&mut self, list: &str, v: Value) {
        self.delete.entry(list).or_insert(json!([])).as_array_mut().unwrap().push(v);
        self.removed += 1;
    }
    pub fn is_empty(&self) -> bool {
        self.upsert.is_empty() && self.delete.is_empty()
    }
}

/// The block trees of one device's version of the merge
fn build_trees(merged: &BTreeMap<String, BTreeMap<String, (Row, Row)>>, side: Side) -> HashMap<String, Vec<Value>> {
    let pick = |x: &(Row, Row)| if side == Side::Phone { x.0.clone() } else { x.1.clone() };
    let empty = BTreeMap::new();
    let spaces = merged.get("spaces").unwrap_or(&empty);
    let blocks = merged.get("blocks").unwrap_or(&empty);
    let order = merged.get("order").unwrap_or(&empty);
    // space -> parent -> children ids (in order)
    let mut kids: HashMap<String, HashMap<String, Vec<String>>> = HashMap::new();
    let mut rows: HashMap<String, Row> = HashMap::new();
    for (key, b) in blocks {
        let r = pick(b);
        let space = s(&r, "_space").to_string();
        if !spaces.contains_key(&space) {
            continue;
        }
        rows.insert(key.clone(), r);
    }
    let parent_of = |key: &str, rows: &HashMap<String, Row>| -> String {
        let r = &rows[key];
        let (space, parent) = (s(r, "_space"), s(r, "_parent"));
        if parent.is_empty() || !rows.contains_key(&format!("{space}/{parent}")) { String::new() } else { parent.to_string() }
    };
    let mut keys: Vec<&String> = rows.keys().collect();
    keys.sort();
    for key in &keys {
        let r = &rows[*key];
        let space = s(r, "_space").to_string();
        let parent = parent_of(key, &rows);
        kids.entry(space).or_default().entry(parent).or_default();
    }
    for (space, by_parent) in kids.iter_mut() {
        for (parent, list) in by_parent.iter_mut() {
            let listed: Vec<String> = order
                .get(&format!("{space}/{parent}"))
                .map(pick)
                .and_then(|r| r.get("ids").and_then(Value::as_array).cloned())
                .unwrap_or_default()
                .into_iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let mut seen = HashSet::new();
            for id in listed {
                let key = format!("{space}/{id}");
                if rows.contains_key(&key) && parent_of(&key, &rows) == *parent && seen.insert(id.clone()) {
                    list.push(id);
                }
            }
            for key in &keys {
                let r = &rows[*key];
                if s(r, "_space") == space && parent_of(key, &rows) == *parent {
                    let id = s(r, "id").to_string();
                    if seen.insert(id.clone()) {
                        list.push(id);
                    }
                }
            }
        }
    }
    fn build(space: &str, parent: &str, kids: &HashMap<String, HashMap<String, Vec<String>>>, rows: &HashMap<String, Row>, seen: &mut HashSet<String>) -> Vec<Value> {
        let mut out = vec![];
        for id in kids.get(space).and_then(|m| m.get(parent)).into_iter().flatten() {
            if !seen.insert(id.clone()) {
                continue;
            }
            let mut r = rows[&format!("{space}/{id}")].clone();
            r.remove("_space");
            r.remove("_parent");
            r.insert("children".into(), Value::Array(build(space, id, kids, rows, seen)));
            out.push(Value::Object(r));
        }
        out
    }
    let mut trees = HashMap::new();
    for space in spaces.keys() {
        let mut seen = HashSet::new();
        let mut tree = build(space, "", &kids, &rows, &mut seen);
        // Blocks moved into each other on the two devices (a loop) end up at the top
        for key in &keys {
            let r = &rows[*key];
            if s(r, "_space") == space && !seen.contains(s(r, "id")) {
                let mut r = r.clone();
                seen.insert(s(&r, "id").to_string());
                r.remove("_space");
                r.remove("_parent");
                r.insert("children".into(), json!([]));
                tree.push(Value::Object(r));
            }
        }
        trees.insert(space.clone(), tree);
    }
    trees
}

/// The device's space trees as they are now (to tell whether a space needs writing)
fn current_trees(root: &Row) -> HashMap<String, Value> {
    items_of(root, "notionSpaces").map(|sp| (s(sp, "id").to_string(), Value::Array(blocks_of(sp)))).collect()
}

/// Local ids for new rows: list -> next free id
pub type NextIds = HashMap<String, i64>;

/// One device's writes. `root` is that device's data as sent (for its current space trees),
/// `now` its lifted rows, `links` gets the ids given to new rows.
pub fn lower(merged: &BTreeMap<String, BTreeMap<String, (Row, Row)>>, side: Side, root: &Row, now: &Items, links: &mut Links, next: &mut NextIds) -> Ops {
    let mut ops = Ops::default();
    let empty = BTreeMap::new();
    let none: BTreeMap<String, Row> = BTreeMap::new();
    let pick = |x: &(Row, Row)| if side == Side::Phone { x.0.clone() } else { x.1.clone() };
    // uid -> local id per list, for references
    let mut local: HashMap<&str, HashMap<String, String>> = HashMap::new();
    for &(list, _, kind) in DEFS {
        let m = merged.get(list).unwrap_or(&empty);
        let have = now.get(list).unwrap_or(&none);
        match kind {
            Kind::Int => {
                let lk = links.entry(list.to_string()).or_default();
                let mut ids = HashMap::new();
                for (uid, x) in m {
                    let mut row = pick(x);
                    let existing = lk.get(uid).and_then(|l| if side == Side::Phone { l.phone.clone() } else { l.laptop.clone() });
                    // An id linked but not on the device any more (an earlier sync that didn't finish) is given again
                    let existing = existing.filter(|_| have.contains_key(uid));
                    let id = match existing {
                        Some(id) => id,
                        None => {
                            let n = next.entry(list.to_string()).or_insert(1);
                            let id = n.to_string();
                            *n += 1;
                            let e = lk.entry(uid.clone()).or_default();
                            if side == Side::Phone { e.phone = Some(id.clone()) } else { e.laptop = Some(id.clone()) }
                            id
                        }
                    };
                    ids.insert(uid.clone(), id.clone());
                    let is_new = !have.contains_key(uid);
                    let differs = have.get(uid).is_none_or(|h| row_differs(&row, h));
                    if !differs {
                        continue;
                    }
                    if list == "tasks" {
                        let sec = local.get("taskSections").and_then(|m| m.get(s(&row, "sectionId"))).cloned();
                        let fallback = local.get("taskSections").and_then(|m| m.values().filter_map(|v| v.parse::<i64>().ok()).min()).unwrap_or(0);
                        row.insert("sectionId".into(), json!(sec.and_then(|v| v.parse::<i64>().ok()).unwrap_or(fallback)));
                    }
                    if list == "foodItems" {
                        row.insert("isUserCreated".into(), json!(true));
                    }
                    row.insert("id".into(), json!(id.parse::<i64>().unwrap_or(0)));
                    ops.up(list, Value::Object(row));
                    if is_new { ops.added += 1 } else { ops.changed += 1 }
                }
                for uid in have.keys() {
                    if !m.contains_key(uid) {
                        if let Some(id) = lk.get(uid).and_then(|l| if side == Side::Phone { l.phone.clone() } else { l.laptop.clone() }) {
                            ops.del(list, json!(id.parse::<i64>().unwrap_or(0)));
                        }
                    }
                }
                local.insert(list, ids);
            }
            Kind::Natural(field) => {
                for (uid, x) in m {
                    let row = pick(x);
                    match have.get(uid) {
                        Some(h) if !row_differs(&row, h) => continue,
                        Some(_) => ops.changed += 1,
                        None => ops.added += 1,
                    }
                    let mut row = row;
                    row.insert(field.into(), json!(uid));
                    ops.up(list, Value::Object(row));
                }
                for uid in have.keys() {
                    if !m.contains_key(uid) {
                        ops.del(list, json!(uid));
                    }
                }
            }
            Kind::Checks => {
                let habits = local.get("habits").cloned().unwrap_or_default();
                for (uid, x) in m {
                    if have.contains_key(uid) {
                        continue;
                    }
                    let r = pick(x);
                    let Some(h) = habits.get(s(&r, "habitId")).and_then(|v| v.parse::<i64>().ok()) else { continue };
                    ops.up(list, json!({"habitId": h, "dateId": s(&r, "dateId")}));
                    ops.added += 1;
                }
                // Deleting needs the device's own habit id: the uid is "habitUid|day"
                let lk = links.get("habits").cloned().unwrap_or_default();
                for uid in have.keys() {
                    if !m.contains_key(uid) {
                        let (h, day) = uid.split_once('|').unwrap_or((uid, ""));
                        if let Some(id) = lk.get(h).and_then(|l| if side == Side::Phone { l.phone.clone() } else { l.laptop.clone() }) {
                            ops.del(list, json!({"habitId": id.parse::<i64>().unwrap_or(0), "dateId": day}));
                        }
                    }
                }
            }
        }
    }

    // Spaces: written whole (row and block tree) when anything in them changed
    let trees = build_trees(merged, side);
    let current = current_trees(root);
    let spaces = merged.get("spaces").unwrap_or(&empty);
    let have = now.get("spaces").unwrap_or(&none);
    for (id, x) in spaces {
        let row = pick(x);
        let tree = Value::Array(trees.get(id).cloned().unwrap_or_default());
        let is_new = !have.contains_key(id);
        let row_changed = have.get(id).is_none_or(|h| row_differs(&row, h));
        let tree_changed = current.get(id).is_none_or(|t| differs(&tree, t) || tree_shape(&tree) != tree_shape(t));
        if !is_new && !row_changed && !tree_changed {
            continue;
        }
        let mut out = row;
        out.insert("id".into(), json!(id));
        out.insert("blocks".into(), tree);
        ops.up("notionSpaces", Value::Object(out));
        if is_new { ops.added += 1 } else { ops.changed += 1 }
    }
    for id in have.keys() {
        if !spaces.contains_key(id) {
            ops.del("notionSpaces", json!(id));
        }
    }

    for (list, key) in STORE_LISTS {
        let m = merged.get(*list).unwrap_or(&empty);
        let have = now.get(*list).unwrap_or(&none);
        for (k, x) in m {
            let r = pick(x);
            match have.get(k) {
                Some(h) if !row_differs(&r, h) => continue,
                Some(_) => ops.changed += 1,
                None => ops.added += 1,
            }
            ops.up(key, json!({"key": k, "type": s(&r, "type"), "value": s(&r, "value")}));
        }
        for k in have.keys() {
            if !m.contains_key(k) {
                ops.del(key, json!(k));
            }
        }
    }
    lower_data(merged, side, now, &local, &mut ops);
    ops
}

/// The ids in a tree, in order with their nesting (a move or reorder changes it)
fn tree_shape(v: &Value) -> String {
    match v {
        Value::Array(a) => a
            .iter()
            .map(|b| format!("{}({})", b.get("id").and_then(Value::as_str).unwrap_or(""), tree_shape(b.get("children").unwrap_or(&json!([])))))
            .collect::<Vec<_>>()
            .join(","),
        _ => String::new(),
    }
}

/// Each device's rows as they'll be after the writes (the bases for next time)
pub fn base_of(phone_after: &Row, laptop_after: &Row, links: &Links) -> (Items, Items) {
    let l = lift(phone_after, laptop_after, links, true);
    (l.phone, l.laptop)
}

/// Writes into backup-shaped data the way the apps write them (the test phone, and tests)
pub fn apply_to_root(root: &mut Row, ops: &Ops) {
    let key_of = |list: &str, r: &Value| -> String {
        match list {
            "dailyRecords" => r["dateId"].as_str().unwrap_or("").to_string(),
            "noteTags" => r["name"].as_str().unwrap_or("").to_string(),
            "habitChecks" => format!("{}|{}", r["habitId"], r["dateId"].as_str().unwrap_or("")),
            "notionSpaces" => r["id"].as_str().unwrap_or("").to_string(),
            "preferences" | "templatePrefs" => r["key"].as_str().unwrap_or("").to_string(),
            _ => r["id"].to_string(),
        }
    };
    for (list, rows) in &ops.delete {
        let gone: Vec<String> = rows
            .as_array()
            .into_iter()
            .flatten()
            .map(|v| if list == "habitChecks" { key_of(list, v) } else { v.as_str().map(String::from).unwrap_or_else(|| v.to_string()) })
            .collect();
        if let Some(a) = root.get_mut(list).and_then(Value::as_array_mut) {
            a.retain(|r| !gone.contains(&key_of(list, r)));
        }
    }
    for (list, rows) in &ops.upsert {
        let Some(a) = root.entry(list.clone()).or_insert(json!([])).as_array_mut() else { continue };
        for r in rows.as_array().into_iter().flatten() {
            let k = key_of(list, r);
            match a.iter_mut().find(|x| key_of(list, x) == k) {
                Some(x) => *x = r.clone(),
                None => a.push(r.clone()),
            }
        }
    }
}

#[cfg(test)]
mod tests;
