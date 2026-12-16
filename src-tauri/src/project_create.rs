//! Étapes locales de la création d'un projet : dossier, dépôt Git initial, `origin`, branches.
//! Chaque étape peut être relancée sans dégât (reprise après un échec).

use std::fs;
use std::path::Path;
use std::process::Command;

use crate::projects::git;

/// Fabrique de commandes `git` (le `git` du système, ou un `git` à l'identité fixée en test).
type Git<'a> = &'a dyn Fn() -> Command;

const FIRST_COMMIT: &str = "chore: Initialisation du projet";

fn last_line(stderr: &[u8]) -> String {
    String::from_utf8_lossy(stderr)
        .lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("Erreur git")
        .to_string()
}

/// Lance `git -C path args…` ; erreur = dernière ligne de stderr.
fn run(git: Git, path: &Path, args: &[&str]) -> Result<String, String> {
    let out = git()
        .arg("-C")
        .arg(path)
        .args(args)
        .stdin(std::process::Stdio::null())
        .output()
        .map_err(|e| format!("git introuvable : {e}"))?;
    if !out.status.success() {
        return Err(last_line(&out.stderr));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Vrai si la commande réussit (sans message).
fn ok(git: Git, path: &Path, args: &[&str]) -> bool {
    run(git, path, args).is_ok()
}

/// Crée le dossier du projet ; refuse s'il existe déjà (le parent doit exister).
pub fn make_dir(path: &Path) -> Result<(), String> {
    match fs::create_dir(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
            Err("Ce dossier existe déjà".into())
        }
        Err(e) => Err(format!("Création du dossier impossible : {e}")),
    }
}

/// `git init -b main`, `README.md`, `.gitignore` et premier commit ; rien si un commit existe déjà.
pub fn init_repo(git: Git, path: &Path, readme: &str, gitignore: &str) -> Result<(), String> {
    if ok(git, path, &["rev-parse", "--verify", "-q", "HEAD"]) {
        return Ok(());
    }
    run(git, path, &["init", "-q", "-b", "main"])?;
    let write = |name: &str, text: &str| {
        fs::write(path.join(name), text).map_err(|e| format!("Écriture de {name} impossible : {e}"))
    };
    write("README.md", readme)?;
    write(".gitignore", gitignore)?;
    run(git, path, &["add", "-A"])?;
    run(git, path, &["commit", "-q", "-m", FIRST_COMMIT])?;
    Ok(())
}

/// Pose `origin` (ou corrige son URL s'il existe déjà).
pub fn set_origin(git: Git, path: &Path, url: &str) -> Result<(), String> {
    if ok(git, path, &["remote", "get-url", "origin"]) {
        run(git, path, &["remote", "set-url", "origin", url])?;
    } else {
        run(git, path, &["remote", "add", "origin", url])?;
    }
    Ok(())
}

/// Envoie `main`, crée (ou reprend) `develop`, l'envoie et reste dessus.
pub fn push_branches(git: Git, path: &Path) -> Result<(), String> {
    run(git, path, &["push", "-q", "-u", "origin", "main"])?;
    if ok(
        git,
        path,
        &["rev-parse", "--verify", "-q", "refs/heads/develop"],
    ) {
        run(git, path, &["switch", "-q", "develop"])?;
    } else {
        run(git, path, &["switch", "-q", "-c", "develop"])?;
    }
    run(git, path, &["push", "-q", "-u", "origin", "develop"])?;
    Ok(())
}

async fn blocking(f: impl FnOnce() -> Result<(), String> + Send + 'static) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn create_dir(path: String) -> Result<(), String> {
    blocking(move || make_dir(Path::new(&path))).await
}

#[tauri::command]
pub async fn create_init(path: String, readme: String, gitignore: String) -> Result<(), String> {
    blocking(move || init_repo(&git, Path::new(&path), &readme, &gitignore)).await
}

#[tauri::command]
pub async fn create_origin(path: String, url: String) -> Result<(), String> {
    blocking(move || set_origin(&git, Path::new(&path), &url)).await
}

#[tauri::command]
pub async fn create_push(path: String) -> Result<(), String> {
    blocking(move || push_branches(&git, Path::new(&path))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_git() -> Command {
        let mut cmd = git();
        cmd.env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t");
        cmd
    }
    fn out(dir: &Path, args: &[&str]) -> String {
        let o = test_git().arg("-C").arg(dir).args(args).output().unwrap();
        assert!(o.status.success(), "git {args:?}");
        String::from_utf8_lossy(&o.stdout).trim().to_string()
    }
    fn new_repo() -> (tempfile::TempDir, std::path::PathBuf) {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("projet");
        make_dir(&p).unwrap();
        init_repo(&test_git, &p, "# projet\n", "target/\n").unwrap();
        (d, p)
    }

    #[test]
    fn dossier_existant_refuse() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(make_dir(d.path()).unwrap_err(), "Ce dossier existe déjà");
        assert!(make_dir(&d.path().join("a/b")).is_err());
    }
    #[test]
    fn init_complet() {
        let (_d, p) = new_repo();
        assert_eq!(out(&p, &["branch", "--show-current"]), "main");
        assert_eq!(
            out(&p, &["log", "--format=%s"]),
            "chore: Initialisation du projet"
        );
        assert_eq!(
            fs::read_to_string(p.join("README.md")).unwrap(),
            "# projet\n"
        );
        assert_eq!(
            fs::read_to_string(p.join(".gitignore")).unwrap(),
            "target/\n"
        );
        assert_eq!(out(&p, &["status", "--porcelain"]), "");
    }
    #[test]
    fn init_relance_sans_effet() {
        let (_d, p) = new_repo();
        init_repo(&test_git, &p, "# autre\n", "").unwrap();
        assert_eq!(out(&p, &["rev-list", "--count", "HEAD"]), "1");
        assert_eq!(
            fs::read_to_string(p.join("README.md")).unwrap(),
            "# projet\n"
        );
    }
    #[test]
    fn origin_pose_puis_corrige() {
        let (_d, p) = new_repo();
        set_origin(&test_git, &p, "/a").unwrap();
        set_origin(&test_git, &p, "/b").unwrap();
        assert_eq!(out(&p, &["remote", "get-url", "origin"]), "/b");
    }
    #[test]
    fn branches_poussees_et_develop_courante() {
        let (d, p) = new_repo();
        let bare = d.path().join("nu.git");
        out(
            d.path(),
            &["init", "-q", "--bare", "-b", "main", bare.to_str().unwrap()],
        );
        set_origin(&test_git, &p, bare.to_str().unwrap()).unwrap();
        push_branches(&test_git, &p).unwrap();
        let heads = out(
            &bare,
            &["for-each-ref", "--format=%(refname:short)", "refs/heads"],
        );
        assert_eq!(heads.lines().collect::<Vec<_>>(), ["develop", "main"]);
        assert_eq!(out(&p, &["branch", "--show-current"]), "develop");
        assert_eq!(
            out(&p, &["rev-parse", "--abbrev-ref", "@{upstream}"]),
            "origin/develop"
        );
        // Reprise : relancer l'envoi ne fait pas échouer.
        push_branches(&test_git, &p).unwrap();
    }
    #[test]
    fn envoi_impossible() {
        let (_d, p) = new_repo();
        set_origin(&test_git, &p, "/nexiste/pas/du/tout").unwrap();
        assert!(!push_branches(&test_git, &p).unwrap_err().is_empty());
    }
}
