//! État Git d'un projet, lu avec le `git` du système (jamais d'écriture dans le dossier de
//! travail), et `fetch` borné dans le temps.

use std::collections::BTreeMap;
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::AppHandle;

use crate::project_files::root;
use crate::projects::git;
use crate::vault::error::{VaultError, VaultErrorCode};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Change {
    Modified,
    Added,
    Deleted,
    Renamed,
    Untracked,
    Conflict,
}

#[derive(Debug, Default, PartialEq)]
pub struct StatusHead {
    pub branch: Option<String>,
    pub oid: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    pub name: String,
    pub current: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    pub date: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    pub branch: Option<String>,
    pub head: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub changes: BTreeMap<String, Change>,
    pub branches: Vec<Branch>,
    pub commits: Vec<Commit>,
}

/// Commits affichés dans l'Aperçu.
const MAX_COMMITS: usize = 15;
/// Délai maximal d'un `fetch`.
const FETCH_TIMEOUT: Duration = Duration::from_secs(20);

/// `git` en lecture seule : sans verrou optionnel sur l'index.
fn read_git(root: &Path) -> Command {
    let mut cmd = git();
    cmd.arg("-C")
        .arg(root)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null());
    cmd
}

fn run(root: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let out = read_git(root)
        .args(args)
        .output()
        .map_err(|e| format!("git introuvable : {e}"))?;
    if !out.status.success() {
        return Err(last_line(&out.stderr));
    }
    Ok(out.stdout)
}

fn last_line(stderr: &[u8]) -> String {
    String::from_utf8_lossy(stderr)
        .lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("Erreur git")
        .to_string()
}

fn change_of(xy: &str) -> Change {
    if xy.contains('A') {
        Change::Added
    } else if xy.contains('D') {
        Change::Deleted
    } else {
        Change::Modified
    }
}

/// Lit `git status --porcelain=v2 --branch -z`.
pub fn parse_status(raw: &[u8]) -> (StatusHead, BTreeMap<String, Change>) {
    let text = String::from_utf8_lossy(raw);
    let mut fields = text.split('\0').filter(|f| !f.is_empty());
    let mut head = StatusHead::default();
    let mut changes = BTreeMap::new();
    while let Some(f) = fields.next() {
        if let Some(h) = f.strip_prefix("# ") {
            let (key, value) = h.split_once(' ').unwrap_or((h, ""));
            match key {
                "branch.oid" if value != "(initial)" => head.oid = Some(value.to_string()),
                "branch.head" if value != "(detached)" => head.branch = Some(value.to_string()),
                "branch.upstream" => head.upstream = Some(value.to_string()),
                "branch.ab" => {
                    for part in value.split(' ') {
                        if let Some(n) = part.strip_prefix('+') {
                            head.ahead = n.parse().unwrap_or(0);
                        } else if let Some(n) = part.strip_prefix('-') {
                            head.behind = n.parse().unwrap_or(0);
                        }
                    }
                }
                _ => {}
            }
            continue;
        }
        let kind = f.as_bytes()[0];
        match kind {
            b'1' => {
                let parts: Vec<&str> = f.splitn(9, ' ').collect();
                if parts.len() == 9 {
                    changes.insert(parts[8].to_string(), change_of(parts[1]));
                }
            }
            b'2' => {
                let parts: Vec<&str> = f.splitn(10, ' ').collect();
                // Le chemin d'origine suit dans son propre champ.
                fields.next();
                if parts.len() == 10 {
                    changes.insert(parts[9].to_string(), Change::Renamed);
                }
            }
            b'u' => {
                let parts: Vec<&str> = f.splitn(11, ' ').collect();
                if parts.len() == 11 {
                    changes.insert(parts[10].to_string(), Change::Conflict);
                }
            }
            b'?' => {
                changes.insert(f[2..].to_string(), Change::Untracked);
            }
            _ => {}
        }
    }
    (head, changes)
}

/// « ahead 1, behind 2 », « ahead 3 », « gone » ou vide.
fn parse_track(track: &str) -> (u32, u32) {
    let mut ahead = 0;
    let mut behind = 0;
    for part in track.split(", ") {
        if let Some(n) = part.strip_prefix("ahead ") {
            ahead = n.parse().unwrap_or(0);
        } else if let Some(n) = part.strip_prefix("behind ") {
            behind = n.parse().unwrap_or(0);
        }
    }
    (ahead, behind)
}

fn branches(root: &Path) -> Result<Vec<Branch>, String> {
    let raw = run(
        root,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:short)%00%(upstream:short)%00%(upstream:track,nobracket)%00%(HEAD)",
            "refs/heads",
        ],
    )?;
    let mut out: Vec<Branch> = String::from_utf8_lossy(&raw)
        .lines()
        .filter_map(|line| {
            let f: Vec<&str> = line.split('\0').collect();
            if f.len() != 4 {
                return None;
            }
            let (ahead, behind) = parse_track(f[2]);
            Some(Branch {
                name: f[0].to_string(),
                current: f[3] == "*",
                upstream: (!f[1].is_empty()).then(|| f[1].to_string()),
                ahead,
                behind,
            })
        })
        .collect();
    // Tri stable : la branche courante passe devant, l'ordre par date est gardé.
    out.sort_by_key(|b| !b.current);
    Ok(out)
}

fn commits(root: &Path) -> Result<Vec<Commit>, String> {
    let raw = run(
        root,
        &[
            "log",
            &format!("-n{MAX_COMMITS}"),
            "--format=%H%x00%h%x00%s%x00%an%x00%aI%x1e",
        ],
    )?;
    Ok(String::from_utf8_lossy(&raw)
        .split('\x1e')
        .filter_map(|rec| {
            let f: Vec<&str> = rec.trim_start_matches('\n').split('\0').collect();
            (f.len() == 5).then(|| Commit {
                hash: f[0].to_string(),
                short: f[1].to_string(),
                subject: f[2].to_string(),
                author: f[3].to_string(),
                date: f[4].trim().to_string(),
            })
        })
        .collect())
}

/// État Git du dossier, ou `None` s'il n'est pas dans un dépôt.
pub fn git_info(root: &Path) -> Result<Option<GitInfo>, String> {
    let inside = read_git(root)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output()
        .map_err(|e| format!("git introuvable : {e}"))?;
    if !inside.status.success() {
        return Ok(None);
    }
    let raw = run(
        root,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "-z",
            "--untracked-files=all",
        ],
    )?;
    let (head, changes) = parse_status(&raw);
    let commits = if head.oid.is_some() {
        commits(root)?
    } else {
        Vec::new()
    };
    let short = commits.first().map(|c| c.short.clone());
    Ok(Some(GitInfo {
        branch: head.branch,
        head: short,
        upstream: head.upstream,
        ahead: head.ahead,
        behind: head.behind,
        changes,
        branches: branches(root)?,
        commits,
    }))
}

/// `git fetch --prune`, sans invite d'identifiants, abandonné après `timeout`.
pub fn fetch(root: &Path, timeout: Duration) -> Result<(), String> {
    let mut child = git()
        .arg("-C")
        .arg(root)
        .args(["fetch", "--prune", "--quiet"])
        .env("GIT_ASKPASS", "")
        .env("SSH_ASKPASS", "")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("git introuvable : {e}"))?;
    let start = Instant::now();
    loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => {
                let mut err = Vec::new();
                if let Some(mut stderr) = child.stderr.take() {
                    let _ = stderr.read_to_end(&mut err);
                }
                return if status.success() {
                    Ok(())
                } else {
                    Err(last_line(&err))
                };
            }
            None if start.elapsed() >= timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("Délai dépassé".into());
            }
            None => std::thread::sleep(Duration::from_millis(100)),
        }
    }
}

fn io(message: String) -> VaultError {
    VaultError::new(VaultErrorCode::Io, message)
}

#[tauri::command]
pub async fn project_git(app: AppHandle, id: String) -> Result<Option<GitInfo>, VaultError> {
    let root = root(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || git_info(&root).map_err(io))
        .await
        .map_err(|e| io(e.to_string()))?
}

#[tauri::command]
pub async fn project_fetch(app: AppHandle, id: String) -> Result<(), VaultError> {
    let root = root(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || fetch(&root, FETCH_TIMEOUT).map_err(io))
        .await
        .map_err(|e| io(e.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn git(dir: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .args(args)
            .current_dir(dir)
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t")
            .output()
            .unwrap()
            .status
            .success();
        assert!(ok, "git {args:?}");
    }
    fn repo() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        git(d.path(), &["init", "-q", "-b", "main"]);
        d
    }
    fn commit(dir: &Path, file: &str, msg: &str) {
        fs::write(dir.join(file), msg).unwrap();
        git(dir, &["add", file]);
        git(dir, &["commit", "-q", "-m", msg]);
    }

    #[test]
    fn status_porcelain_v2() {
        let entries = [
            "# branch.oid 0123456789abcdef0123456789abcdef01234567",
            "# branch.head develop",
            "# branch.upstream origin/develop",
            "# branch.ab +2 -1",
            "1 .M N... 100644 100644 100644 aaa bbb a b.txt",
            "1 A. N... 000000 100644 100644 aaa bbb neuf.ts",
            "1 .D N... 100644 100644 000000 aaa bbb parti.ts",
            "2 R. N... 100644 100644 100644 aaa bbb R100 nouveau.rs",
            "ancien.rs",
            "u UU N... 100644 100644 100644 100644 aaa bbb ccc conflit.rs",
            "? é.md",
        ];
        let raw = entries.join("\0") + "\0";
        let (head, changes) = parse_status(raw.as_bytes());
        assert_eq!(
            head,
            StatusHead {
                branch: Some("develop".into()),
                oid: Some("0123456789abcdef0123456789abcdef01234567".into()),
                upstream: Some("origin/develop".into()),
                ahead: 2,
                behind: 1,
            }
        );
        let expected: BTreeMap<String, Change> = [
            ("a b.txt", Change::Modified),
            ("neuf.ts", Change::Added),
            ("parti.ts", Change::Deleted),
            ("nouveau.rs", Change::Renamed),
            ("conflit.rs", Change::Conflict),
            ("é.md", Change::Untracked),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect();
        assert_eq!(changes, expected);
    }
    #[test]
    fn head_detache() {
        let raw = "# branch.oid 0123456789abcdef\0# branch.head (detached)\0";
        let (head, _) = parse_status(raw.as_bytes());
        assert_eq!(head.branch, None);
        assert_eq!(head.oid.as_deref(), Some("0123456789abcdef"));
    }
    #[test]
    fn depot_sans_commit() {
        let d = repo();
        fs::write(d.path().join("a.txt"), "x").unwrap();
        let info = git_info(d.path()).unwrap().unwrap();
        assert_eq!(info.branch.as_deref(), Some("main"));
        assert_eq!(info.head, None);
        assert!(info.commits.is_empty());
        assert_eq!(info.changes.get("a.txt"), Some(&Change::Untracked));
    }
    #[test]
    fn pas_un_depot() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(git_info(d.path()).unwrap(), None);
    }
    #[test]
    fn branches_et_commits() {
        let d = repo();
        for m in ["un", "deux", "trois"] {
            commit(d.path(), "f.txt", m);
        }
        git(d.path(), &["branch", "feature/x"]);
        let info = git_info(d.path()).unwrap().unwrap();
        assert_eq!(info.commits.len(), 3);
        assert_eq!(info.commits[0].subject, "trois");
        assert_eq!(info.commits[0].author, "t");
        assert_eq!(info.commits[0].short.len(), 7);
        assert_eq!(info.head.as_deref(), Some(info.commits[0].short.as_str()));
        let names: Vec<_> = info
            .branches
            .iter()
            .map(|b| (b.name.as_str(), b.current))
            .collect();
        assert_eq!(names, [("main", true), ("feature/x", false)]);
        assert_eq!(info.branches[1].upstream, None);
        assert!(info.changes.is_empty());
    }
    #[test]
    fn avance_et_retard() {
        let origin = tempfile::tempdir().unwrap();
        git(origin.path(), &["init", "-q", "--bare", "-b", "main"]);
        let url = origin.path().to_str().unwrap();
        let a = tempfile::tempdir().unwrap();
        git(a.path(), &["clone", "-q", url, "."]);
        commit(a.path(), "f.txt", "base");
        git(a.path(), &["push", "-q", "-u", "origin", "main"]);
        let b = tempfile::tempdir().unwrap();
        git(b.path(), &["clone", "-q", url, "."]);
        commit(a.path(), "g.txt", "distant");
        git(a.path(), &["push", "-q"]);
        commit(b.path(), "h.txt", "local");
        fetch(b.path(), Duration::from_secs(20)).unwrap();
        let info = git_info(b.path()).unwrap().unwrap();
        assert_eq!(info.upstream.as_deref(), Some("origin/main"));
        assert_eq!((info.ahead, info.behind), (1, 1));
        assert_eq!((info.branches[0].ahead, info.branches[0].behind), (1, 1));
        assert_eq!(info.branches[0].upstream.as_deref(), Some("origin/main"));
    }
    #[test]
    fn fetch_remote_injoignable() {
        let d = repo();
        commit(d.path(), "f.txt", "x");
        git(
            d.path(),
            &["remote", "add", "origin", "/nexiste/pas/du/tout"],
        );
        let start = Instant::now();
        let err = fetch(d.path(), Duration::from_secs(20)).unwrap_err();
        assert!(!err.is_empty());
        assert!(start.elapsed() < Duration::from_secs(20));
    }
    #[test]
    fn limite_de_commits() {
        let d = repo();
        for i in 0..20 {
            commit(d.path(), "f.txt", &format!("c{i}"));
        }
        assert_eq!(git_info(d.path()).unwrap().unwrap().commits.len(), 15);
    }
}
