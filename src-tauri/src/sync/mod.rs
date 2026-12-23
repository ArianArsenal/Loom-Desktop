//! Phone <-> laptop sync over Wi-Fi: pairing and the encrypted connection (`crypto`), the merge
//! (`engine`), what the laptop remembers between syncs (`store`) and the session itself (`net`).
pub mod crypto;
pub mod engine;
pub mod store;
pub mod net;
