use crate::Result;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tempfile::{NamedTempFile, TempDir};

pub const MAX_STATE: u64 = 48 * 1024 * 1024;
const MAX_IMPORT: u64 = 16 * 1024 * 1024;

pub struct Storage {
    pub root: PathBuf,
    pub check: bool,
    pub ready: AtomicBool,
    gate: Mutex<()>,
    _lock: Mutex<Option<File>>,
    _temp: Mutex<Option<TempDir>>,
}
#[derive(Serialize, Deserialize)]
pub struct Snapshot {
    pub data: Option<String>,
    pub restored: bool,
    pub check: bool,
}
pub fn read_limited(path: &Path, max: u64) -> Result<Vec<u8>> {
    let info = fs::symlink_metadata(path).map_err(|_| "missing")?;
    if !info.is_file() || info.file_type().is_symlink() {
        return Err("folder");
    }
    if info.len() > max {
        return Err("size");
    }
    let file = File::open(path).map_err(|_| "missing")?;
    let mut bytes = Vec::with_capacity(info.len() as usize);
    file.take(max + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "missing")?;
    if bytes.len() as u64 > max {
        return Err("size");
    }
    Ok(bytes)
}
pub fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let parent = path.parent().ok_or("storage")?;
    let mut tmp = NamedTempFile::new_in(parent).map_err(|_| "storage")?;
    tmp.write_all(bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|_| "storage")?;
    tmp.persist(path).map_err(|_| "storage")?;
    Ok(())
}
fn parse(bytes: &[u8]) -> Result<Value> {
    let v: Value = serde_json::from_slice(bytes).map_err(|_| "invalid")?;
    if v["schema"] != 1 || !v["projects"].is_array() || !v["prefs"].is_object() {
        return Err("invalid");
    }
    for pr in v["projects"].as_array().unwrap() {
        if !pr["id"].is_string()
            || !pr["sources"].is_array()
            || !pr["nodes"].is_array()
            || !pr["groups"].is_array()
            || !pr["view"].is_object()
        {
            return Err("invalid");
        }
    }
    Ok(v)
}
fn removed(a: &Value, b: &Value) -> bool {
    let ids = |v: &Value| {
        v["projects"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|p| {
                std::iter::once(p["id"].as_str().unwrap_or_default().to_owned()).chain(
                    p["sources"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|s| s["id"].as_str().unwrap_or_default().to_owned()),
                )
            })
            .collect::<std::collections::HashSet<_>>()
    };
    !ids(a).is_subset(&ids(b))
}
impl Storage {
    pub fn open(base: PathBuf, check: bool) -> Result<Self> {
        let temp = if check {
            Some(
                tempfile::Builder::new()
                    .prefix("routes-check-")
                    .tempdir()
                    .map_err(|_| "storage")?,
            )
        } else {
            None
        };
        let root = temp
            .as_ref()
            .map(|dir| dir.path().to_path_buf())
            .unwrap_or(base);
        fs::create_dir_all(&root).map_err(|_| "storage")?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).map_err(|_| "storage")?;
        }
        let lock = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(root.join("workspace.lock"))
            .map_err(|_| "storage")?;
        fs2::FileExt::try_lock_exclusive(&lock).map_err(|_| "locked")?;
        Ok(Self {
            root,
            check,
            ready: AtomicBool::new(false),
            gate: Mutex::new(()),
            _lock: Mutex::new(Some(lock)),
            _temp: Mutex::new(temp),
        })
    }
    // The desktop event loop may terminate without running destructors.
    fn finish_check(&self) -> Result<()> {
        if !self.check {
            return Err("blocked");
        }
        let _g = self.gate.lock().map_err(|_| "storage")?;
        self._lock.lock().map_err(|_| "storage")?.take();
        let temp = self
            ._temp
            .lock()
            .map_err(|_| "storage")?
            .take()
            .ok_or("storage")?;
        temp.close().map_err(|_| "storage")
    }
    pub fn load(&self) -> Result<Snapshot> {
        let _g = self.gate.lock().map_err(|_| "storage")?;
        let mut bad = false;
        for (name, restored) in [("workspace.json", false), ("previous.json", true)] {
            let file = self.root.join(name);
            if !file.exists() {
                continue;
            }
            let Ok(bytes) = read_limited(&file, MAX_STATE) else {
                bad = true;
                continue;
            };
            if parse(&bytes).is_ok() {
                return Ok(Snapshot {
                    data: Some(String::from_utf8(bytes).map_err(|_| "invalid")?),
                    restored,
                    check: self.check,
                });
            }
            bad = true;
        }
        if bad {
            return Err("invalid");
        }
        Ok(Snapshot {
            data: None,
            restored: false,
            check: self.check,
        })
    }
    pub fn save(&self, data: &str) -> Result<()> {
        let _g = self.gate.lock().map_err(|_| "storage")?;
        if data.len() as u64 > MAX_STATE {
            return Err("size");
        }
        let bytes = data.as_bytes();
        let value = parse(bytes)?;
        let current = self.root.join("workspace.json");
        let previous = self.root.join("previous.json");
        let old = if current.exists() {
            Some(read_limited(&current, MAX_STATE)?)
        } else {
            None
        };
        if old.as_deref() == Some(bytes) {
            return Ok(());
        }
        // Never resurrect a disconnected cache, even when the main file was
        // malformed and this session recovered from the previous snapshot.
        if let Some((data, prev)) = old.as_ref().and_then(|d| parse(d).ok().map(|p| (d, p))) {
            atomic(&previous, if removed(&prev, &value) { bytes } else { data })?;
        } else if previous.exists() {
            let recovery = read_limited(&previous, MAX_STATE)?;
            if parse(&recovery)
                .map(|v| removed(&v, &value))
                .unwrap_or(true)
            {
                atomic(&previous, bytes)?;
            }
        }
        atomic(&current, bytes)
    }
}
#[tauri::command]
pub fn load_workspace(state: tauri::State<'_, Storage>) -> Result<Snapshot> {
    state.load()
}
#[tauri::command]
pub async fn save_workspace(app: tauri::AppHandle, data: String) -> Result<()> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || app.state::<Storage>().save(&data))
        .await
        .map_err(|_| "storage")?
}
#[tauri::command]
pub fn native_ready(
    win: tauri::WebviewWindow,
    state: tauri::State<'_, Storage>,
    listen: bool,
) -> Result<()> {
    if state.check {
        return Err("blocked");
    }
    win.show().map_err(|_| "storage")?;
    let _ = win.set_focus();
    state.ready.store(listen, Ordering::Release);
    Ok(())
}
#[tauri::command]
pub fn finish_close(app: tauri::AppHandle, state: tauri::State<'_, Storage>) {
    state.ready.store(false, Ordering::Release);
    app.exit(0)
}
#[tauri::command]
pub fn check_complete(
    app: tauri::AppHandle,
    state: tauri::State<'_, Storage>,
    success: bool,
    stage: String,
) {
    if state.check {
        if !success
            && matches!(
                stage.as_str(),
                "load" | "editor" | "svg" | "png" | "pdf" | "pptx" | "sources"
            )
        {
            eprintln!("Self-check stage failed: {stage}");
        }
        let success = state.finish_check().is_ok() && success;
        println!(
            "Research Routes self-check: {}",
            if success { "OK" } else { "failed" }
        );
        app.exit(if success { 0 } else { 2 });
    }
}
#[tauri::command]
pub async fn import_project(state: tauri::State<'_, Storage>) -> Result<String> {
    if state.check {
        return Err("blocked");
    }
    let Some(f) = rfd::AsyncFileDialog::new()
        .add_filter("Research Routes", &["json"])
        .pick_file()
        .await
    else {
        return Ok(String::new());
    };
    String::from_utf8(read_limited(f.path(), MAX_IMPORT)?).map_err(|_| "invalid")
}
#[tauri::command]
pub async fn export_file(
    state: tauri::State<'_, Storage>,
    filename: String,
    payload: String,
    base64: bool,
) -> Result<bool> {
    if state.check {
        return Err("blocked");
    }
    if payload.len() > 64 * 1024 * 1024 {
        return Err("size");
    }
    if !matches!(
        filename.as_str(),
        "Research-Routes.json"
            | "example.feed.json"
            | "Research-Map.svg"
            | "Research-Map.png"
            | "Research-Map.pptx"
            | "Research-Map.pdf"
    ) {
        return Err("invalid");
    }
    let ext = filename.rsplit('.').next().unwrap();
    let bytes = if base64 {
        base64::engine::general_purpose::STANDARD
            .decode(payload)
            .map_err(|_| "invalid")?
    } else {
        payload.into_bytes()
    };
    if ext == "json" && bytes.len() as u64 > MAX_IMPORT {
        return Err("size");
    }
    let Some(out) = rfd::AsyncFileDialog::new()
        .add_filter(ext, &[ext])
        .set_file_name(&filename)
        .save_file()
        .await
    else {
        return Ok(false);
    };
    let dest = out.path();
    let parent = dest
        .parent()
        .ok_or("blocked")?
        .canonicalize()
        .map_err(|_| "folder")?;
    if parent.starts_with(state.root.canonicalize().map_err(|_| "storage")?)
        || dest.is_symlink()
        || dest
            .extension()
            .and_then(|s| s.to_str())
            .is_none_or(|s| !s.eq_ignore_ascii_case(ext))
    {
        return Err("blocked");
    }
    atomic(dest, &bytes)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn check_only_workspace_uses_private_temp_and_cleans_up() {
        let dir = tempfile::tempdir().unwrap();
        let db = Storage::open(dir.path().into(), true).unwrap();
        assert_ne!(db.root, dir.path());
        db.finish_check().unwrap();
        assert!(!db.root.exists());
        let user = Storage::open(dir.path().into(), false).unwrap();
        assert!(user.finish_check().is_err());
        assert!(user.root.exists());
    }
    #[test]
    fn roundtrip_and_recovery() {
        let dir = tempfile::tempdir().unwrap();
        let db = Storage::open(dir.path().into(), false).unwrap();
        assert!(Storage::open(db.root.clone(), false).is_err());
        let one = r#"{"schema":1,"projects":[],"prefs":{"lang":"zh"}}"#;
        db.save(one).unwrap();
        assert!(db.save("{}").is_err());
        db.save(&one.replace("zh", "en")).unwrap();
        fs::write(db.root.join("workspace.json"), b"{").unwrap();
        let recovered = db.load().unwrap();
        assert!(recovered.restored);
        assert_eq!(recovered.data.as_deref(), Some(one));
    }
    #[test]
    fn disconnect_after_recovery_clears_the_old_snapshot() {
        let db = Storage::open(PathBuf::new(), true).unwrap();
        let before = r#"{"schema":1,"projects":[{"id":"p","groups":["x"],"nodes":[],"sources":[{"id":"a","text":"cached"}],"view":{}}],"prefs":{}}"#;
        db.save(before).unwrap();
        db.save(&before.replace("cached", "new")).unwrap();
        fs::write(db.root.join("workspace.json"), b"{").unwrap();
        assert!(db.load().unwrap().restored);
        db.save(r#"{"schema":1,"projects":[],"prefs":{}}"#).unwrap();
        for name in ["workspace.json", "previous.json"] {
            assert!(!fs::read_to_string(db.root.join(name))
                .unwrap()
                .contains("cached"));
        }
    }
    #[test]
    fn purge_on_disconnect() {
        let db = Storage::open(PathBuf::new(), true).unwrap();
        let before = r#"{"schema":1,"projects":[{"id":"p","groups":["x"],"nodes":[],"sources":[{"id":"a","text":"cached"}],"view":{}}],"prefs":{}}"#;
        db.save(before).unwrap();
        db.save(r#"{"schema":1,"projects":[],"prefs":{}}"#).unwrap();
        assert!(!fs::read_to_string(db.root.join("previous.json"))
            .unwrap()
            .contains("cached"))
    }
}
