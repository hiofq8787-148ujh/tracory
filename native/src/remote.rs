//! Read-only HTTPS clients with fixed origins. No redirections or third-party markup.
use crate::{providers::*, Result};
use reqwest::{blocking::Client, redirect::Policy};
use serde_json::Value;
use std::{io::Read, time::Duration};
use url::Url;
use uuid::Uuid;
pub struct GitHub;
pub struct Notion;
const GH: &str = "api.github.com";
const NT: &str = "api.notion.com";
const LIMIT: u64 = 8 * 1024 * 1024;
fn allowed(u: &Url, h: &str) -> bool {
    u.scheme() == "https"
        && u.username().is_empty()
        && u.password().is_none()
        && u.host_str() == Some(h)
        && u.port().is_none()
}
fn uuid(s: &str) -> Result<String> {
    if !matches!(s.len(), 32 | 36) {
        return Err("address");
    }
    Uuid::parse_str(s)
        .map(|n| n.simple().to_string())
        .map_err(|_| "address")
}
fn page_id(s: &str) -> Result<String> {
    if let Ok(id) = uuid(s) {
        return Ok(id);
    }
    let u = Url::parse(s).map_err(|_| "address")?;
    let h = u.host_str().ok_or("address")?;
    if !allowed(&u, h)
        || !(h == "notion.so" || h.ends_with(".notion.so") || h.ends_with(".notion.site"))
    {
        return Err("address");
    }
    let leaf = u
        .path()
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .ok_or("address")?;
    uuid(leaf).or_else(|_| uuid(leaf.rsplit('-').next().unwrap_or_default()))
}
pub fn target(kind: &str, s: &str, branch: &str) -> Result<(String, String, String)> {
    if kind == "notion" {
        let id = page_id(s)?;
        let name = format!("Notion · {}", &id[..8]);
        return Ok((id, String::new(), name));
    }
    if kind != "github"
        || s.len() > 360
        || branch.len() > 200
        || branch.chars().any(|c| c.is_control() || c.is_whitespace())
        || branch.contains("..")
    {
        return Err("address");
    }
    let raw = if s.starts_with("https://") {
        let u = Url::parse(s).map_err(|_| "address")?;
        if !allowed(&u, "github.com") || u.query().is_some() || u.fragment().is_some() {
            return Err("address");
        }
        u.path().trim_matches('/').to_owned()
    } else {
        s.trim_end_matches('/').to_owned()
    };
    let (owner, name) = raw.split_once('/').ok_or("address")?;
    let repo = name.strip_suffix(".git").unwrap_or(name);
    if owner.is_empty()
        || repo.is_empty()
        || owner.len() > 100
        || repo.len() > 100
        || matches!(repo, "." | "..")
        || !owner
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        || !repo
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
    {
        return Err("address");
    }
    let slug = format!("{owner}/{repo}");
    let label = if branch.is_empty() {
        slug.clone()
    } else {
        format!("{slug} · {branch}")
    };
    Ok((slug, branch.to_string(), label))
}
struct Api<'a> {
    client: Client,
    host: &'static str,
    token: Option<&'a str>,
}
impl<'a> Api<'a> {
    fn new(host: &'static str, token: Option<&'a str>) -> Result<Self> {
        if host == NT && token.is_none() {
            return Err("auth");
        }
        let client = Client::builder()
            .user_agent(concat!("Research-Routes/", env!("CARGO_PKG_VERSION")))
            .redirect(Policy::none())
            .https_only(true)
            .connect_timeout(Duration::from_secs(12))
            .timeout(Duration::from_secs(25))
            .build()
            .map_err(|_| "network")?;
        Ok(Self {
            client,
            host,
            token,
        })
    }
    fn get(&self, path: &str, query: &[(&str, &str)]) -> Result<(Value, bool)> {
        let u = Url::parse(&format!("https://{}{path}", self.host)).map_err(|_| "address")?;
        if !allowed(&u, self.host) || !matches!(self.host, GH | NT) {
            return Err("address");
        }
        let mut req = self.client.get(u).query(query);
        if let Some(token) = self.token {
            req = req.bearer_auth(token)
        }
        req = if self.host == GH {
            req.header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2026-03-10")
        } else {
            req.header("Notion-Version", "2026-12-01")
        };
        let response = req.send().map_err(|_| "network")?;
        let code = response.status().as_u16();
        let get_header = |k: &str| {
            response
                .headers()
                .get(k)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
        };
        if code == 403 && get_header("x-ratelimit-remaining") == "0" || matches!(code, 429 | 529) {
            return Err("rate");
        }
        let next = get_header("link").contains("rel=\"next\"");
        match code {
            200 => {}
            401 | 403 => return Err("auth"),
            404 => return Err("missing"),
            400 | 422 => return Err("address"),
            409 if self.host == GH => return Err("emptyRepo"),
            _ => return Err("network"),
        }
        let mut data = Vec::new();
        response
            .take(LIMIT + 1)
            .read_to_end(&mut data)
            .map_err(|_| "network")?;
        if data.len() as u64 > LIMIT {
            return Err("size");
        }
        Ok((serde_json::from_slice(&data).map_err(|_| "network")?, next))
    }
}
fn sha(v: &Value) -> Result<String> {
    let k = v["sha"].as_str().ok_or("invalid")?;
    if matches!(k.len(), 40 | 64) && k.bytes().all(|c| c.is_ascii_hexdigit()) {
        Ok(k.to_owned())
    } else {
        Err("invalid")
    }
}
fn commits(slug: &str, v: &Value) -> Result<Vec<Item>> {
    v.as_array()
        .ok_or("invalid")?
        .iter()
        .map(|row| {
            let key = sha(row)?;
            let c = &row["commit"];
            let msg = c["message"].as_str().ok_or("invalid")?;
            let (first, rest) = msg.split_once('\n').unwrap_or((msg, ""));
            let first = plain(first, 190);
            let title = if first.is_empty() {
                key[..10].to_owned()
            } else {
                first
            };
            let parents = row["parents"]
                .as_array()
                .ok_or("invalid")?
                .iter()
                .map(sha)
                .collect::<Result<_>>()?;
            let url = format!("https://github.com/{slug}/commit/{key}");
            Ok(Item {
                key,
                title,
                text: short(rest, 3600),
                url,
                kind: "commit".into(),
                date: c["committer"]["date"].as_str().unwrap_or("").into(),
                parents,
                ..Default::default()
            })
        })
        .collect()
}
impl Provider for GitHub {
    fn read(&self, b: &Binding, token: Option<&str>) -> Result<Batch> {
        let (slug, branch, _) = target("github", &b.target, &b.branch)?;
        let api = Api::new(GH, token)?;
        let mut q = vec![("per_page", "100")];
        if !branch.is_empty() {
            q.push(("sha", branch.as_str()))
        }
        let (data, partial) = match api.get(&format!("/repos/{slug}/commits"), &q) {
            Err("emptyRepo") => {
                return Ok(Batch {
                    info: slug,
                    ..Default::default()
                })
            }
            v => v?,
        };
        let items = commits(&slug, &data)?;
        let info = if branch.is_empty() {
            slug
        } else {
            format!("{slug} · {branch}")
        };
        Ok(Batch {
            items,
            partial,
            info,
        })
    }
}
fn rich(value: &Value) -> String {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            r["plain_text"]
                .as_str()
                .or_else(|| r["text"]["content"].as_str())
        })
        .collect::<String>()
}
fn notion_items(id: &str, page: &Value, blocks: Vec<Value>, more: bool) -> Result<Batch> {
    if page["object"] != "page" || page["in_trash"] == true || page["archived"] == true {
        return Err("missing");
    }
    if uuid(page["id"].as_str().ok_or("invalid")?)? != id {
        return Err("missing");
    }
    let title = page["properties"]
        .as_object()
        .and_then(|p| p.values().find(|x| x["type"] == "title"))
        .map(|v| plain(&rich(&v["title"]), 180))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("Notion · {}", &id[..8]));
    let mut partial = more;
    let mut items = vec![];
    let mut body = vec![];
    for row in blocks {
        if row["archived"] == true || row["in_trash"] == true {
            continue;
        }
        let key = uuid(row["id"].as_str().ok_or("invalid")?)?;
        let typ = row["type"].as_str().unwrap_or("");
        let val = &row[typ];
        let value = short(&rich(&val["rich_text"]), 4800);
        let text = match typ {
            "child_page" | "child_database" => short(val["title"].as_str().unwrap_or(""), 190),
            "to_do" => format!(
                "{} {}",
                if val["checked"] == true { "[x]" } else { "[ ]" },
                value
            ),
            "equation" => [
                "$$",
                &short(val["expression"].as_str().unwrap_or(""), 2200),
                "$$",
            ]
            .concat(),
            "heading_1" | "heading_2" | "heading_3" => format!("## {value}"),
            "divider" => continue,
            _ => value,
        };
        if row["has_children"] == true && typ != "child_page" {
            partial = true
        }
        if text.trim().is_empty() {
            if typ != "paragraph" {
                partial = true
            }
            continue;
        }
        body.push(text.clone());
        let url = if typ == "child_page" {
            format!("https://www.notion.so/{key}")
        } else {
            format!("https://www.notion.so/{id}#{key}")
        };
        items.push(Item {
            key,
            title: plain(&text, 150),
            text,
            url,
            date: row["last_edited_time"].as_str().unwrap_or("").into(),
            kind: typ.into(),
            refs: vec![id.into()],
            ..Default::default()
        });
    }
    let preview = body.join("\n");
    items.insert(
        0,
        Item {
            key: id.to_owned(),
            title: title.clone(),
            text: short(&preview, 4800),
            date: page["last_edited_time"].as_str().unwrap_or("").into(),
            kind: "page".into(),
            url: format!("https://www.notion.so/{id}"),
            ..Default::default()
        },
    );
    Ok(Batch {
        items,
        partial,
        info: title,
    })
}
impl Provider for Notion {
    fn read(&self, b: &Binding, secret: Option<&str>) -> Result<Batch> {
        let id = page_id(&b.target)?;
        let api = Api::new(NT, secret)?;
        let (page, _) = api.get(&format!("/v1/pages/{id}"), &[])?;
        let mut cursor = String::new();
        let mut blocks = vec![];
        let mut more = false;
        for i in 0..4 {
            if i > 0 {
                std::thread::sleep(Duration::from_millis(370))
            }
            let mut query = vec![("page_size", "100")];
            if !cursor.is_empty() {
                query.push(("start_cursor", cursor.as_str()))
            }
            let (reply, _) = api.get(&format!("/v1/blocks/{id}/children"), &query)?;
            blocks.extend(
                reply["results"]
                    .as_array()
                    .ok_or("invalid")?
                    .iter()
                    .cloned(),
            );
            more = reply["has_more"] == true;
            if !more {
                break;
            }
            cursor = reply["next_cursor"]
                .as_str()
                .filter(|c| c.len() <= 256)
                .ok_or("invalid")?
                .into();
        }
        notion_items(&id, &page, blocks, more)
    }
}
fn verified_link(b: &Binding, s: &str) -> Result<()> {
    let u = Url::parse(s).map_err(|_| "blocked")?;
    if u.query().is_some() || u.as_str() != s || s.contains(['\\', '"', ' ']) {
        return Err("blocked");
    }
    match b.kind.as_str() {
        "github" if allowed(&u, "github.com") => {
            let key = u
                .path()
                .strip_prefix(&format!("/{}/commit/", b.target))
                .ok_or("blocked")?;
            if u.fragment().is_none()
                && matches!(key.len(), 40 | 64)
                && key.bytes().all(|c| c.is_ascii_hexdigit())
            {
                return Ok(());
            }
        }
        "notion"
            if allowed(&u, "www.notion.so")
                && uuid(u.path().trim_start_matches('/')).is_ok()
                && u.fragment().is_none_or(|f| uuid(f).is_ok()) =>
        {
            return Ok(());
        }
        _ => {}
    }
    Err("blocked")
}
#[tauri::command]
pub fn open_original(id: String, url: String, sources: tauri::State<'_, Sources>) -> Result<()> {
    let b = sources.binding(&id)?;
    let url = if b.kind == "obsidian" {
        crate::local::note_uri(&b, &url)?
    } else {
        verified_link(&b, &url)?;
        url
    };
    #[cfg(target_os = "macos")]
    {
        let status = std::process::Command::new("/usr/bin/open")
            .arg(&url)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map_err(|_| "blocked")?;
        if !status.success() {
            return Err(if b.kind == "obsidian" {
                "obsidian"
            } else {
                "blocked"
            });
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "shell32")]
        extern "system" {
            fn ShellExecuteW(
                hwnd: isize,
                op: *const u16,
                file: *const u16,
                args: *const u16,
                dir: *const u16,
                show: i32,
            ) -> isize;
        }
        let buf: Vec<_> = std::ffi::OsStr::new(&url)
            .encode_wide()
            .chain([0])
            .collect();
        let null = std::ptr::null();
        // Only a validated HTTPS address or an Obsidian open URI reaches the OS.
        if unsafe { ShellExecuteW(0, null, buf.as_ptr(), null, null, 1) } <= 32 {
            return Err(if b.kind == "obsidian" {
                "obsidian"
            } else {
                "blocked"
            });
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn reject_untrusted_hosts_and_paths() {
        for url in [
            "https://github.com.bad.test/a/b",
            "https://github.com@bad.test/a/b",
            "http://github.com/a/b",
            "file:///a/b",
            "a/b/tree/main",
            "a/b?x",
        ] {
            assert!(target("github", url, "").is_err())
        }
        assert_eq!(
            target("github", "https://github.com/owner/repo.git", "work/v1")
                .unwrap()
                .0,
            "owner/repo"
        );
        let b = Binding {
            kind: "github".into(),
            target: "a/b".into(),
            ..Default::default()
        };
        assert!(verified_link(&b, "https://example.com/").is_err());
        assert!(verified_link(
            &b,
            &format!("https://github.com/a/b/commit/{}", "f".repeat(40))
        )
        .is_ok());
        assert!(page_id("https://notion.site.bad.test/aaff00112233445566778899aabbccdd").is_err())
    }
    #[test]
    fn api_parents_and_no_author_details() {
        let data = json!([{"sha":"0".repeat(40),"commit":{"message":"New\n\nmore","committer":{"date":"2026-01-01T00:00:00Z","email":"unneeded"}},"parents":[{"sha":"1".repeat(40)},{"sha":"2".repeat(40)}]}]);
        let items = commits("a/b", &data).unwrap();
        assert_eq!(items[0].parents.len(), 2);
        assert_eq!(items[0].text, "more");
        assert!(!serde_json::to_string(&items).unwrap().contains("unneeded"))
    }
    #[test]
    fn notion_readonly_fixture() {
        let id = "00112233445566778899aabbccddeeff";
        assert_eq!(
            page_id(&format!("https://www.notion.so/team/First-{id}?pvs=2")).unwrap(),
            id
        );
        let page = json!({"object":"page","id":id,"properties":{"Name":{"type":"title","title":[{"plain_text":"A title"}]}}});
        let data = vec![
            json!({"type":"paragraph","id":"a".repeat(32),"paragraph":{"rich_text":[{"plain_text":"Paper text"}]}}),
            json!({"type":"to_do","id":"b".repeat(32),"to_do":{"checked":true,"rich_text":[{"plain_text":"Follow up"}]}}),
            json!({"type":"child_page","id":"c".repeat(32),"child_page":{"title":"Subpage"}}),
        ];
        let b = notion_items(id, &page, data, false).unwrap();
        assert_eq!(b.items.len(), 4);
        assert_eq!(b.items[0].title, "A title");
        assert_eq!(b.items[2].text, "[x] Follow up");
        assert_eq!(b.items[3].title, "Subpage");
        assert_eq!(b.items[1].refs, [id]);
        assert!(b.items.iter().all(|i| i.parents.is_empty()));
        assert_eq!(
            Notion
                .read(
                    &Binding {
                        kind: "notion".into(),
                        target: id.into(),
                        ..Default::default()
                    },
                    None
                )
                .unwrap_err(),
            "auth"
        );
    }
    #[test]
    #[ignore = "explicit network probe for a public repository"]
    fn public_github_smoke() {
        let b = Binding {
            kind: "github".into(),
            target: "octocat/Hello-World".into(),
            ..Default::default()
        };
        let batch = GitHub.read(&b, None).unwrap();
        assert!(!batch.items.is_empty());
        println!("GitHub public records: {}", batch.items.len())
    }
}
