use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

pub const CHANGED_EVENT: &str = "vault-changed";

#[derive(Clone, Serialize)]
struct Changed {
    paths: Vec<String>,
}

/// Surveillance en cours : racine surveillée et surveillant (arrêté en le relâchant).
#[derive(Default)]
pub struct VaultWatch(Mutex<Option<(PathBuf, Debouncer<RecommendedWatcher, RecommendedCache>)>>);

/// Chemins relatifs (avec `/`) sous la racine, dédupliqués, sans entrée cachée (ce qui écarte
/// `.obsidian` et les temporaires d'écriture de Quartz).
pub fn relative_changes(root: &Path, abs: &[PathBuf]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for p in abs {
        let Ok(rel) = p.strip_prefix(root) else {
            continue;
        };
        let parts: Vec<String> = rel
            .components()
            .filter_map(|c| match c {
                Component::Normal(s) => Some(s.to_string_lossy().into_owned()),
                _ => None,
            })
            .collect();
        if parts.is_empty() || parts.iter().any(|s| s.starts_with('.')) {
            continue;
        }
        let joined = parts.join("/");
        if !out.contains(&joined) {
            out.push(joined);
        }
    }
    out
}

/// Surveille `root` si ce n'est pas déjà le cas (racine changée, ou première fois).
pub fn ensure(app: &AppHandle, root: &Path) {
    let Some(state) = app.try_state::<VaultWatch>() else {
        return;
    };
    let Ok(mut guard) = state.0.lock() else {
        return;
    };
    if guard.as_ref().is_some_and(|(r, _)| r == root) {
        return;
    }
    *guard = None;
    let handle = app.clone();
    let watched = root.to_path_buf();
    let debouncer = new_debouncer(
        Duration::from_millis(200),
        None,
        move |res: DebounceEventResult| {
            let paths = match res {
                Ok(events) => {
                    let abs: Vec<PathBuf> = events.iter().flat_map(|e| e.paths.clone()).collect();
                    let rel = relative_changes(&watched, &abs);
                    if rel.is_empty() {
                        return;
                    }
                    rel
                }
                // Erreur de surveillance (clé retirée…) : le front relit tout.
                Err(_) => Vec::new(),
            };
            if let Err(e) = handle.emit(CHANGED_EVENT, Changed { paths }) {
                eprintln!("Événement vault-changed non émis : {e}");
            }
        },
    );
    match debouncer {
        Ok(mut d) => match d.watch(root, RecursiveMode::Recursive) {
            Ok(()) => *guard = Some((root.to_path_buf(), d)),
            Err(e) => eprintln!("Surveillance de la vault impossible : {e}"),
        },
        Err(e) => eprintln!("Surveillance de la vault impossible : {e}"),
    }
}

/// Arrête la surveillance (vault introuvable) pour la relancer quand elle réapparaît.
pub fn stop(app: &AppHandle) {
    if let Some(state) = app.try_state::<VaultWatch>()
        && let Ok(mut guard) = state.0.lock()
    {
        *guard = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn changements_relatifs_filtres_et_dedupliques() {
        let root = Path::new("/v");
        let abs = [
            "/v/Cours/A.md",
            "/v/Cours/A.md",
            "/v/.obsidian/workspace.json",
            "/v/Cours/.A.md.quartz-tmp",
            "/ailleurs/x.md",
            "/v/B.md",
        ]
        .map(PathBuf::from);
        assert_eq!(
            relative_changes(root, &abs),
            vec!["Cours/A.md".to_string(), "B.md".to_string()]
        );
    }
}
