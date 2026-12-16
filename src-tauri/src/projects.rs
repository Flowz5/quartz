//! Dossiers de projets : parcours à la recherche de dépôts Git, lecture de `origin`, clonage.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

/// Profondeur du parcours : `dir/x` et `dir/x/y`.
const DEPTH: usize = 2;

/// Dossier ignoré par le parcours : caché, ou dépendances.
fn skipped(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        // `file_type` ne suit pas les liens symboliques : un lien n'est jamais un dossier ici.
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        if skipped(&entry.file_name().to_string_lossy()) {
            continue;
        }
        let path = entry.path();
        if path.join(".git").exists() {
            out.push(path);
        } else if depth < DEPTH {
            walk(&path, depth + 1, out);
        }
    }
}

/// Dépôts Git sous `dir`, sur deux niveaux, sans descendre dans un dépôt.
pub fn find_repos(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    walk(dir, 1, &mut out);
    out
}

/// `git` du système, sans fenêtre de console sous Windows.
pub(crate) fn git() -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new("git");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd
}

/// URL de `origin`, ou `None` (pas de dépôt, pas d'`origin`, git absent).
pub fn remote_of(dir: &Path) -> Option<String> {
    let out = git()
        .arg("-C")
        .arg(dir)
        .args(["remote", "get-url", "origin"])
        .output()
        .ok()?;
    let url = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !url.is_empty()).then_some(url)
}

/// Clone `url` dans `dest`, qui ne doit pas exister. En cas d'échec, le dossier créé par le
/// clonage est supprimé et l'erreur est la dernière ligne affichée par git.
pub fn clone_into(url: &str, dest: &Path) -> Result<(), String> {
    if dest.exists() {
        return Err(format!("Le dossier {} existe déjà", dest.display()));
    }
    let out = git()
        .args(["clone", "--quiet", "--", url])
        .arg(dest)
        .output()
        .map_err(|_| "git introuvable".to_string())?;
    if out.status.success() {
        return Ok(());
    }
    if dest.exists() {
        let _ = std::fs::remove_dir_all(dest);
    }
    let stderr = String::from_utf8_lossy(&out.stderr);
    Err(stderr
        .lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("Clonage impossible")
        .to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedRepo {
    pub path: String,
    pub remote: Option<String>,
}

fn blocking_error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
pub async fn projects_scan(dir: String) -> Result<Vec<ScannedRepo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        find_repos(Path::new(&dir))
            .into_iter()
            .map(|p| ScannedRepo {
                remote: remote_of(&p),
                path: p.to_string_lossy().into_owned(),
            })
            .collect()
    })
    .await
    .map_err(blocking_error)
}

#[tauri::command]
pub async fn projects_remote(path: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = Path::new(&path);
        if !dir.is_dir() {
            return Err("Dossier introuvable".to_string());
        }
        Ok(remote_of(dir))
    })
    .await
    .map_err(blocking_error)?
}

#[tauri::command]
pub fn projects_check(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|p| Path::new(p).is_dir()).collect()
}

#[tauri::command]
pub async fn projects_clone(url: String, dest: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || clone_into(&url, Path::new(&dest)))
        .await
        .map_err(blocking_error)?
}

/// Ouvre le dossier dans le gestionnaire de fichiers.
#[tauri::command]
pub fn projects_open_dir(app: AppHandle, path: String) -> Result<(), String> {
    if !Path::new(&path).is_dir() {
        return Err("Dossier introuvable".to_string());
    }
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| format!("Ouverture impossible : {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    struct Tmp(PathBuf);
    impl Tmp {
        fn new() -> Self {
            let n: u64 = rand::random();
            let p = std::env::temp_dir().join(format!("quartz-projects-{n}"));
            fs::create_dir_all(&p).unwrap();
            Tmp(p)
        }
        fn repo(&self, rel: &str) -> PathBuf {
            let p = self.0.join(rel);
            fs::create_dir_all(p.join(".git")).unwrap();
            p
        }
    }
    impl Drop for Tmp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn sorted(mut v: Vec<PathBuf>) -> Vec<PathBuf> {
        v.sort();
        v
    }

    fn git(dir: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .args(args)
            .current_dir(dir)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t")
            .status()
            .unwrap()
            .success();
        assert!(ok, "git {args:?}");
    }

    #[test]
    fn deux_niveaux_seulement() {
        let t = Tmp::new();
        let a = t.repo("a");
        let bc = t.repo("b/c");
        t.repo("d/e/f");
        assert_eq!(sorted(find_repos(&t.0)), vec![a, bc]);
    }
    #[test]
    fn ignore_caches_et_node_modules() {
        let t = Tmp::new();
        t.repo(".cache/x");
        t.repo("node_modules/y");
        t.repo("b/node_modules");
        assert!(find_repos(&t.0).is_empty());
    }
    #[test]
    fn pas_de_descente_dans_un_depot() {
        let t = Tmp::new();
        let a = t.repo("a");
        t.repo("a/sous");
        assert_eq!(find_repos(&t.0), vec![a]);
    }
    #[cfg(unix)]
    #[test]
    fn liens_symboliques_ignores() {
        let t = Tmp::new();
        let cible = Tmp::new();
        cible.repo("r");
        std::os::unix::fs::symlink(cible.0.join("r"), t.0.join("lien")).unwrap();
        std::os::unix::fs::symlink(&cible.0, t.0.join("lien-dossier")).unwrap();
        assert!(find_repos(&t.0).is_empty());
    }
    #[test]
    fn dossier_absent_rien() {
        assert!(find_repos(Path::new("/nexiste/pas/quartz")).is_empty());
    }
    #[test]
    fn clone_refuse_destination_existante() {
        let t = Tmp::new();
        let dest = t.0.join("q");
        fs::create_dir_all(&dest).unwrap();
        fs::write(dest.join("garde.txt"), "x").unwrap();
        assert!(clone_into("https://example.invalid/r.git", &dest).is_err());
        assert!(dest.join("garde.txt").exists());
    }
    #[test]
    fn clone_rate_nettoie() {
        let t = Tmp::new();
        let dest = t.0.join("q");
        let err = clone_into(t.0.join("absent").to_str().unwrap(), &dest).unwrap_err();
        assert!(!err.trim().is_empty());
        assert!(!dest.exists());
    }
    #[test]
    fn clone_local_reussi() {
        let t = Tmp::new();
        let src = t.0.join("src");
        fs::create_dir_all(&src).unwrap();
        git(&src, &["init", "-q", "-b", "main"]);
        fs::write(src.join("a.txt"), "a").unwrap();
        git(&src, &["add", "."]);
        git(&src, &["commit", "-q", "-m", "init"]);
        let dest = t.0.join("dest");
        clone_into(src.to_str().unwrap(), &dest).unwrap();
        assert!(dest.join(".git").exists());
        assert_eq!(remote_of(&dest).as_deref(), src.to_str());
    }
}
