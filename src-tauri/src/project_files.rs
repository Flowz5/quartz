//! Fichiers d'un projet : explorateur (`.gitignore` respecté), liste complète pour `Ctrl+P`,
//! lecture et écriture sûres. La racine vient des réglages de la machine (id du projet).

use std::path::{Path, PathBuf};

use ignore::WalkBuilder;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use crate::settings;
use crate::textfile::{TextContent, read_path, stat_hash, write_path};
use crate::vault::error::{VaultError, VaultErrorCode};
use crate::vault::paths::{Hidden, resolve_in};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub dir: bool,
}

/// Dossiers jamais affichés, même sans `.gitignore`.
const ALWAYS_HIDDEN: [&str; 2] = [".git", "node_modules"];
/// Au-delà, l'éditeur refuse le fichier.
const MAX_READ: u64 = 2_097_152;
/// Fichiers listés au plus pour `Ctrl+P`.
const MAX_FILES: usize = 50_000;

fn walker(start: &Path, depth: Option<usize>) -> ignore::Walk {
    WalkBuilder::new(start)
        .max_depth(depth)
        .hidden(false)
        .parents(true)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .require_git(false)
        .follow_links(false)
        .filter_entry(|e| {
            e.depth() == 0 || !ALWAYS_HIDDEN.contains(&e.file_name().to_string_lossy().as_ref())
        })
        .build()
}

fn relative(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    Some(
        rel.components()
            .map(|c| c.as_os_str().to_string_lossy())
            .collect::<Vec<_>>()
            .join("/"),
    )
}

/// Contenu d'un dossier du projet (`""` pour la racine) : dossiers d'abord, puis fichiers,
/// par nom sans casse. Les liens symboliques sont listés comme des fichiers, jamais suivis.
pub fn list_dir(root: &Path, dir: &str) -> Result<Vec<DirEntry>, VaultError> {
    let start = if dir.is_empty() {
        root.to_path_buf()
    } else {
        resolve_in(root, dir, Hidden::AllowExceptGit)?
    };
    if !start.is_dir() {
        return Err(VaultError::new(
            VaultErrorCode::NotFound,
            "Dossier introuvable",
        ));
    }
    let mut out = Vec::new();
    for entry in walker(&start, Some(1)) {
        let Ok(entry) = entry else { continue };
        if entry.depth() == 0 {
            continue;
        }
        let Some(path) = relative(root, entry.path()) else {
            continue;
        };
        out.push(DirEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            path,
            dir: entry.file_type().is_some_and(|t| t.is_dir()),
        });
    }
    out.sort_by(|a, b| {
        b.dir
            .cmp(&a.dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(out)
}

/// Tous les fichiers du projet (chemins relatifs), au plus `limit` ; `true` si la liste est
/// tronquée.
pub fn list_files(root: &Path, limit: usize) -> (Vec<String>, bool) {
    let mut out = Vec::new();
    for entry in walker(root, None) {
        let Ok(entry) = entry else { continue };
        if !entry.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        if out.len() == limit {
            return (out, true);
        }
        if let Some(path) = relative(root, entry.path()) {
            out.push(path);
        }
    }
    (out, false)
}

pub(crate) fn root(app: &AppHandle, id: &str) -> Result<PathBuf, VaultError> {
    settings::current(app)
        .project_paths
        .get(id)
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .ok_or_else(|| {
            VaultError::new(
                VaultErrorCode::VaultMissing,
                "Projet introuvable sur cette machine",
            )
        })
}

fn file(app: &AppHandle, id: &str, path: &str) -> Result<PathBuf, VaultError> {
    resolve_in(&root(app, id)?, path, Hidden::AllowExceptGit)
}

fn blocking(e: impl std::fmt::Display) -> VaultError {
    VaultError::new(VaultErrorCode::Io, e.to_string())
}

#[derive(Serialize)]
pub struct FileList {
    files: Vec<String>,
    truncated: bool,
}

#[tauri::command]
pub async fn project_list_dir(
    app: AppHandle,
    id: String,
    dir: String,
) -> Result<Vec<DirEntry>, VaultError> {
    let root = root(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || list_dir(&root, &dir))
        .await
        .map_err(blocking)?
}

#[tauri::command]
pub async fn project_files(app: AppHandle, id: String) -> Result<FileList, VaultError> {
    let root = root(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (files, truncated) = list_files(&root, MAX_FILES);
        FileList { files, truncated }
    })
    .await
    .map_err(blocking)
}

#[tauri::command]
pub async fn project_read(
    app: AppHandle,
    id: String,
    path: String,
) -> Result<TextContent, VaultError> {
    let p = file(&app, &id, &path)?;
    tauri::async_runtime::spawn_blocking(move || read_path(&p, Some(MAX_READ)))
        .await
        .map_err(blocking)?
}

#[tauri::command]
pub async fn project_write(
    app: AppHandle,
    id: String,
    path: String,
    text: String,
    expected_hash: Option<String>,
    crlf: bool,
    bom: bool,
) -> Result<String, VaultError> {
    let p = file(&app, &id, &path)?;
    tauri::async_runtime::spawn_blocking(move || {
        write_path(&p, &text, expected_hash.as_deref(), crlf, bom)
    })
    .await
    .map_err(blocking)?
}

/// Empreinte de chaque fichier (`None` s'il n'existe plus).
#[tauri::command]
pub async fn project_stat(
    app: AppHandle,
    id: String,
    paths: Vec<String>,
) -> Result<Vec<Option<String>>, VaultError> {
    let root = root(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || {
        paths
            .iter()
            .map(|p| stat_hash(&resolve_in(&root, p, Hidden::AllowExceptGit)?))
            .collect()
    })
    .await
    .map_err(blocking)?
}

/// Ouvre un fichier du projet avec l'application du système.
#[tauri::command]
pub fn project_open_file(app: AppHandle, id: String, path: String) -> Result<(), VaultError> {
    let p = file(&app, &id, &path)?;
    if !p.exists() {
        return Err(VaultError::new(
            VaultErrorCode::NotFound,
            "Fichier introuvable",
        ));
    }
    app.opener()
        .open_path(p.to_string_lossy(), None::<&str>)
        .map_err(|e| VaultError::new(VaultErrorCode::Io, format!("Ouverture impossible : {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn put(root: &Path, rel: &str) {
        let p = root.join(rel);
        if rel.ends_with('/') {
            fs::create_dir_all(p).unwrap();
        } else {
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, "x").unwrap();
        }
    }
    fn names(v: &[DirEntry]) -> Vec<&str> {
        v.iter().map(|e| e.name.as_str()).collect()
    }

    #[test]
    fn tri_dossiers_dabord() {
        let d = tempfile::tempdir().unwrap();
        for f in ["b.txt", "A/", "a.txt", "c/"] {
            put(d.path(), f);
        }
        let l = list_dir(d.path(), "").unwrap();
        assert_eq!(names(&l), ["A", "c", "a.txt", "b.txt"]);
        assert_eq!(
            l[0],
            DirEntry {
                name: "A".into(),
                path: "A".into(),
                dir: true
            }
        );
    }
    #[test]
    fn chemins_relatifs_dans_un_sous_dossier() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "src/app/main.ts");
        let l = list_dir(d.path(), "src").unwrap();
        assert_eq!(
            l,
            [DirEntry {
                name: "app".into(),
                path: "src/app".into(),
                dir: true
            }]
        );
    }
    #[test]
    fn gitignore_du_dossier_parent() {
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join(".gitignore"), "*.log\ntarget/\n").unwrap();
        for f in ["src/x.log", "src/a.rs", "target/debug/q"] {
            put(d.path(), f);
        }
        assert_eq!(names(&list_dir(d.path(), "src").unwrap()), ["a.rs"]);
        assert_eq!(
            names(&list_dir(d.path(), "").unwrap()),
            ["src", ".gitignore"]
        );
    }
    #[test]
    fn caches_affiches_git_et_node_modules_masques() {
        let d = tempfile::tempdir().unwrap();
        for f in [
            ".github/ci.yml",
            ".env.example",
            ".git/HEAD",
            "node_modules/x/i.js",
        ] {
            put(d.path(), f);
        }
        assert_eq!(
            names(&list_dir(d.path(), "").unwrap()),
            [".github", ".env.example"]
        );
    }
    #[test]
    fn dossier_hors_projet_refuse() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(
            list_dir(d.path(), "../").unwrap_err().code,
            VaultErrorCode::InvalidPath
        );
        assert_eq!(
            list_dir(d.path(), ".git").unwrap_err().code,
            VaultErrorCode::InvalidPath
        );
    }
    #[test]
    fn liste_complete_et_limite() {
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join(".gitignore"), "dist/\n").unwrap();
        for f in [
            "a.ts",
            "src/b.ts",
            "src/c/d.ts",
            "dist/e.js",
            "node_modules/f.js",
            ".git/HEAD",
        ] {
            put(d.path(), f);
        }
        let (mut files, truncated) = list_files(d.path(), 50_000);
        files.sort();
        assert_eq!(files, [".gitignore", "a.ts", "src/b.ts", "src/c/d.ts"]);
        assert!(!truncated);
        let (files, truncated) = list_files(d.path(), 2);
        assert_eq!((files.len(), truncated), (2, true));
    }
}
