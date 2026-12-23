//! A stand-in laptop for the phone's sync test (`SyncInteropTest.kt` in the Android project):
//! the real sync code on a throwaway database in %TEMP%\loom-sync-interop. It writes the window's
//! status to status.json (the phone test reads the code from it), picks "phone" for every
//! conflict, and after each sync writes the laptop's data to laptop-<n>.json.
//!
//!     cargo run --example sync_laptop
//!
//! Between the first and second sync it edits the shared birthday here, so the second sync has a
//! conflict to choose.

use loom_lib::sync::net::{Host, Hub, Status};
use loom_lib::{backup, db};
use rusqlite::Connection;
use serde_json::json;
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};

#[derive(Clone)]
struct Laptop {
    db: Arc<Mutex<Connection>>,
    dir: PathBuf,
}

impl Host for Laptop {
    fn with_db<R>(&self, f: impl FnOnce(&mut Connection) -> R) -> R {
        f(&mut self.db.lock().unwrap())
    }
    fn media_dir(&self) -> PathBuf {
        self.dir.join("media")
    }
    fn backups_dir(&self) -> PathBuf {
        self.dir.join("backups")
    }
    fn show(&self, s: &Status) {
        let _ = std::fs::write(self.dir.join("status.json"), serde_json::to_string_pretty(s).unwrap());
    }
}

fn main() {
    let dir = std::env::temp_dir().join("loom-sync-interop");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("media")).unwrap();
    std::fs::write(dir.join("media").join("media_laptop.jpg"), b"laptop photo").unwrap();
    let conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();
    let row = |v: serde_json::Value| v.as_object().unwrap().clone();
    db::save(&conn, "birthdays", &row(json!({"id": 1, "name": "Sara", "calendar": "GREGORIAN", "month": 3, "day": 4, "year": 0, "note": "", "remindDaysBefore": 1, "createdAt": 1}))).unwrap();
    db::save(&conn, "tasks", &row(json!({"id": 3, "title": "Laptop task", "description": "", "targetDate": "", "isCompleted": false, "status": "TODO", "priority": 0,
        "tagsJson": "[]", "sectionId": 0, "subtasksJson": "[]", "isRecurring": false, "recurringInterval": "NONE", "completionDateMillis": 0}))).unwrap();
    let host = Laptop { db: Arc::new(Mutex::new(conn)), dir: dir.clone() };
    let hub = Hub::default();

    for round in 1..=2 {
        let st = hub.open(host.clone(), 47321, false).unwrap();
        host.show(&st);
        println!("round {round}: listening on port {} with code {}", st.port, st.code);
        loop {
            let s = hub.status();
            if s.stage == "choosing" {
                let picks: HashMap<usize, String> = s.conflicts.iter().map(|c| (c.id, "phone".to_string())).collect();
                println!("round {round}: {} conflict(s): {:?}", picks.len(), s.conflicts.iter().map(|c| &c.label).collect::<Vec<_>>());
                let _ = hub.choose(picks);
            }
            if s.stage == "done" || !s.open {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let s = hub.status();
        println!("round {round}: {} {}", s.stage, s.message);
        while hub.status().open {
            std::thread::sleep(Duration::from_millis(50));
        }
        let data = host.with_db(|c| backup::build_json(c).unwrap());
        std::fs::write(dir.join(format!("laptop-{round}.json")), serde_json::to_string_pretty(&data).unwrap()).unwrap();
        if s.stage != "done" {
            std::process::exit(1);
        }
        // Something to disagree about next time
        host.with_db(|c| c.execute("UPDATE birthdays SET note = 'laptop note'", []).unwrap());
    }
    // The phone test runs only while this is listening
    let _ = std::fs::remove_file(dir.join("status.json"));
}
