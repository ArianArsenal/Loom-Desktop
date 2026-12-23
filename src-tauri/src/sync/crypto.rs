//! The sync's crypto: SPAKE2 (RFC 9382, P-256, SHA-256, HKDF, HMAC) turns the 6-digit code into a
//! strong pairing key, then every sync session gets fresh AES-256-GCM keys from that pairing key.
//! The phone's `data/sync/SyncCrypto.kt` does exactly the same; both are tested against the RFC vector.

// aes-gcm 0.10 / p256 0.13 still speak generic-array 0.14
#![allow(deprecated)]

use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use p256::{
    elliptic_curve::{
        ops::Reduce,
        sec1::{FromEncodedPoint, ToEncodedPoint},
        Field, PrimeField,
    },
    AffinePoint, EncodedPoint, FieldBytes, ProjectivePoint, Scalar, U256,
};
use sha2::{Digest, Sha256};

type HmacSha256 = Hmac<Sha256>;

/// The RFC's M and N for P-256 (compressed)
const M_HEX: &str = "02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f";
const N_HEX: &str = "03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49";
/// Who is who in the transcript: the laptop is A, the phone is B
pub const ID_A: &[u8] = b"loom-laptop";
pub const ID_B: &[u8] = b"loom-phone";
pub const AAD: &[u8] = b"loom-sync-v1";

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}
pub fn unhex(s: &str) -> Result<Vec<u8>, String> {
    if s.len() % 2 != 0 {
        return Err("bad hex".into());
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(|_| "bad hex".to_string())).collect()
}

pub fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::getrandom(&mut b).expect("no random numbers");
    b
}

fn point(hex_str: &str) -> ProjectivePoint {
    let ep = EncodedPoint::from_bytes(unhex(hex_str).unwrap()).unwrap();
    ProjectivePoint::from(AffinePoint::from_encoded_point(&ep).unwrap())
}
fn encode(p: &ProjectivePoint) -> Vec<u8> {
    p.to_affine().to_encoded_point(false).as_bytes().to_vec()
}
fn decode(b: &[u8]) -> Result<ProjectivePoint, String> {
    let ep = EncodedPoint::from_bytes(b).map_err(|_| "bad point")?;
    let p: Option<AffinePoint> = AffinePoint::from_encoded_point(&ep).into();
    let p = ProjectivePoint::from(p.ok_or("bad point")?);
    if p == ProjectivePoint::IDENTITY {
        return Err("bad point".into());
    }
    Ok(p)
}
fn random_scalar() -> Scalar {
    loop {
        let b: [u8; 32] = random();
        let s: Option<Scalar> = Scalar::from_repr(b.into()).into();
        if let Some(s) = s.filter(|s| !bool::from(s.is_zero())) {
            return s;
        }
    }
}

/// The code as a scalar (both devices compute the same w from the same code)
pub fn w_of(code: &str) -> Scalar {
    let digest = Sha256::digest(format!("loom-sync-pairing-v1|{}", code.trim()).as_bytes());
    <Scalar as Reduce<U256>>::reduce_bytes(FieldBytes::from_slice(&digest))
}

fn put(tt: &mut Vec<u8>, part: &[u8]) {
    tt.extend_from_slice(&(part.len() as u64).to_le_bytes());
    tt.extend_from_slice(part);
}

/// What SPAKE2 leaves both sides with
pub struct Keys {
    pub ke: [u8; 16],
    pub conf_a: [u8; 32],
    pub conf_b: [u8; 32],
}

fn finish(w: &Scalar, pa: &[u8], pb: &[u8], k: &ProjectivePoint, aad: &[u8]) -> Keys {
    let mut tt = vec![];
    put(&mut tt, ID_A);
    put(&mut tt, ID_B);
    put(&mut tt, pa);
    put(&mut tt, pb);
    put(&mut tt, &encode(k));
    put(&mut tt, &w.to_repr());
    finish_tt(&tt, aad)
}
fn finish_tt(tt: &[u8], aad: &[u8]) -> Keys {
    let h = Sha256::digest(tt);
    let (ke, ka) = h.split_at(16);
    let mut info = b"ConfirmationKeys".to_vec();
    info.extend_from_slice(aad);
    let mut kc = [0u8; 32];
    Hkdf::<Sha256>::new(None, ka).expand(&info, &mut kc).unwrap();
    let mac = |key: &[u8]| -> [u8; 32] {
        let mut m = <HmacSha256 as Mac>::new_from_slice(key).unwrap();
        m.update(tt);
        m.finalize().into_bytes().into()
    };
    Keys { ke: ke.try_into().unwrap(), conf_a: mac(&kc[..16]), conf_b: mac(&kc[16..]) }
}

/// One side of a SPAKE2 run
pub struct Spake {
    w: Scalar,
    secret: Scalar,
    pub message: Vec<u8>,
    is_a: bool,
}

impl Spake {
    pub fn start_a(w: Scalar) -> Self {
        Self::with(w, random_scalar(), true)
    }
    pub fn start_b(w: Scalar) -> Self {
        Self::with(w, random_scalar(), false)
    }
    fn with(w: Scalar, secret: Scalar, is_a: bool) -> Self {
        let blind = if is_a { point(M_HEX) } else { point(N_HEX) };
        let message = encode(&(ProjectivePoint::GENERATOR * secret + blind * w));
        Spake { w, secret, message, is_a }
    }
    /// The other side's message in, the keys out
    pub fn finish(&self, theirs: &[u8], aad: &[u8]) -> Result<Keys, String> {
        let their_blind = if self.is_a { point(N_HEX) } else { point(M_HEX) };
        let t = decode(theirs)?;
        let k = (t - their_blind * self.w) * self.secret;
        let (pa, pb) = if self.is_a { (&self.message[..], theirs) } else { (theirs, &self.message[..]) };
        Ok(finish(&self.w, pa, pb, &k, aad))
    }
}

pub fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// The long-lived key both devices keep after pairing
pub fn pairing_key(ke: &[u8]) -> [u8; 32] {
    let mut out = [0u8; 32];
    Hkdf::<Sha256>::new(None, ke).expand(b"loom-pairing-key", &mut out).unwrap();
    out
}

pub fn hmac(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    let mut m = <HmacSha256 as Mac>::new_from_slice(key).unwrap();
    for p in parts {
        m.update(p);
    }
    m.finalize().into_bytes().into()
}

/// One direction of an encrypted connection: AES-256-GCM with a counting nonce
pub struct Seal {
    cipher: Aes256Gcm,
    counter: u64,
}

impl Seal {
    fn new(key: &[u8]) -> Self {
        Seal { cipher: Aes256Gcm::new_from_slice(key).unwrap(), counter: 0 }
    }
    fn nonce(&mut self) -> [u8; 12] {
        let mut n = [0u8; 12];
        n[4..].copy_from_slice(&self.counter.to_be_bytes());
        self.counter += 1;
        n
    }
    pub fn seal(&mut self, plain: &[u8]) -> Vec<u8> {
        let n = self.nonce();
        self.cipher.encrypt(Nonce::from_slice(&n), plain).expect("encrypt")
    }
    pub fn open(&mut self, data: &[u8]) -> Result<Vec<u8>, String> {
        let n = self.nonce();
        self.cipher.decrypt(Nonce::from_slice(&n), data).map_err(|_| "The connection was tampered with".to_string())
    }
}

/// Session keys from the pairing key and both sides' fresh random values:
/// (laptop → phone, phone → laptop)
pub fn session(pairing: &[u8], n_laptop: &[u8], n_phone: &[u8]) -> (Seal, Seal) {
    let mut salt = n_laptop.to_vec();
    salt.extend_from_slice(n_phone);
    let mut out = [0u8; 64];
    Hkdf::<Sha256>::new(Some(&salt), pairing).expand(b"loom-session-v1", &mut out).unwrap();
    (Seal::new(&out[..32]), Seal::new(&out[32..]))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scalar(h: &str) -> Scalar {
        Scalar::from_repr(*FieldBytes::from_slice(&unhex(h).unwrap())).unwrap()
    }

    /// RFC 9382 Appendix B, the first P-256 vector (A = "server", B = "client", no AAD)
    #[test]
    fn matches_the_rfc_vector() {
        let w = scalar("2ee57912099d31560b3a44b1184b9b4866e904c49d12ac5042c97dca461b1a5f");
        let x = scalar("43dd0fd7215bdcb482879fca3220c6a968e66d70b1356cac18bb26c84a78d729");
        let y = scalar("dcb60106f276b02606d8ef0a328c02e4b629f84f89786af5befb0bc75b6e66be");
        let a = Spake::with(w, x, true);
        let b = Spake::with(w, y, false);
        // The RFC's own identities
        let k = (decode(&b.message).unwrap() - point(N_HEX) * w) * x;
        let mut tt = vec![];
        put(&mut tt, b"server");
        put(&mut tt, b"client");
        put(&mut tt, &a.message);
        put(&mut tt, &b.message);
        put(&mut tt, &encode(&k));
        put(&mut tt, &w.to_repr());
        assert_eq!(hex(&Sha256::digest(&tt)), "0e0672dc86f8e45565d338b0540abe6915bdf72e2b35b5c9e5663168e960a91b");
        let keys = finish_tt(&tt, b"");
        assert_eq!(hex(&keys.ke), "0e0672dc86f8e45565d338b0540abe69");
        assert_eq!(hex(&keys.conf_a), "58ad4aa88e0b60d5061eb6b5dd93e80d9c4f00d127c65b3b35b1b5281fee38f0");
        assert_eq!(hex(&keys.conf_b), "d3e2e547f1ae04f2dbdbf0fc4b79f8ecff2dff314b5d32fe9fcef2fb26dc459b");
        // B gets the same K
        let kb = (decode(&a.message).unwrap() - point(M_HEX) * w) * y;
        assert_eq!(encode(&k), encode(&kb));
    }

    #[test]
    fn same_code_same_key_wrong_code_fails() {
        let a = Spake::start_a(w_of("482913"));
        let b = Spake::start_b(w_of("482913"));
        let ka = a.finish(&b.message, AAD).unwrap();
        let kb = b.finish(&a.message, AAD).unwrap();
        assert_eq!(ka.ke, kb.ke);
        assert_eq!(ka.conf_a, kb.conf_a);
        let wrong = Spake::start_b(w_of("482914"));
        let kw = wrong.finish(&a.message, AAD).unwrap();
        let ka2 = a.finish(&wrong.message, AAD).unwrap();
        assert_ne!(kw.conf_a, ka2.conf_a);
        assert!(decode(&[4u8; 65]).is_err());
    }

    #[test]
    fn sealed_frames_round_trip_and_tampering_is_caught() {
        let key = [7u8; 32];
        let (mut l2p, _) = session(&key, b"aaaa", b"bbbb");
        let (mut l2p_peer, _) = session(&key, b"aaaa", b"bbbb");
        let c1 = l2p.seal(b"hello");
        let c2 = l2p.seal(b"hello");
        assert_ne!(c1, c2);
        assert_eq!(l2p_peer.open(&c1).unwrap(), b"hello");
        let mut bad = c2.clone();
        bad[0] ^= 1;
        assert!(l2p_peer.open(&bad).is_err());
    }
}

#[cfg(test)]
mod interop {
    use super::*;

    /// Values the phone's SyncCryptoTest checks too (the two must agree byte for byte)
    #[test]
    fn values_shared_with_the_phone() {
        assert_eq!(hex(&w_of("123456").to_repr()), WOF);
        assert_eq!(hex(&pairing_key(&[1u8; 16])), PAIRKEY);
        let (mut l2p, mut p2l) = session(&[7u8; 32], b"aaaa", b"bbbb");
        assert_eq!(hex(&l2p.seal(b"hello")), L2P);
        assert_eq!(hex(&p2l.seal(b"hello")), P2L);
    }
    const WOF: &str = "23e290612dc4cfb07ea861f2f2c13757052dc1570ed16bc555dbc079859f440b";
    const PAIRKEY: &str = "f7ddc57b349d2d17b94ad094a54beba4beb4a2170de5a9be02567bbd3dbb3e0c";
    const L2P: &str = "571b0d5fd2b166fa38eb49bc6671e251442883b5df";
    const P2L: &str = "ebd2f515adce7bf7446d45fb537ea0b6e27260f589";
}
