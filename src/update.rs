use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256};
use std::{
    os::windows::process::CommandExt,
    process::Command,
    sync::{Arc, Mutex},
};
const BASE: &str = "https://github.com/DIONWALID2/Pulse/releases";
const VERSION: &str = env!("CARGO_PKG_VERSION");
fn version(s: &str) -> Option<[u32; 3]> {
    if !s.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return None;
    }
    s.split('.')
        .map(|n| n.parse().ok())
        .collect::<Option<Vec<_>>>()?
        .try_into()
        .ok()
}
fn fetch(url: String, max: &str) -> Option<Vec<u8>> {
    let out =
        Command::new(PathBuf::from(std::env::var_os("SystemRoot")?).join("System32/curl.exe"))
            .creation_flags(0x08000000)
            .args([
                "-q",
                "--proto",
                "=https",
                "-fsSL",
                "--connect-timeout",
                "12",
                "--max-time",
                "180",
                "--max-filesize",
                max,
                &url,
            ])
            .output()
            .ok()?;
    if out.status.success() && out.stdout.len() <= max.parse().ok()? {
        Some(out.stdout)
    } else {
        None
    }
}
struct Pending {
    file: tempfile::TempPath,
    hash: Vec<u8>,
}
fn manifest(bytes: &[u8]) -> Option<(String, Vec<u8>)> {
    let data: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    let v = data["version"].as_str()?;
    version(v)?;
    let hash = data["hash"].as_str()?;
    let sig = Signature::from_slice(&STANDARD.decode(data["signature"].as_str()?).ok()?).ok()?;
    VerifyingKey::from_bytes(include_bytes!("update.pub"))
        .ok()?
        .verify_strict(format!("Pulse-Windows-x64:{v}:{hash}").as_bytes(), &sig)
        .ok()?;
    Some((v.into(), STANDARD.decode(hash).ok()?))
}
fn check(p: &Proxy) -> Option<Option<Pending>> {
    let (v, hash) = manifest(&fetch(
        format!("{BASE}/latest/download/update.json"),
        "4096",
    )?)?;
    if version(&v)? <= version(VERSION)? {
        return Some(None);
    }
    send(p, "update:Downloading update…");
    let data = fetch(format!("{BASE}/download/v{v}/Pulse-Setup.exe"), "134217728")?;
    if Sha256::digest(&data)[..] != hash {
        return None;
    }
    let dir = PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("PulseRust/Updates");
    fs::create_dir_all(&dir).ok()?;
    let file = tempfile::Builder::new()
        .suffix(".exe")
        .tempfile_in(dir)
        .ok()?
        .into_temp_path();
    fs::write(&file, data).ok()?;
    Some(Some(Pending { file, hash }))
}
#[derive(Default)]
struct State {
    enabled: bool,
    busy: bool,
    pending: Option<Pending>,
}
#[derive(Clone, Default)]
pub struct Updater(Arc<Mutex<State>>);
impl Updater {
    pub fn request(&self, p: Proxy, enabled: bool) {
        let mut state = self.0.lock().unwrap();
        state.enabled = enabled;
        if !enabled {
            state.pending = None;
            return;
        }
        if !root().join("unins000.exe").exists() {
            send(&p, "update:Use Pulse Setup to enable automatic updates.");
            return;
        }
        if state.pending.is_some() {
            send(&p, "update:Update ready. Quit Pulse to install.");
            return;
        }
        if state.busy {
            return;
        }
        state.busy = true;
        let shared = self.clone();
        thread::spawn(move || {
            send(&p, "update:Checking for updates…");
            let result = check(&p);
            let mut state = shared.0.lock().unwrap();
            state.busy = false;
            if !state.enabled {
                return;
            }
            match result {
                Some(Some(file)) => {
                    state.pending = Some(file);
                    send(&p, "update:Update ready. Quit Pulse to install.");
                }
                Some(None) => send(&p, "update:Pulse is up to date."),
                None => send(&p, "update:Could not verify an update. Will retry later."),
            }
        });
    }
    pub fn install(&self) {
        let Some(pending) = self.0.lock().unwrap().pending.take() else {
            return;
        };
        let Ok(data) = fs::read(&pending.file) else {
            return;
        };
        if Sha256::digest(data)[..] != pending.hash {
            return;
        }
        if Command::new(&pending.file)
            .args([
                "/VERYSILENT",
                "/NORESTART",
                "/NOCLOSEAPPLICATIONS",
                "/SUPPRESSMSGBOXES",
            ])
            .spawn()
            .is_ok()
        {
            let _ = pending.file.keep();
        }
    }
}
#[test]
fn numeric_versions() {
    assert!(version("0.1.10") > version("0.1.9"));
    assert!(version("1.0.0/other").is_none());
    assert!(manifest(b"{}").is_none());
}
#[test]
fn verify_packaged_update() {
    let Ok(bytes) = fs::read("target/update.json") else {
        return;
    };
    let (version, hash) = manifest(&bytes).expect("release signature");
    assert_eq!(version, VERSION);
    assert_eq!(
        Sha256::digest(fs::read("target/Pulse-Setup.exe").unwrap())[..],
        hash
    );
    let mut fake: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    fake["version"] = serde_json::json!("999.0.0");
    assert!(manifest(&serde_json::to_vec(&fake).unwrap()).is_none());
}
