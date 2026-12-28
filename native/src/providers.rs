//! The common data contract for connectors. Providers receive only a user grant.
use crate::{
    storage::{atomic, read_limited, Storage},
    Result,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::Manager;
use zeroize::Zeroizing;

const SERVICE: &str = "studio.researchroutes.desktop.readonly";
#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Binding {
    pub id: String,
    pub kind: String,
    pub target: String,
    pub branch: String,
    pub needs_auth: bool,
    pub remember: bool,
}
#[derive(Serialize, Deserialize, Default, Debug, Clone)]
#[serde(default, deny_unknown_fields)]
pub struct Details {
    pub kind: String,
    pub data: String,
    pub body: String,
    pub result: String,
    pub next: String,
}
impl Details {
    pub fn validate(&self) -> Result<()> {
        if !matches!(
            self.kind.as_str(),
            "" | "step" | "experiment" | "code" | "note" | "result" | "proof"
        ) || self.body.encode_utf16().count() > 60_000
            || [&self.data, &self.result, &self.next]
                .iter()
                .any(|v| v.encode_utf16().count() > 24_000)
            || [&self.body, &self.data, &self.result, &self.next]
                .iter()
                .any(|v| {
                    v.chars()
                        .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
                })
        {
            return Err("feed");
        }
        Ok(())
    }
}
#[derive(Serialize, Deserialize, Default, Debug, Clone)]
#[serde(default)]
pub struct Item {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<Details>,
    #[serde(rename = "key", alias = "id")]
    pub key: String,
    pub title: String,
    pub text: String,
    pub date: String,
    pub url: String,
    pub kind: String,
    pub parents: Vec<String>,
    pub refs: Vec<String>,
}
#[derive(Serialize, Default, Debug)]
pub struct Batch {
    pub items: Vec<Item>,
    pub info: String,
    pub partial: bool,
}
#[derive(Serialize)]
pub struct Connection {
    pub id: String,
    pub label: String,
    pub batch: Batch,
}
#[derive(Deserialize)]
pub struct Request {
    kind: String,
    target: String,
    branch: String,
    secret: String,
    remember: bool,
}
pub trait Provider: Sync {
    fn read(&self, b: &Binding, secret: Option<&str>) -> Result<Batch>;
}
pub fn short(s: &str, size: usize) -> String {
    s.trim()
        .chars()
        .filter(|&c| !c.is_control() || matches!(c, '\n' | '\t'))
        .take(size)
        .collect()
}
pub fn plain(s: &str, size: usize) -> String {
    short(s, size)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}
pub fn valid_key(k: &str) -> bool {
    !k.trim().is_empty() && k.len() <= 1024 && k.trim() == k && !k.chars().any(char::is_control)
}
pub fn checked(batch: Batch) -> Result<Batch> {
    let mut keys = HashSet::new();
    if batch.items.len() > 500 {
        return Err("size");
    }
    for i in &batch.items {
        if !valid_key(&i.key) || !keys.insert(i.key.as_str()) || i.title.trim().is_empty() {
            return Err("feed");
        }
        if let Some(details) = &i.details {
            details.validate()?;
        }
        if i.parents.len() + i.refs.len() > 128
            || i.parents
                .iter()
                .chain(&i.refs)
                .any(|r| !valid_key(r) || *r == i.key)
        {
            return Err("feed");
        }
    }
    if serde_json::to_vec(&batch).map_err(|_| "invalid")?.len() > 8 * 1024 * 1024 {
        return Err("size");
    }
    Ok(batch)
}
pub fn locate(k: &str) -> Result<&'static dyn Provider> {
    match k {
        "obsidian" => Ok(&crate::local::Vault),
        "git" => Ok(&crate::local::Git),
        "feed" => Ok(&crate::local::JsonFeed),
        "github" => Ok(&crate::remote::GitHub),
        "notion" => Ok(&crate::remote::Notion),
        _ => Err("invalid"),
    }
}

#[derive(Default)]
struct Store {
    grants: Vec<Binding>,
    tokens: HashMap<String, Zeroizing<String>>,
}
pub struct Sources {
    inner: Mutex<Store>,
    file: PathBuf,
}
fn entry(id: &str) -> Result<keyring::Entry> {
    keyring::Entry::new(SERVICE, id).map_err(|_| "keychain")
}
fn forget(id: &str) -> Result<()> {
    match entry(id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        _ => Err("keychain"),
    }
}
impl Sources {
    pub fn init(root: &Path) -> Result<Self> {
        let file = root.join("connections.json");
        let grants: Vec<Binding> = if file.exists() {
            serde_json::from_slice(&read_limited(&file, 1024 * 1024)?).map_err(|_| "storage")?
        } else {
            vec![]
        };
        Ok(Self {
            inner: Mutex::new(Store {
                grants,
                tokens: HashMap::new(),
            }),
            file,
        })
    }
    fn save(&self, items: &[Binding]) -> Result<()> {
        let bytes = serde_json::to_vec(items).map_err(|_| "storage")?;
        if bytes.len() > 1024 * 1024 {
            return Err("size");
        }
        atomic(&self.file, &bytes)
    }
    pub fn binding(&self, id: &str) -> Result<Binding> {
        self.inner
            .lock()
            .map_err(|_| "storage")?
            .grants
            .iter()
            .find(|b| b.id == id)
            .cloned()
            .ok_or("disconnected")
    }
    fn commit(&self, b: Binding, token: Zeroizing<String>, reconnect: bool) -> Result<()> {
        let mut db = self.inner.lock().map_err(|_| "storage")?;
        let mut list = db.grants.clone();
        let old = list.iter().find(|a| a.id == b.id);
        if old.is_some() != reconnect {
            return Err("disconnected");
        }
        if b.remember {
            entry(&b.id)?.set_password(&token).map_err(|_| "keychain")?
        } else if old.is_some_and(|o| o.remember) {
            forget(&b.id)?
        }
        list.retain(|item| item.id != b.id);
        list.push(b.clone());
        if let Err(e) = self.save(&list) {
            if b.remember && !reconnect {
                let _ = forget(&b.id);
            }
            return Err(e);
        }
        if !b.needs_auth {
            db.tokens.remove(&b.id);
        } else {
            db.tokens.insert(b.id, token);
        }
        db.grants = list;
        Ok(())
    }
    fn token(&self, b: &Binding) -> Result<Zeroizing<String>> {
        if !b.needs_auth {
            return Ok(Zeroizing::new(String::new()));
        }
        let mut db = self.inner.lock().map_err(|_| "storage")?;
        if let Some(s) = db.tokens.get(&b.id) {
            return Ok(s.clone());
        }
        if b.remember && db.grants.iter().any(|v| v.id == b.id) {
            let t = Zeroizing::new(entry(&b.id)?.get_password().map_err(|_| "auth")?);
            db.tokens.insert(b.id.clone(), t.clone());
            return Ok(t);
        }
        Err("auth")
    }
    pub fn remove(&self, id: &str) -> Result<()> {
        let mut db = self.inner.lock().map_err(|_| "storage")?;
        if db.grants.iter().any(|a| a.id == id && a.remember) {
            forget(id)?
        }
        let mut list = db.grants.clone();
        list.retain(|r| r.id != id);
        self.save(&list)?;
        db.grants = list;
        db.tokens.remove(id);
        Ok(())
    }
    pub fn sync(&self, id: &str) -> Result<Batch> {
        let b = self.binding(id)?;
        let token = self.token(&b)?;
        checked(locate(&b.kind)?.read(&b, if token.is_empty() { None } else { Some(&token) })?)
    }
    fn link(
        &self,
        b: Binding,
        token: Zeroizing<String>,
        label: String,
        reconnect: bool,
    ) -> Result<Connection> {
        let batch = checked(
            locate(&b.kind)?.read(&b, if token.is_empty() { None } else { Some(&token) })?,
        )?;
        let id = b.id.clone();
        self.commit(b, token, reconnect)?;
        Ok(Connection { id, label, batch })
    }
}
fn verify_secret(t: &str) -> Result<()> {
    if t.len() > 512 || !t.bytes().all(|c| c.is_ascii_graphic()) {
        return Err("auth");
    }
    Ok(())
}
#[tauri::command]
pub async fn connect(app: tauri::AppHandle, request: Request) -> Result<Connection> {
    if app.state::<Storage>().check {
        return Err("blocked");
    }
    let Request {
        kind,
        target,
        branch,
        secret,
        remember,
    } = request;
    let token = Zeroizing::new(secret);
    verify_secret(&token)?;
    locate(&kind)?;
    let (target, branch, label) = if matches!(kind.as_str(), "github" | "notion") {
        crate::remote::target(&kind, &target, &branch)?
    } else {
        if !token.is_empty() || remember {
            return Err("invalid");
        }
        let d = rfd::AsyncFileDialog::new();
        let f = if kind == "feed" {
            d.add_filter("JSON", &["json"]).pick_file().await
        } else {
            d.pick_folder().await
        };
        let handle = f.ok_or("cancelled")?;
        let path = handle.path().canonicalize().map_err(|_| "folder")?;
        let home = app
            .path()
            .home_dir()
            .map_err(|_| "folder")?
            .canonicalize()
            .map_err(|_| "folder")?;
        let app_root = app
            .state::<Storage>()
            .root
            .canonicalize()
            .map_err(|_| "folder")?;
        if path.parent().is_none()
            || path == home
            || path.starts_with(&app_root)
            || app_root.starts_with(&path)
        {
            return Err("folder");
        }
        let label = path
            .file_name()
            .ok_or("folder")?
            .to_string_lossy()
            .into_owned();
        (
            path.into_os_string().into_string().map_err(|_| "folder")?,
            String::new(),
            label,
        )
    };
    let b = Binding {
        id: uuid::Uuid::new_v4().to_string(),
        kind,
        target,
        branch,
        needs_auth: !token.is_empty(),
        remember: remember && !token.is_empty(),
    };
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Sources>().link(b, token, label, false)
    })
    .await
    .map_err(|_| "storage")?
}
#[tauri::command]
pub async fn authorize(
    app: tauri::AppHandle,
    id: String,
    secret: String,
    remember: bool,
) -> Result<Batch> {
    if app.state::<Storage>().check {
        return Err("blocked");
    }
    let token = Zeroizing::new(secret);
    verify_secret(&token)?;
    tauri::async_runtime::spawn_blocking(move || {
        let sources = app.state::<Sources>();
        let mut b = sources.binding(&id)?;
        if !matches!(b.kind.as_str(), "github" | "notion") {
            return Err("blocked");
        }
        b.needs_auth = !token.is_empty();
        b.remember = b.needs_auth && remember;
        sources
            .link(b, token, String::new(), true)
            .map(|res| res.batch)
    })
    .await
    .map_err(|_| "storage")?
}
#[tauri::command]
pub async fn disconnect(app: tauri::AppHandle, id: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Sources>().remove(&id))
        .await
        .map_err(|_| "storage")?
}
#[tauri::command]
pub async fn sync_source(app: tauri::AppHandle, id: String) -> Result<Batch> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Sources>().sync(&id))
        .await
        .map_err(|_| "storage")?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn secrets_are_not_in_grants() {
        let tmp = tempfile::tempdir().unwrap();
        let s = Sources::init(tmp.path()).unwrap();
        let b = Binding {
            id: "test".into(),
            kind: "github".into(),
            needs_auth: true,
            ..Default::default()
        };
        s.commit(
            b.clone(),
            Zeroizing::new("example-session".to_owned()),
            false,
        )
        .unwrap();
        assert_eq!(*s.token(&b).unwrap(), "example-session");
        assert!(!std::fs::read_to_string(&s.file)
            .unwrap()
            .contains("example-session"));
        let session = Sources::init(tmp.path()).unwrap();
        assert_eq!(session.token(&b).unwrap_err(), "auth");
        s.remove(&b.id).unwrap();
        assert!(s.binding(&b.id).is_err());
    }
}
