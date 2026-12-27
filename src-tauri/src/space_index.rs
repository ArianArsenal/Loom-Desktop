//! What the Spaces list, Home and Health need from every space without loading each block tree into
//! the window: which spaces a space links to, its cards pinned to Home or Health, and its text for
//! search. Kept per space and only worked out again when that space's blocks changed.

use rusqlite::Connection;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    hash::{Hash, Hasher},
};

#[derive(Default)]
pub struct Summary {
    /// Space ids from link blocks, in reading order (repeats removed)
    pub links: Vec<String>,
    /// CARD blocks whose pinnedTab names Home and/or Health (with everything inside them)
    pub pins: Vec<Value>,
    /// Every bit of text inside, lower-cased with Arabic ي/ك/ى read as Persian ی/ک (as the search box does)
    pub text: String,
}

/// Search folding, the same as the window's `normalize` (journal.ts)
pub fn fold(t: &str) -> String {
    t.to_lowercase().replace('ي', "ی").replace('ك', "ک").replace('ى', "ی")
}

/// A table cell's text: stored as {"text":…} JSON, or plain text in older spaces
fn cell_text(raw: &str) -> String {
    if raw.trim().is_empty() {
        return String::new();
    }
    match serde_json::from_str::<Value>(raw) {
        Ok(Value::Object(c)) => c.get("text").and_then(Value::as_str).unwrap_or_default().to_string(),
        _ => raw.to_string(),
    }
}

pub fn summarize(blocks: &Value) -> Summary {
    let mut s = Summary::default();
    let mut text = String::new();
    let mut seen = HashSet::new();
    fn walk(list: &Value, s: &mut Summary, text: &mut String, seen: &mut HashSet<String>) {
        for b in list.as_array().into_iter().flatten() {
            let str_of = |k: &str| b.get(k).and_then(Value::as_str).unwrap_or_default();
            let mut add = |t: &str| {
                if !t.is_empty() {
                    text.push_str(&t.replace('\u{200b}', ""));
                    text.push(' ');
                }
            };
            add(str_of("content"));
            for row in b.get("tableData").and_then(Value::as_array).into_iter().flatten() {
                for c in row.as_array().into_iter().flatten() {
                    add(&cell_text(c.as_str().unwrap_or_default()));
                }
            }
            for g in b.get("galleryItems").and_then(Value::as_array).into_iter().flatten() {
                add(g.get("title").and_then(Value::as_str).unwrap_or_default());
                add(g.get("comment").and_then(Value::as_str).unwrap_or_default());
            }
            for day in b.get("calendarEvents").and_then(Value::as_object).into_iter().flat_map(|m| m.values()) {
                for ev in day.as_array().into_iter().flatten() {
                    add(ev.get("title").and_then(Value::as_str).unwrap_or_default());
                    add(ev.get("details").and_then(Value::as_str).unwrap_or_default());
                }
            }
            match str_of("type") {
                "SPACE" if !str_of("url").is_empty() && seen.insert(str_of("url").to_string()) => s.links.push(str_of("url").to_string()),
                "CARD" if !str_of("pinnedTab").trim().is_empty() => s.pins.push(b.clone()),
                _ => {}
            }
            if let Some(kids) = b.get("children") {
                walk(kids, s, text, seen);
            }
        }
    }
    walk(blocks, &mut s, &mut text, &mut seen);
    s.text = fold(&text);
    s
}

/// The summaries, kept between calls (keyed by space, with a hash of its stored blocks).
#[derive(Default)]
pub struct Index(std::sync::Mutex<HashMap<String, (u64, Summary)>>);

impl Index {
    /// Brings every space's summary up to date from its stored blocks (only changed spaces are read
    /// again) and hands them over.
    pub fn with<R>(&self, rows: Vec<(String, String)>, f: impl FnOnce(&HashMap<String, (u64, Summary)>) -> R) -> R {
        let mut ix = self.0.lock().unwrap_or_else(|p| p.into_inner());
        let live: HashSet<&str> = rows.iter().map(|(id, _)| id.as_str()).collect();
        ix.retain(|k, _| live.contains(k.as_str()));
        for (id, raw) in &rows {
            let mut h = std::collections::hash_map::DefaultHasher::new();
            raw.hash(&mut h);
            let h = h.finish();
            if ix.get(id).map(|e| e.0) != Some(h) {
                let blocks: Value = serde_json::from_str(raw).unwrap_or(Value::Array(vec![]));
                ix.insert(id.clone(), (h, summarize(&blocks)));
            }
        }
        f(&ix)
    }
}

/// Every space's stored blocks, as text (copied out quickly; the work happens without the database).
pub fn rows(conn: &Connection) -> Result<Vec<(String, String)>, String> {
    let mut st = conn.prepare("SELECT spaceId, blocks FROM space_blocks").map_err(crate::db::e)?;
    let out = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(crate::db::e)?.collect::<Result<Vec<_>, _>>().map_err(crate::db::e)?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn finds_links_pins_and_text_inside_every_block() {
        let blocks = json!([
            {"id": "a", "type": "TEXT", "content": "\u{200b}Cook Book كيك", "children": []},
            {"id": "b", "type": "TOGGLE", "content": "More", "children": [
                {"id": "c", "type": "SPACE", "url": "S2", "children": []},
                {"id": "d", "type": "SPACE", "url": "S2", "children": []},
                {"id": "e", "type": "TABLE", "tableData": [["{\"text\":\"Flour\"}", "old plain"]], "children": []}
            ]},
            {"id": "f", "type": "CARD", "content": "Today", "pinnedTab": "Home", "children": [{"id": "g", "type": "TODO", "content": "Buy milk", "children": []}]},
            {"id": "h", "type": "CALENDAR", "calendarEvents": {"2026-12-26": [{"title": "Party", "details": "at 8"}]}, "children": []},
            {"id": "i", "type": "GALLERY", "galleryItems": [{"title": "Snow", "comment": "first"}], "children": []}
        ]);
        let s = summarize(&blocks);
        assert_eq!(s.links, ["S2"]);
        assert_eq!(s.pins.len(), 1);
        assert_eq!(s.pins[0]["children"][0]["content"], "Buy milk");
        for word in ["cook book کیک", "flour", "old plain", "buy milk", "party", "at 8", "snow", "first"] {
            assert!(s.text.contains(word), "{word} in {}", s.text);
        }
        assert!(!s.text.contains('\u{200b}'));
    }

    #[test]
    fn only_changed_spaces_are_read_again() {
        let ix = Index::default();
        let rows = |t: &str| vec![("S1".to_string(), format!("[{{\"id\":\"a\",\"type\":\"TEXT\",\"content\":\"{t}\",\"children\":[]}}]"))];
        assert!(ix.with(rows("hello"), |m| m["S1"].1.text.contains("hello")));
        assert!(ix.with(rows("bye"), |m| m["S1"].1.text.contains("bye")));
        assert!(ix.with(vec![], |m| m.is_empty()));
    }
}
