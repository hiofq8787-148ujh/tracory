//! Read-only local connectors. No watcher runs while the app is closed.
use crate::{providers::*, storage::read_limited, Result};
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant, SystemTime},
};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};
use walkdir::WalkDir;

pub struct Vault;
pub struct Git;
pub struct JsonFeed;

fn timestamp(t: SystemTime) -> String {
    OffsetDateTime::from(t).format(&Rfc3339).unwrap_or_default()
}
fn checked_path(b: &Binding) -> Result<&Path> {
    let path = Path::new(&b.target);
    if !path.is_absolute()
        || path.parent().is_none()
        || path.canonicalize().map_err(|_| "missing")? != path
    {
        return Err("folder");
    }
    Ok(path)
}
// Build an Obsidian URI only from an existing note beneath its granted folder.
pub fn note_uri(b: &Binding, key: &str) -> Result<String> {
    if b.kind != "obsidian"
        || !valid_key(key)
        || key.contains(['\\', ':'])
        || key.split('/').any(|part| {
            part.is_empty()
                || part.starts_with('.')
                || matches!(
                    part,
                    "node_modules" | "target" | "__pycache__" | "$RECYCLE.BIN" | "venv"
                )
        })
    {
        return Err("blocked");
    }
    let root = checked_path(b)?;
    let path = root.join(key);
    if !path
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("md"))
        || !path.is_file()
        || path.is_symlink()
        || path.canonicalize().map_err(|_| "missing")? != path
        || !path.starts_with(root)
    {
        return Err("blocked");
    }
    let mut uri = url::Url::parse("obsidian://open").map_err(|_| "blocked")?;
    uri.query_pairs_mut()
        .append_pair("path", dunce::simplified(&path).to_str().ok_or("folder")?);
    Ok(uri.to_string().replace('+', "%20"))
}

fn mdkey(root: &Path, file: &Path) -> Option<String> {
    let path = file.strip_prefix(root).ok()?;
    let key = path.to_str()?.replace('\\', "/");
    if !valid_key(&key) {
        return None;
    }
    Some(key)
}
fn wiki_links(text: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut code = false;
    for line in text.lines() {
        if line.trim_start().starts_with("```") || line.trim_start().starts_with("~~~") {
            code = !code;
            continue;
        }
        if code {
            continue;
        }
        for fragment in line.split("[[").skip(1) {
            let Some((link, _)) = fragment.split_once("]]") else {
                continue;
            };
            let k = link
                .split(['|', '#'])
                .next()
                .unwrap_or("")
                .trim()
                .trim_start_matches("./");
            if !k.is_empty() {
                found.push(k.to_owned())
            }
            if found.len() >= 96 {
                return found;
            }
        }
    }
    found
}
fn vault(root: &Path) -> Result<Batch> {
    if !root.is_dir() {
        return Err("folder");
    }
    let mut candidates = vec![];
    let mut partial = false;
    let all = WalkDir::new(root)
        .max_depth(32)
        .follow_links(false)
        .follow_root_links(false)
        .into_iter()
        .filter_entry(|f| {
            if f.depth() == 0 {
                return true;
            }
            let name = f.file_name().to_string_lossy();
            !name.starts_with('.')
                && !matches!(
                    name.as_ref(),
                    "node_modules" | "target" | "__pycache__" | "$RECYCLE.BIN" | "venv"
                )
        });
    for (idx, entry) in all.enumerate() {
        if idx >= 40000 {
            partial = true;
            break;
        }
        let e = match entry {
            Ok(x) => x,
            Err(_) if idx == 0 => return Err("folder"),
            Err(_) => {
                partial = true;
                continue;
            }
        };
        let file = e.path();
        if !e.file_type().is_file()
            || !file
                .extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("md"))
        {
            continue;
        }
        let Some(key) = mdkey(root, file) else {
            partial = true;
            continue;
        };
        let Ok(m) = e.metadata() else {
            partial = true;
            continue;
        };
        if m.len() > 1024 * 1024 {
            partial = true;
            continue;
        }
        candidates.push((
            m.modified().unwrap_or(SystemTime::UNIX_EPOCH),
            key,
            file.to_owned(),
        ))
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let mut items = vec![];
    let mut bytes = 0usize;
    let mut links = Vec::new();
    let mut title_index = HashMap::<String, Vec<String>>::new();
    let mut ids = HashSet::<String>::new();
    for (modified, key, file) in candidates {
        if items.len() >= 500 || bytes >= 24 * 1024 * 1024 {
            partial = true;
            break;
        }
        let Ok(raw) = read_limited(&file, 1024 * 1024) else {
            partial = true;
            continue;
        };
        bytes += raw.len();
        let Ok(body) = std::str::from_utf8(&raw) else {
            partial = true;
            continue;
        };
        let name = file
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let heading = body
            .lines()
            .find_map(|l| l.trim().strip_prefix("# "))
            .filter(|l| !l.trim().is_empty())
            .unwrap_or(&name);
        let mut title = plain(heading, 190);
        if title.is_empty() {
            title = plain(&key, 190)
        }
        let summary = short(body, 4800);
        if summary.chars().count() == 4800 && body.chars().count() > 4800 {
            partial = true
        }
        links.push(wiki_links(body));
        title_index
            .entry(name.to_ascii_lowercase())
            .or_default()
            .push(key.clone());
        ids.insert(key.clone());
        items.push(Item {
            key,
            title,
            text: summary,
            date: timestamp(modified),
            kind: "note".into(),
            ..Default::default()
        });
    }
    // Duplicate basenames are not enough evidence for a link.
    for (item, ls) in items.iter_mut().zip(links) {
        for raw in ls {
            let name = raw.strip_suffix(".md").unwrap_or(&raw);
            let full = format!("{}.md", name);
            let matched = if name.contains('/') && ids.contains(&full) {
                Some(&full)
            } else {
                title_index
                    .get(&name.to_ascii_lowercase())
                    .filter(|v| v.len() == 1)
                    .and_then(|v| v.first())
            };
            if let Some(key) = matched {
                if key != &item.key && !item.refs.contains(key) {
                    item.refs.push(key.to_string())
                }
            }
        }
    }
    Ok(Batch {
        items,
        partial,
        info: "Markdown · [[Wiki links]]".into(),
    })
}
impl Provider for Vault {
    fn read(&self, b: &Binding, _: Option<&str>) -> Result<Batch> {
        vault(checked_path(b)?)
    }
}

#[derive(Deserialize)]
struct Feed {
    format: String,
    #[serde(default)]
    name: String,
    items: Vec<Item>,
}
impl Provider for JsonFeed {
    fn read(&self, b: &Binding, _: Option<&str>) -> Result<Batch> {
        let path = checked_path(b)?;
        if !path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("json"))
        {
            return Err("feed");
        }
        let mut f: Feed =
            serde_json::from_slice(&read_limited(path, 4 * 1024 * 1024)?).map_err(|_| "feed")?;
        if f.format != "research-routes.feed/v1" || f.items.len() > 500 {
            return Err("feed");
        }
        let mut partial = false;
        for row in &mut f.items {
            partial |= row.text.chars().count() > 4800;
            row.title = plain(&row.title, 190);
            row.text = short(&row.text, 4800);
            row.kind = "record".into();
            row.url.clear();
            if !row.date.is_empty() && OffsetDateTime::parse(&row.date, &Rfc3339).is_err() {
                return Err("feed");
            }
        }
        checked(Batch {
            items: f.items,
            partial,
            info: plain(&f.name, 180),
        })
    }
}
fn git_executable() -> Result<PathBuf> {
    #[cfg(target_os = "macos")]
    for p in [
        "/opt/homebrew/bin/git",
        "/usr/local/bin/git",
        "/usr/bin/git",
    ] {
        if Path::new(p).is_file() {
            return Ok(PathBuf::from(p));
        }
    }
    #[cfg(windows)]
    for (key, rel) in [
        ("ProgramW6432", "Git/cmd/git.exe"),
        ("ProgramFiles", "Git/cmd/git.exe"),
        ("LOCALAPPDATA", "Programs/Git/cmd/git.exe"),
    ] {
        if let Some(base) = std::env::var_os(key) {
            let p = PathBuf::from(base).join(rel);
            if p.is_absolute() && p.is_file() {
                return Ok(p);
            }
        }
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    if Path::new("/usr/bin/git").is_file() {
        return Ok(PathBuf::from("/usr/bin/git"));
    }
    Err("git")
}
fn git(root: &Path, args: &[&str]) -> Result<(bool, Vec<u8>)> {
    let mut cmd = Command::new(git_executable()?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    // Ignore inherited Git repository, configuration and authentication variables.
    for (k, _) in std::env::vars_os() {
        if k.to_string_lossy().to_ascii_uppercase().starts_with("GIT_") {
            cmd.env_remove(k);
        }
    }
    let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
    cmd.env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", null)
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ALLOW_PROTOCOL", "")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("LC_ALL", "C")
        .args([
            "--no-pager",
            "--no-replace-objects",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "log.showSignature=false",
            "-c",
            "core.hooksPath=",
            "-c",
            "color.ui=false",
            "-C",
        ])
        .arg(dunce::simplified(root))
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    let mut proc = cmd.spawn().map_err(|_| "git")?;
    let stdout = proc.stdout.take().ok_or("git")?;
    const LIMIT: u64 = 4 * 1024 * 1024;
    let reader = std::thread::spawn(move || {
        let mut out = vec![];
        stdout
            .take(LIMIT + 1)
            .read_to_end(&mut out)
            .map_err(|_| "git")?;
        if out.len() as u64 > LIMIT {
            return Err("size");
        }
        Ok(out)
    });
    let start = Instant::now();
    loop {
        if let Some(status) = proc.try_wait().map_err(|_| "git")? {
            return Ok((status.success(), reader.join().map_err(|_| "git")??));
        }
        if start.elapsed() > Duration::from_secs(12) {
            let _ = proc.kill();
            let _ = proc.wait();
            return Err("git");
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}
impl Provider for Git {
    fn read(&self, b: &Binding, _: Option<&str>) -> Result<Batch> {
        let root = checked_path(b)?;
        let dot = root.join(".git");
        if !root.is_dir() || dot.is_symlink() || !dot.exists() {
            return Err("git");
        }
        let (ok, name) = git(root, &["symbolic-ref", "-q", "--short", "HEAD"])?;
        let branch = if ok {
            plain(&String::from_utf8_lossy(&name), 160)
        } else {
            "HEAD".into()
        };
        let (ok, bytes) = git(
            root,
            &[
                "log",
                "-n",
                "101",
                "--encoding=UTF-8",
                "--no-show-signature",
                "--no-ext-diff",
                "--no-textconv",
                "--no-decorate",
                "--pretty=format:%H%x00%P%x00%cI%x00%s%x00%b%x00",
                "HEAD",
                "--",
            ],
        )?;
        if !ok {
            if branch != "HEAD"
                && git(root, &["rev-parse", "--is-inside-work-tree"])?.0
                && !git(root, &["rev-parse", "--verify", "HEAD"])?.0
            {
                return Ok(Batch {
                    info: branch,
                    ..Default::default()
                });
            }
            return Err("git");
        }
        let text = String::from_utf8_lossy(&bytes);
        let fields = text.split('\0').collect::<Vec<_>>();
        let mut items = vec![];
        let mut partial = false;
        for row in fields.as_chunks::<5>().0 {
            if items.len() == 100 {
                partial = true;
                break;
            }
            let key = row[0].trim().to_string();
            if !matches!(key.len(), 40 | 64) || !key.bytes().all(|c| c.is_ascii_hexdigit()) {
                return Err("git");
            }
            let title = if row[3].trim().is_empty() {
                key[..10].to_owned()
            } else {
                plain(row[3], 190)
            };
            let parents = row[1].split_whitespace().map(str::to_owned).collect();
            items.push(Item {
                key,
                title,
                text: short(row[4], 3600),
                date: row[2].to_owned(),
                kind: "commit".into(),
                parents,
                ..Default::default()
            })
        }
        Ok(Batch {
            items,
            partial,
            info: branch,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    fn binding(p: &Path) -> Binding {
        Binding {
            target: p.canonicalize().unwrap().to_string_lossy().into_owned(),
            ..Default::default()
        }
    }
    #[test]
    fn wiki_links_are_references() {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path();
        fs::create_dir_all(r.join(".obsidian")).unwrap();
        fs::create_dir_all(r.join("A")).unwrap();
        fs::create_dir_all(r.join("B")).unwrap();
        for f in [".obsidian/hidden.md", "A/note.md", "B/note.md", "会议.md"] {
            fs::write(r.join(f), "test").unwrap()
        }
        fs::write(
            r.join("entry.md"),
            "# Test\n[[note]] [[会议#时间|标题]] [[A/note]] [[unresolved]]",
        )
        .unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(r.join(".obsidian/hidden.md"), r.join("skip.md")).unwrap();
        let b = Vault.read(&binding(r), None).unwrap();
        assert_eq!(b.items.len(), 4);
        let item = b.items.iter().find(|x| x.key == "entry.md").unwrap();
        assert_eq!(item.title, "Test");
        assert_eq!(item.refs, vec!["会议.md", "A/note.md"]);
        assert!(item.parents.is_empty())
    }
    #[test]
    fn feed_schema_is_data_only() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("feed.json");
        let sample = r#"{"format":"research-routes.feed/v1","items":[{"id":"q","title":"Stage","url":"file:///x"},{"id":"r","title":"Check","parents":["q"]}]}"#;
        fs::write(&file, sample).unwrap();
        let b = binding(&file);
        let data = JsonFeed.read(&b, None).unwrap();
        assert_eq!(data.items.len(), 2);
        assert!(data.items[0].url.is_empty());
        fs::write(&file, sample.replace("\"r\"", "\"q\"")).unwrap();
        assert!(JsonFeed.read(&b, None).is_err())
    }
    #[test]
    fn custom_proofs_are_validated_and_status_is_user_owned() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("test.feed.json");
        let sample = include_str!("../../examples/demo.feed.json");
        std::fs::write(&file, sample).unwrap();
        let b = binding(&file);
        let data = JsonFeed.read(&b, None).unwrap();
        let detail = data.items.last().unwrap().details.as_ref().unwrap();
        assert_eq!(detail.kind, "result");
        assert!(detail.body.contains("$$"));
        assert!(detail.data.contains('='));
        let mut data: serde_json::Value = serde_json::from_str(sample).unwrap();
        data["items"][0]["details"] = serde_json::json!({"status":"done"});
        std::fs::write(&file, data.to_string()).unwrap();
        assert!(JsonFeed.read(&b, None).is_err());
        data["items"][0]["details"] = serde_json::json!({"body":"a".repeat(60001)});
        std::fs::write(&file, data.to_string()).unwrap();
        assert!(JsonFeed.read(&b, None).is_err());
    }
    #[test]
    fn open_only_a_visible_note_in_the_chosen_vault() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("My Vault");
        std::fs::create_dir(&root).unwrap();
        let mut b = binding(&root);
        b.kind = "obsidian".to_string();
        std::fs::write(root.join("观察 + 1.md"), "example").unwrap();
        std::fs::write(dir.path().join("other.md"), "excluded").unwrap();
        let uri = note_uri(&b, "观察 + 1.md").unwrap();
        assert!(uri.starts_with("obsidian://open?path=") && uri.contains("%20%2B%201.md"));
        for value in [
            "../other.md",
            "notes/../../other.md",
            "file.txt",
            "C:/test.md",
            ".obsidian/1.md",
            "/tmp/n.md",
            "..\\test.md",
        ] {
            assert!(note_uri(&b, value).is_err());
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.path().join("other.md"), root.join("external.md"))
                .unwrap();
            assert!(note_uri(&b, "external.md").is_err());
        }
    }
    #[test]
    fn real_git_merge_matches_parents() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let call = |args: &[&str]| {
            let status = Command::new(git_executable().unwrap())
                .current_dir(root)
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .env(
                    "GIT_CONFIG_GLOBAL",
                    if cfg!(windows) { "NUL" } else { "/dev/null" },
                )
                .args([
                    "-c",
                    "user.name=Example",
                    "-c",
                    "user.email=test@localhost",
                    "-c",
                    "commit.gpgSign=false",
                ])
                .args(args)
                .output()
                .unwrap();
            assert!(status.status.success());
        };
        call(&["init", "-b", "main"]);
        assert!(Git.read(&binding(root), None).unwrap().items.is_empty());
        call(&["commit", "--allow-empty", "-m", "Start"]);
        call(&["switch", "-c", "side"]);
        call(&["commit", "--allow-empty", "-m", "侧线"]);
        call(&["switch", "main"]);
        call(&["commit", "--allow-empty", "-m", "main"]);
        call(&["merge", "--no-ff", "side", "-m", "join"]);
        let b = Git.read(&binding(root), None).unwrap();
        assert_eq!(b.items.len(), 4);
        assert_eq!(b.items[0].parents.len(), 2);
        assert!(b.items.iter().any(|i| i.title == "侧线"));
        assert_eq!(b.info, "main");
    }
}
