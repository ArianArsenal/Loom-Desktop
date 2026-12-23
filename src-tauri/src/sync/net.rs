//! The sync session. The laptop listens only while its Sync window is open (and at most a few
//! minutes), announcing itself on the Wi-Fi with mDNS; the phone looks for it only while its Sync
//! screen is open. Nothing runs in the background, and nothing leaves the local network.
//!
//! Frames: a 4-byte big-endian length, then JSON (plain only for the handshake) or, after it,
//! AES-256-GCM sealed JSON or file bytes. The phone's `data/sync/SyncSession.kt` speaks the same.
//!
//! First pairing: SPAKE2 with the 6-digit code -> pairing key kept on both. Every sync: both send
//! fresh random values, prove they hold the pairing key, and get this session's keys from them.

use super::crypto::{self, hex, unhex, Seal, Spake};
use super::engine::{self, Conflict, Ops, Row, Side};
use super::store;
use crate::{backup, db};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    time::{Duration, Instant},
};

pub const SERVICE: &str = "_loom-sync._tcp.local.";
pub const VERSION: i64 = 1;
/// How long the laptop waits for the phone once the window is open
const LISTEN_FOR: Duration = Duration::from_secs(180);
const MAX_FRAME: usize = 256 << 20;
const CHUNK: usize = 1 << 20;
const PAIR_ID: &str = "sync_pair_id";
const PAIR_KEY: &str = "sync_pair_key";
const PHONE_NAME: &str = "sync_phone_name";
const LAST_SYNC: &str = "sync_last";
const PHONE_GEN: &str = "sync_phone_gen";

/// What the laptop app gives a session: its database, media folder, and a way to show progress
pub trait Host: Clone + Send + 'static {
    fn with_db<R>(&self, f: impl FnOnce(&mut Connection) -> R) -> R;
    fn media_dir(&self) -> PathBuf;
    fn backups_dir(&self) -> PathBuf;
    fn show(&self, status: &Status);
}

#[derive(Serialize, Clone, Default, Debug)]
pub struct Counts {
    pub added: usize,
    pub changed: usize,
    pub removed: usize,
}

#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    /// What changed on the phone, and here
    pub phone: Counts,
    pub laptop: Counts,
    pub files_in: usize,
    pub files_out: usize,
}

#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub open: bool,
    /// waiting | pairing | syncing | choosing | done | error
    pub stage: String,
    pub code: String,
    pub addresses: Vec<String>,
    pub port: u16,
    pub phone: Option<String>,
    pub message: String,
    pub conflicts: Vec<Conflict>,
    pub summary: Option<Summary>,
    pub last_sync: Option<i64>,
}

/// The Sync window's session (one at a time)
#[derive(Default)]
pub struct Hub {
    status: Arc<Mutex<Status>>,
    stop: Arc<AtomicBool>,
    running: Arc<AtomicBool>,
    choices: Arc<Mutex<Option<mpsc::Sender<HashMap<usize, String>>>>>,
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn laptop_pref(conn: &Connection, key: &str) -> Option<String> {
    db::prefs(conn, "laptop").ok()?.into_iter().find(|p| p["key"] == key).and_then(|p| p["value"].as_str().map(String::from))
}
fn set_laptop_pref(conn: &Connection, key: &str, value: Option<&str>) -> Result<(), String> {
    db::set_pref(conn, "laptop", key, "string", value)
}

pub fn new_code() -> String {
    let b: [u8; 4] = crypto::random();
    format!("{:06}", u32::from_le_bytes(b) % 1_000_000)
}

/// This computer's addresses on the local network (shown for typing in when discovery is blocked)
pub fn local_addresses() -> Vec<String> {
    let mut out = vec![];
    // The interface the default route uses (no packet is sent)
    if let Ok(s) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if s.connect("192.168.1.1:9").is_ok() || s.connect("10.0.0.1:9").is_ok() {
            if let Ok(a) = s.local_addr() {
                if !a.ip().is_loopback() && !a.ip().is_unspecified() {
                    out.push(a.ip().to_string());
                }
            }
        }
    }
    out
}

pub fn computer_name() -> String {
    std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_else(|_| "Laptop".into())
}

impl Hub {
    pub fn status(&self) -> Status {
        self.status.lock().unwrap_or_else(|p| p.into_inner()).clone()
    }

    /// Paired phone and last sync, for the Settings card
    pub fn info<H: Host>(&self, host: &H) -> Status {
        let mut s = self.status();
        host.with_db(|c| {
            s.phone = laptop_pref(c, PHONE_NAME).filter(|_| laptop_pref(c, PAIR_KEY).is_some());
            s.last_sync = laptop_pref(c, LAST_SYNC).and_then(|v| v.parse().ok());
        });
        s
    }

    pub fn unpair<H: Host>(&self, host: &H) -> Result<(), String> {
        host.with_db(|c| {
            for k in [PAIR_ID, PAIR_KEY, PHONE_NAME, LAST_SYNC, PHONE_GEN] {
                set_laptop_pref(c, k, None)?;
            }
            store::reset(c)
        })
    }

    pub fn choose(&self, choices: HashMap<usize, String>) -> Result<(), String> {
        let tx = self.choices.lock().unwrap_or_else(|p| p.into_inner()).clone();
        tx.ok_or("Nothing to choose now")?.send(choices).map_err(|_| "The sync has ended".to_string())
    }

    pub fn close(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }

    /// Opens the window's listener. `port` 0 picks a free one.
    pub fn open<H: Host>(&self, host: H, port: u16, announce: bool) -> Result<Status, String> {
        if self.running.load(Ordering::SeqCst) {
            return Ok(self.status());
        }
        let listener = TcpListener::bind(("0.0.0.0", port)).map_err(|e| format!("Couldn't start listening on the network: {e}"))?;
        listener.set_nonblocking(true).map_err(db::e)?;
        let port = listener.local_addr().map_err(db::e)?.port();
        let addresses: Vec<String> = local_addresses().into_iter().map(|ip| format!("{ip}:{port}")).collect();
        let mdns = if announce { announce_mdns(port).ok() } else { None };
        self.stop.store(false, Ordering::SeqCst);
        self.running.store(true, Ordering::SeqCst);
        {
            let mut s = self.status.lock().unwrap_or_else(|p| p.into_inner());
            *s = Status { open: true, stage: "waiting".into(), code: new_code(), addresses, port, ..Default::default() };
            host.with_db(|c| {
                s.phone = laptop_pref(c, PHONE_NAME).filter(|_| laptop_pref(c, PAIR_KEY).is_some());
                s.last_sync = laptop_pref(c, LAST_SYNC).and_then(|v| v.parse().ok());
            });
        }
        let (status, stop, running, choices) = (self.status.clone(), self.stop.clone(), self.running.clone(), self.choices.clone());
        std::thread::spawn(move || {
            let mut deadline = Instant::now() + LISTEN_FOR;
            let mut wrong = 0;
            let mut finished = false;
            while !stop.load(Ordering::SeqCst) && Instant::now() < deadline && !finished {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let _ = stream.set_nonblocking(false);
                        let mut session = Session { host: host.clone(), status: status.clone(), stop: stop.clone(), choices: choices.clone() };
                        match session.run(stream) {
                            Ok(()) => finished = true,
                            Err(Failure::WrongCode) => {
                                wrong += 1;
                                let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
                                if wrong >= 3 {
                                    s.stage = "error".into();
                                    s.message = "The code was wrong 3 times, so syncing stopped. Open Sync again to get a new code.".into();
                                    finished = true;
                                } else {
                                    s.stage = "waiting".into();
                                    s.code = new_code();
                                    s.message = "That code was wrong. Type the new code below on your phone.".into();
                                }
                                host.show(&s);
                            }
                            Err(Failure::Other(msg)) => {
                                let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
                                s.stage = "error".into();
                                s.message = msg;
                                s.conflicts.clear();
                                host.show(&s);
                                // Try again from the phone: keep listening a little longer
                                deadline = Instant::now() + LISTEN_FOR;
                            }
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(150)),
                    Err(_) => std::thread::sleep(Duration::from_millis(300)),
                }
            }
            if let Some(d) = mdns {
                let _ = d.shutdown();
            }
            *choices.lock().unwrap_or_else(|p| p.into_inner()) = None;
            let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
            s.open = false;
            if s.stage == "waiting" {
                s.stage = "closed".into();
                if Instant::now() >= deadline {
                    s.message = "No phone connected in time. Open Sync again when your phone is ready.".into();
                }
            }
            host.show(&s);
            running.store(false, Ordering::SeqCst);
        });
        Ok(self.status())
    }
}

fn announce_mdns(port: u16) -> Result<mdns_sd::ServiceDaemon, String> {
    let daemon = mdns_sd::ServiceDaemon::new().map_err(db::e)?;
    let name = computer_name();
    let host = format!("{}.local.", name.replace(|c: char| !c.is_ascii_alphanumeric() && c != '-', "-"));
    let props = [("v", VERSION.to_string()), ("name", name.clone())];
    let info = mdns_sd::ServiceInfo::new(SERVICE, &format!("Loom on {name}"), &host, "", port, &props[..]).map_err(db::e)?.enable_addr_auto();
    daemon.register(info).map_err(db::e)?;
    Ok(daemon)
}

// ---------------------------------------------------------------- frames

pub struct Wire {
    s: TcpStream,
    tx: Option<Seal>,
    rx: Option<Seal>,
}

impl Wire {
    pub fn new(s: TcpStream) -> Self {
        let _ = s.set_read_timeout(Some(Duration::from_secs(90)));
        let _ = s.set_nodelay(true);
        Wire { s, tx: None, rx: None }
    }
    pub fn secure(&mut self, tx: Seal, rx: Seal) {
        self.tx = Some(tx);
        self.rx = Some(rx);
    }
    fn raw_send(&mut self, b: &[u8]) -> Result<(), String> {
        let body = match &mut self.tx {
            Some(t) => t.seal(b),
            None => b.to_vec(),
        };
        self.s.write_all(&(body.len() as u32).to_be_bytes()).map_err(lost)?;
        self.s.write_all(&body).map_err(lost)
    }
    fn raw_recv(&mut self) -> Result<Vec<u8>, String> {
        let mut len = [0u8; 4];
        self.s.read_exact(&mut len).map_err(lost)?;
        let n = u32::from_be_bytes(len) as usize;
        if n > MAX_FRAME {
            return Err("The other device sent too much at once".into());
        }
        let mut body = vec![0u8; n];
        self.s.read_exact(&mut body).map_err(lost)?;
        match &mut self.rx {
            Some(r) => r.open(&body),
            None => Ok(body),
        }
    }
    pub fn send(&mut self, v: &Value) -> Result<(), String> {
        self.raw_send(&serde_json::to_vec(v).map_err(db::e)?)
    }
    pub fn recv(&mut self) -> Result<Value, String> {
        let b = self.raw_recv()?;
        let v: Value = serde_json::from_slice(&b).map_err(|_| "The other device sent something unreadable".to_string())?;
        if v["t"] == "error" {
            return Err(v["message"].as_str().unwrap_or("The other device stopped the sync").to_string());
        }
        Ok(v)
    }
    /// A message of the given type (pings in between are skipped)
    pub fn expect(&mut self, t: &str) -> Result<Value, String> {
        loop {
            let v = self.recv()?;
            if v["t"] == "ping" {
                continue;
            }
            if v["t"] != t {
                return Err(format!("The other device answered out of turn ({} instead of {t})", v["t"]));
            }
            return Ok(v);
        }
    }
    pub fn send_file(&mut self, name: &str, path: &std::path::Path) -> Result<(), String> {
        let data = std::fs::read(path).map_err(db::e)?;
        self.send(&json!({"t": "file", "name": name, "size": data.len()}))?;
        for c in data.chunks(CHUNK) {
            self.raw_send(c)?;
        }
        Ok(())
    }
    /// After a "file" header: its bytes
    pub fn recv_file(&mut self, size: usize) -> Result<Vec<u8>, String> {
        let mut out = Vec::with_capacity(size.min(MAX_FRAME));
        while out.len() < size {
            out.extend(self.raw_recv()?);
        }
        Ok(out)
    }
}

fn lost(e: std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock => "The phone stopped answering. Keep both devices on the same Wi-Fi and try again.".into(),
        _ => "The connection to the phone was lost. Keep both devices on the same Wi-Fi and try again.".into(),
    }
}

// ---------------------------------------------------------------- the laptop's side

enum Failure {
    WrongCode,
    Other(String),
}
impl From<String> for Failure {
    fn from(s: String) -> Self {
        Failure::Other(s)
    }
}
impl From<&str> for Failure {
    fn from(s: &str) -> Self {
        Failure::Other(s.to_string())
    }
}

struct Session<H: Host> {
    host: H,
    status: Arc<Mutex<Status>>,
    stop: Arc<AtomicBool>,
    choices: Arc<Mutex<Option<mpsc::Sender<HashMap<usize, String>>>>>,
}

impl<H: Host> Session<H> {
    fn set(&self, f: impl FnOnce(&mut Status)) {
        let mut s = self.status.lock().unwrap_or_else(|p| p.into_inner());
        f(&mut s);
        self.host.show(&s);
    }

    fn run(&mut self, stream: TcpStream) -> Result<(), Failure> {
        let mut w = Wire::new(stream);
        let hello = w.recv()?;
        if hello["t"] != "hello" {
            return Err(Failure::Other("Something that isn't Loom tried to connect".into()));
        }
        if hello["v"].as_i64().unwrap_or(0) != VERSION {
            let msg = if hello["v"].as_i64().unwrap_or(0) > VERSION { "Update Loom on this laptop to sync with your phone." } else { "Update Loom on your phone to sync with this laptop." };
            let _ = w.send(&json!({"t": "error", "message": msg}));
            return Err(Failure::Other(msg.into()));
        }
        let device = hello["device"].as_str().unwrap_or("Phone").to_string();
        let mut hello = hello;
        if hello["mode"] == "pair" {
            self.set(|s| {
                s.stage = "pairing".into();
                s.message = format!("Pairing with {device}…");
            });
            let code = self.status.lock().unwrap_or_else(|p| p.into_inner()).code.clone();
            let a = Spake::start_a(crypto::w_of(&code));
            let pb = unhex(hello["pB"].as_str().unwrap_or_default())?;
            let keys = a.finish(&pb, crypto::AAD)?;
            w.send(&json!({"t": "pair", "pA": hex(&a.message), "cA": hex(&keys.conf_a)}))?;
            let answer = w.recv();
            let ok = match &answer {
                Ok(v) if v["t"] == "confirm" => crypto::same(&unhex(v["cB"].as_str().unwrap_or_default()).unwrap_or_default(), &keys.conf_b),
                _ => false,
            };
            if !ok {
                return Err(Failure::WrongCode);
            }
            let pair_id = hex(&crypto::random::<16>());
            let key = crypto::pairing_key(&keys.ke);
            self.host.with_db(|c| -> Result<(), String> {
                // A new phone: what was remembered about the old one no longer applies
                if laptop_pref(c, PAIR_ID).is_some() {
                    store::reset(c)?;
                    set_laptop_pref(c, PHONE_GEN, None)?;
                }
                set_laptop_pref(c, PAIR_ID, Some(&pair_id))?;
                set_laptop_pref(c, PAIR_KEY, Some(&hex(&key)))?;
                set_laptop_pref(c, PHONE_NAME, Some(&device))
            })?;
            w.send(&json!({"t": "paired", "pairId": pair_id, "laptop": computer_name()}))?;
            self.set(|s| s.phone = Some(device.clone()));
            hello = w.expect("hello")?;
        }

        // Proving both hold the pairing key
        let (pair_id, key) = self.host.with_db(|c| (laptop_pref(c, PAIR_ID), laptop_pref(c, PAIR_KEY)));
        let (Some(pair_id), Some(key)) = (pair_id, key.and_then(|k| unhex(&k).ok())) else {
            let _ = w.send(&json!({"t": "error", "code": "unpaired", "message": "This laptop isn't paired with your phone any more. Pair again with the code."}));
            return Err(Failure::Other("A phone that isn't paired tried to sync. Pair it with the code.".into()));
        };
        if hello["mode"] != "sync" || hello["pairId"].as_str() != Some(pair_id.as_str()) {
            let _ = w.send(&json!({"t": "error", "code": "unpaired", "message": "This laptop is paired with another phone. Pair again with the code."}));
            return Err(Failure::Other("A phone that isn't paired tried to sync. Pair it with the code.".into()));
        }
        let n_phone = unhex(hello["nP"].as_str().unwrap_or_default())?;
        let n_laptop = crypto::random::<16>();
        w.send(&json!({"t": "challenge", "nL": hex(&n_laptop), "mac": hex(&crypto::hmac(&key, &[b"laptop", &n_laptop, &n_phone]))}))?;
        let auth = w.expect("auth")?;
        if !crypto::same(&unhex(auth["mac"].as_str().unwrap_or_default())?, &crypto::hmac(&key, &[b"phone", &n_laptop, &n_phone])) {
            return Err(Failure::Other("The phone couldn't prove it's the paired one. Unpair and pair again.".into()));
        }
        let (l2p, p2l) = crypto::session(&key, &n_laptop, &n_phone);
        w.secure(l2p, p2l);
        w.send(&json!({"t": "ready", "laptop": computer_name()}))?;
        self.set(|s| {
            s.stage = "syncing".into();
            s.message = format!("Getting {device}'s data…");
        });
        self.sync(&mut w, &device)
    }

    fn sync(&mut self, w: &mut Wire, device: &str) -> Result<(), Failure> {
        let data = w.expect("data")?;
        let phone = data["data"].as_object().cloned().ok_or("The phone sent no data")?;
        let generation = data["gen"].as_str().unwrap_or_default().to_string();
        let phone_next: engine::NextIds = data["next"].as_object().map(|m| m.iter().filter_map(|(k, v)| v.as_i64().map(|n| (k.clone(), n))).collect()).unwrap_or_default();
        let phone_media: Vec<String> = data["media"].as_array().into_iter().flatten().filter_map(|v| v.as_str().map(String::from)).collect();

        let media_dir = self.host.media_dir();
        let (state, laptop, first) = self.host.with_db(|c| -> Result<_, String> {
            store::ensure(c)?;
            // The phone's data was replaced (a restore) or erased: match everything again
            if laptop_pref(c, PHONE_GEN).is_some_and(|g| g != generation) {
                store::reset(c)?;
            }
            let state = store::load(c)?;
            let first = state.base_laptop.is_empty() && state.base_phone.is_empty();
            if first {
                backup::write_safety_copy(c, &self.host.media_dir(), &self.host.backups_dir(), "pre-sync").map_err(|err| format!("Couldn't save a safety copy first, so nothing was changed: {err}"))?;
            }
            let laptop = backup::build_json(c)?.as_object().cloned().unwrap_or_default();
            Ok((state, laptop, first))
        })?;
        let _ = first;
        let mut plan = engine::plan(&phone, &laptop, &state);

        // Both versions of something changed on both: the user picks, here
        if !plan.conflicts.is_empty() {
            let (tx, rx) = mpsc::channel();
            *self.choices.lock().unwrap_or_else(|p| p.into_inner()) = Some(tx);
            let list = plan.conflicts.clone();
            self.set(|s| {
                s.stage = "choosing".into();
                s.message = format!("{} changed on both {device} and this laptop. Choose which to keep.", plural(list.len(), "thing"));
                s.conflicts = list;
            });
            w.send(&json!({"t": "status", "stage": "choosing", "count": plan.conflicts.len()}))?;
            let choices = loop {
                if self.stop.load(Ordering::SeqCst) {
                    let _ = w.send(&json!({"t": "error", "message": "The sync was cancelled on the laptop. Nothing was changed."}));
                    return Err(Failure::Other("Cancelled. Nothing was changed.".into()));
                }
                match rx.recv_timeout(Duration::from_secs(10)) {
                    Ok(c) => break c,
                    Err(mpsc::RecvTimeoutError::Timeout) => w.send(&json!({"t": "ping"}))?,
                    Err(_) => return Err(Failure::Other("Cancelled".into())),
                }
            };
            *self.choices.lock().unwrap_or_else(|p| p.into_inner()) = None;
            engine::resolve(&mut plan, &choices)?;
            self.set(|s| {
                s.stage = "syncing".into();
                s.conflicts.clear();
                s.message = "Saving on both…".into();
            });
        }

        // The phone's writes, with ids given here; saved before the phone writes them
        let mut links = plan.lifted.links.clone();
        let mut next = phone_next;
        let phone_ops = engine::lower(&plan.merged, Side::Phone, &phone, &plan.lifted.phone, &mut links, &mut next);
        self.host.with_db(|c| store::save_links(c, &links, &state.links))?;

        // Files each side is missing
        let mine: Vec<String> = std::fs::read_dir(&media_dir)
            .into_iter()
            .flatten()
            .flatten()
            .map(|f| f.file_name().to_string_lossy().into_owned())
            .filter(|n| backup::is_media_name(n))
            .collect();
        let need: Vec<&String> = phone_media.iter().filter(|n| backup::is_media_name(n) && !mine.contains(n)).collect();
        let give: Vec<&String> = mine.iter().filter(|n| !phone_media.contains(n)).collect();
        w.send(&json!({"t": "need", "media": need}))?;
        let mut files_in = vec![];
        loop {
            let v = w.recv()?;
            match v["t"].as_str() {
                Some("ping") => continue,
                Some("file") => {
                    let name = v["name"].as_str().unwrap_or_default().to_string();
                    let bytes = w.recv_file(v["size"].as_u64().unwrap_or(0) as usize)?;
                    if backup::is_media_name(&name) {
                        files_in.push((name, bytes));
                    }
                }
                Some("files") => break,
                _ => return Err(Failure::Other("The phone answered out of turn".into())),
            }
        }
        w.send(&json!({"t": "apply", "ops": phone_ops, "files": give.len()}))?;
        for name in &give {
            w.send_file(name, &media_dir.join(name))?;
        }
        self.set(|s| s.message = format!("Saving on {device}…"));
        let applied = w.expect("applied")?;
        let phone_after = applied["data"].as_object().cloned().ok_or("The phone sent no data")?;

        // The laptop's writes and the new bases, all at once
        backup::add_media(&media_dir, &files_in)?;
        let laptop_ops = self.host.with_db(|c| -> Result<Ops, String> {
            let tx = c.transaction().map_err(db::e)?;
            let mut next = store::next_ids(&tx)?;
            let ops = engine::lower(&plan.merged, Side::Laptop, &laptop, &plan.lifted.laptop, &mut links, &mut next);
            store::apply(&tx, &ops)?;
            let laptop_after = backup::build_json(&tx)?.as_object().cloned().unwrap_or_default();
            let (bp, bl) = engine::base_of(&phone_after, &laptop_after, &links);
            store::commit(&tx, &links, &bp, &bl)?;
            set_laptop_pref(&tx, LAST_SYNC, Some(&now_ms().to_string()))?;
            set_laptop_pref(&tx, PHONE_GEN, Some(&generation))?;
            tx.commit().map_err(db::e)?;
            Ok(ops)
        })?;
        let summary = Summary {
            phone: Counts { added: phone_ops.added, changed: phone_ops.changed, removed: phone_ops.removed },
            laptop: Counts { added: laptop_ops.added, changed: laptop_ops.changed, removed: laptop_ops.removed },
            files_in: files_in.len(),
            files_out: give.len(),
        };
        let _ = w.send(&json!({"t": "done", "summary": summary}));
        self.set(|s| {
            s.stage = "done".into();
            s.message = String::new();
            s.summary = Some(summary.clone());
            s.last_sync = Some(now_ms());
        });
        Ok(())
    }
}

fn plural(n: usize, what: &str) -> String {
    if n == 1 { format!("1 {what}") } else { format!("{n} {what}s") }
}

// ---------------------------------------------------------------- a stand-in phone

/// The phone's side of the protocol over backup-shaped JSON, for tests (and the laptop's own e2e
/// tests, through a test-only command). The real phone does the same in Kotlin.
pub mod fake_phone {
    use super::*;

    pub struct Pairing {
        pub id: String,
        pub key: Vec<u8>,
    }

    pub struct Outcome {
        pub data: Row,
        pub summary: Value,
        pub got_files: Vec<String>,
    }

    fn next_ids(root: &Row) -> Value {
        let mut m = serde_json::Map::new();
        for (list, _) in engine::int_lists() {
            let max = root.get(list).and_then(Value::as_array).into_iter().flatten().filter_map(|r| r["id"].as_i64()).max().unwrap_or(0);
            m.insert(list.into(), json!(max + 1));
        }
        Value::Object(m)
    }

    /// Pairs if `code` is given, then syncs. `files`: media the phone holds (name, bytes).
    pub fn run(addr: &str, code: Option<&str>, pairing: Option<&Pairing>, data: &Row, generation: &str, files: &[(String, Vec<u8>)]) -> Result<(Pairing, Outcome), String> {
        let stream = TcpStream::connect(addr).map_err(db::e)?;
        let mut w = Wire::new(stream);
        let pairing = match code {
            Some(code) => {
                let b = Spake::start_b(crypto::w_of(code));
                w.send(&json!({"t": "hello", "v": VERSION, "mode": "pair", "device": "Test phone", "pB": hex(&b.message)}))?;
                let reply = w.expect("pair")?;
                let keys = b.finish(&unhex(reply["pA"].as_str().unwrap_or_default())?, crypto::AAD)?;
                if !crypto::same(&unhex(reply["cA"].as_str().unwrap_or_default())?, &keys.conf_a) {
                    let _ = w.send(&json!({"t": "wrong"}));
                    return Err("wrong code".into());
                }
                w.send(&json!({"t": "confirm", "cB": hex(&keys.conf_b)}))?;
                let paired = w.expect("paired")?;
                Pairing { id: paired["pairId"].as_str().unwrap_or_default().to_string(), key: crypto::pairing_key(&keys.ke).to_vec() }
            }
            None => {
                let p = pairing.ok_or("not paired")?;
                Pairing { id: p.id.clone(), key: p.key.clone() }
            }
        };
        let n_phone = crypto::random::<16>();
        w.send(&json!({"t": "hello", "v": VERSION, "mode": "sync", "device": "Test phone", "pairId": pairing.id, "nP": hex(&n_phone)}))?;
        let ch = w.expect("challenge")?;
        let n_laptop = unhex(ch["nL"].as_str().unwrap_or_default())?;
        if !crypto::same(&unhex(ch["mac"].as_str().unwrap_or_default())?, &crypto::hmac(&pairing.key, &[b"laptop", &n_laptop, &n_phone])) {
            return Err("not the paired laptop".into());
        }
        w.send(&json!({"t": "auth", "mac": hex(&crypto::hmac(&pairing.key, &[b"phone", &n_laptop, &n_phone]))}))?;
        let (l2p, p2l) = crypto::session(&pairing.key, &n_laptop, &n_phone);
        // The phone seals with phone -> laptop and opens with laptop -> phone
        w.secure(p2l, l2p);
        w.expect("ready")?;
        let names: Vec<&String> = files.iter().map(|f| &f.0).collect();
        w.send(&json!({"t": "data", "gen": generation, "next": next_ids(data), "media": names, "data": data}))?;
        let need = loop {
            let v = w.recv()?;
            match v["t"].as_str() {
                Some("ping") | Some("status") => continue,
                Some("need") => break v,
                other => return Err(format!("unexpected {other:?}")),
            }
        };
        for n in need["media"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            if let Some((_, bytes)) = files.iter().find(|f| f.0 == n) {
                w.send(&json!({"t": "file", "name": n, "size": bytes.len()}))?;
                for c in bytes.chunks(CHUNK) {
                    w.raw_send(c)?;
                }
            }
        }
        w.send(&json!({"t": "files"}))?;
        let apply = w.expect("apply")?;
        let ops: Ops = serde_json::from_value(apply["ops"].clone()).map_err(db::e)?;
        let mut got_files = vec![];
        for _ in 0..apply["files"].as_u64().unwrap_or(0) {
            let h = w.expect("file")?;
            w.recv_file(h["size"].as_u64().unwrap_or(0) as usize)?;
            got_files.push(h["name"].as_str().unwrap_or_default().to_string());
        }
        let mut after = data.clone();
        engine::apply_to_root(&mut after, &ops);
        w.send(&json!({"t": "applied", "data": after}))?;
        let done = w.expect("done")?;
        Ok((pairing, Outcome { data: after, summary: done["summary"].clone(), got_files }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Clone)]
    struct TestHost {
        db: Arc<Mutex<Connection>>,
        dir: PathBuf,
        seen: Arc<Mutex<Vec<Status>>>,
    }
    impl Host for TestHost {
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
            self.seen.lock().unwrap().push(s.clone());
        }
    }

    fn wait(hub: &Hub, stage: &str) -> Status {
        for _ in 0..200 {
            let s = hub.status();
            if s.stage == stage {
                return s;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        panic!("never reached {stage}: {:?}", hub.status());
    }

    #[test]
    fn pairs_with_the_code_syncs_asks_and_syncs_again_without_it() {
        let dir = std::env::temp_dir().join(format!("loom-sync-net-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("media")).unwrap();
        std::fs::write(dir.join("media").join("media_laptop.jpg"), b"L").unwrap();
        let conn = db::open(&dir.join("loom.db"), include_bytes!("../../resources/foods.db")).unwrap();
        let host = TestHost { db: Arc::new(Mutex::new(conn)), dir: dir.clone(), seen: Arc::default() };
        host.with_db(|c| db::save(c, "birthdays", &serde_json::Map::from_iter([("id".into(), json!(1)), ("name".into(), json!("Sara")), ("calendar".into(), json!("GREGORIAN")), ("month".into(), json!(3)), ("day".into(), json!(4)), ("year".into(), json!(0)), ("note".into(), json!("")), ("remindDaysBefore".into(), json!(1)), ("createdAt".into(), json!(1))])).unwrap());

        let hub = Hub::default();
        let st = hub.open(host.clone(), 0, false).unwrap();
        let a = format!("127.0.0.1:{}", st.port);

        // A wrong code is refused and a new one shown
        let phone: Row = json!({"tasks": [], "birthdays": [{"id": 9, "name": "Sara", "calendar": "GREGORIAN", "month": 3, "day": 4, "year": 0, "note": "", "remindDaysBefore": 1, "createdAt": 1}]}).as_object().unwrap().clone();
        let old_code = st.code.clone();
        let wrong = if old_code == "000000" { "111111" } else { "000000" };
        assert!(fake_phone::run(&a, Some(wrong), None, &phone, "g1", &[]).is_err());
        let s = wait(&hub, "waiting");
        assert_ne!(s.code, old_code);

        let files = vec![("media_phone.jpg".to_string(), b"P".to_vec())];
        let (pairing, out) = fake_phone::run(&a, Some(&s.code), None, &phone, "g1", &files).unwrap();
        assert_eq!(out.got_files, ["media_laptop.jpg"]);
        assert_eq!(std::fs::read(dir.join("media").join("media_phone.jpg")).unwrap(), b"P");
        assert_eq!(out.data["birthdays"].as_array().unwrap().len(), 1, "Sara is the same birthday on both");
        let done = wait(&hub, "done");
        assert!(done.summary.is_some());
        assert!(std::fs::read_dir(dir.join("backups")).unwrap().count() >= 1, "a safety copy before the first sync");
        while hub.running.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(20));
        }

        // Second time: no code. The same birthday edited on both asks on the laptop.
        let mut phone = out.data;
        phone["birthdays"][0]["note"] = json!("phone note");
        host.with_db(|c| c.execute("UPDATE birthdays SET note = 'laptop note'", []).unwrap());
        let st = hub.open(host.clone(), 0, false).unwrap();
        let a = format!("127.0.0.1:{}", st.port);
        let hub2 = Arc::new(hub);
        let h = hub2.clone();
        let chooser = std::thread::spawn(move || {
            let s = wait(&h, "choosing");
            assert_eq!(s.conflicts.len(), 1);
            assert_eq!(s.conflicts[0].label, "Birthday “Sara”");
            h.choose(HashMap::from([(0, "phone".to_string())])).unwrap();
        });
        // The phone kept the photo it got last time
        let files = vec![files[0].clone(), ("media_laptop.jpg".to_string(), b"L".to_vec())];
        let (_, out) = fake_phone::run(&a, None, Some(&pairing), &phone, "g1", &files).unwrap();
        chooser.join().unwrap();
        assert_eq!(out.data["birthdays"][0]["note"], "phone note");
        let note: String = host.with_db(|c| c.query_row("SELECT note FROM birthdays", [], |r| r.get(0)).unwrap());
        assert_eq!(note, "phone note");
        assert!(out.got_files.is_empty(), "files already there aren't sent again");

        // Unpaired: the phone is told to pair again
        hub2.unpair(&host).unwrap();
        let st = hub2.open(host.clone(), 0, false).unwrap();
        let a = format!("127.0.0.1:{}", st.port);
        let err = fake_phone::run(&a, None, Some(&pairing), &phone, "g1", &[]).err().unwrap();
        assert!(err.contains("Pair again"), "{err}");
        hub2.close();
        drop(host);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
