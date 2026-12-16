//! Navigateur : décisions pures (testées sans page web).

use std::path::{Path, PathBuf};

#[derive(Debug, PartialEq, Eq)]
pub enum CrashAction {
    ReloadWithoutMedia,
    ShowError,
}

/// Que faire quand le processus de la page plante. Le média coupé, on ne relance plus de
/// lui-même : pas de plantage en boucle.
pub fn on_crash(media_enabled: bool) -> CrashAction {
    if media_enabled {
        CrashAction::ReloadWithoutMedia
    } else {
        CrashAction::ShowError
    }
}

/// Chemin libre pour un téléchargement : nom réduit à son dernier composant (jamais hors de
/// `dir`), puis « nom (1).ext », « nom (2).ext »… plutôt que d'écraser.
pub fn download_path(dir: &Path, name: &str, exists: impl Fn(&Path) -> bool) -> PathBuf {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("").trim();
    let base = if base.is_empty() || base == "." || base == ".." {
        "telechargement"
    } else {
        base
    };
    let first = dir.join(base);
    if !exists(&first) {
        return first;
    }
    let (stem, ext) = match base.rfind('.') {
        Some(i) if i > 0 => (&base[..i], &base[i..]),
        _ => (base, ""),
    };
    (1..)
        .map(|n| dir.join(format!("{stem} ({n}){ext}")))
        .find(|p| !exists(p))
        .expect("suite infinie")
}

/// Raccourcis que le script injecté renvoie à Quartz par une navigation vers `quartz-key:<nom>`.
pub const KEYS: [&str; 7] = [
    "palette", "hide", "address", "back", "forward", "reload", "external",
];

pub fn relayed_key(url: &str) -> Option<&str> {
    let name = url.strip_prefix("quartz-key:")?;
    KEYS.contains(&name).then_some(name)
}

/// Script injecté dans chaque page : les raccourcis de Quartz lui reviennent même quand la
/// page a le focus. La page n'obtient aucun accès à Quartz : au pire elle simule un raccourci.
pub const KEY_SCRIPT: &str = r#"(() => {
  if (window.top !== window) return;
  addEventListener("keydown", (e) => {
    const k = e.key;
    let name = null;
    if (e.ctrlKey && !e.shiftKey && !e.altKey && (k === "k" || k === "K")) name = "palette";
    else if (k === "Escape" && !e.ctrlKey && !e.altKey) name = "hide";
    else if (e.ctrlKey && !e.shiftKey && !e.altKey && (k === "l" || k === "L")) name = "address";
    else if (e.altKey && !e.ctrlKey && k === "ArrowLeft") name = "back";
    else if (e.altKey && !e.ctrlKey && k === "ArrowRight") name = "forward";
    else if (k === "F5" || (e.ctrlKey && !e.shiftKey && !e.altKey && (k === "r" || k === "R"))) name = "reload";
    else if (e.ctrlKey && e.shiftKey && !e.altKey && (k === "o" || k === "O")) name = "external";
    if (!name) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = "quartz-key:" + name;
  }, true);
})();"#;

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn plantage_media_actif_recharge() {
        assert_eq!(on_crash(true), CrashAction::ReloadWithoutMedia);
        assert_eq!(on_crash(false), CrashAction::ShowError);
    }

    fn path(existing: &[&str], name: &str) -> PathBuf {
        let set: HashSet<PathBuf> = existing.iter().map(|n| Path::new("/dl").join(n)).collect();
        download_path(Path::new("/dl"), name, |p| set.contains(p))
    }

    #[test]
    fn telechargement_libre() {
        assert_eq!(path(&[], "rapport.pdf"), Path::new("/dl/rapport.pdf"));
    }

    #[test]
    fn telechargement_deja_present() {
        assert_eq!(
            path(&["rapport.pdf", "rapport (1).pdf"], "rapport.pdf"),
            Path::new("/dl/rapport (2).pdf")
        );
        assert_eq!(path(&["notes"], "notes"), Path::new("/dl/notes (1)"));
    }

    #[test]
    fn telechargement_nom_dangereux() {
        assert_eq!(path(&[], "../../x.sh"), Path::new("/dl/x.sh"));
        assert_eq!(path(&[], ""), Path::new("/dl/telechargement"));
        assert_eq!(path(&[], ".."), Path::new("/dl/telechargement"));
    }

    #[test]
    fn raccourci_relaye() {
        assert_eq!(relayed_key("quartz-key:palette"), Some("palette"));
        assert_eq!(relayed_key("quartz-key:external"), Some("external"));
        assert_eq!(relayed_key("quartz-key:rm"), None);
        assert_eq!(relayed_key("https://x"), None);
    }
}
