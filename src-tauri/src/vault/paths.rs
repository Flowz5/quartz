use std::path::{Component, Path, PathBuf};

use super::error::{VaultError, VaultErrorCode};

/// Racine de la vault réglée dans les Paramètres. Elle doit exister, être un dossier et
/// contenir `.obsidian` : un point de montage vide (clé débranchée) n'est jamais une vault.
pub fn vault_root(setting: Option<&str>) -> Result<PathBuf, VaultError> {
    let missing = |p: &str| {
        VaultError::new(
            VaultErrorCode::VaultMissing,
            format!("Vault introuvable : {p}"),
        )
    };
    let Some(p) = setting else {
        return Err(VaultError::new(
            VaultErrorCode::VaultMissing,
            "Aucune vault choisie",
        ));
    };
    let root = PathBuf::from(p);
    if root.is_dir() && root.join(".obsidian").is_dir() {
        Ok(root)
    } else {
        Err(missing(p))
    }
}

fn invalid(rel: &str) -> VaultError {
    VaultError::new(
        VaultErrorCode::InvalidPath,
        format!("Chemin refusé : {rel}"),
    )
}

/// Fichiers cachés : refusés (vault) ou permis sauf `.git` (projets).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Hidden {
    Refuse,
    AllowExceptGit,
}

/// Chemin absolu d'un chemin relatif à la vault (séparateur `/`). Refuse ce qui pourrait
/// sortir de la vault ou viser un fichier caché (`.obsidian`, temporaires…).
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, VaultError> {
    resolve_in(root, rel, Hidden::Refuse)
}

/// Comme `resolve`, avec le choix des fichiers cachés. `.`, `..` et `.git` sont toujours refusés.
pub fn resolve_in(root: &Path, rel: &str, hidden: Hidden) -> Result<PathBuf, VaultError> {
    if rel.is_empty() || rel.contains('\\') || rel.starts_with('/') {
        return Err(invalid(rel));
    }
    for part in rel.split('/') {
        let refused = match hidden {
            Hidden::Refuse => part.starts_with('.'),
            Hidden::AllowExceptGit => part == "." || part == ".." || part == ".git",
        };
        if part.is_empty() || refused {
            return Err(invalid(rel));
        }
    }
    let path = root.join(rel);
    if !Path::new(rel)
        .components()
        .all(|c| matches!(c, Component::Normal(_)))
    {
        return Err(invalid(rel));
    }
    // Liens symboliques : le plus proche ancêtre existant doit rester dans la vault.
    let canon_root = root.canonicalize().map_err(|_| invalid(rel))?;
    let mut existing = path.as_path();
    while !existing.exists() {
        existing = existing.parent().ok_or_else(|| invalid(rel))?;
    }
    let canon = existing.canonicalize().map_err(|_| invalid(rel))?;
    if !canon.starts_with(&canon_root) {
        return Err(invalid(rel));
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caches_permis_sauf_git() {
        let d = tempfile::tempdir().unwrap();
        assert!(resolve_in(d.path(), ".github/workflows/ci.yml", Hidden::AllowExceptGit).is_ok());
        assert!(resolve_in(d.path(), ".gitignore", Hidden::AllowExceptGit).is_ok());
        assert!(resolve_in(d.path(), "src/.env.example", Hidden::AllowExceptGit).is_ok());
        for bad in [
            ".git/config",
            "a/.git/HEAD",
            ".git",
            "../x",
            "/etc/passwd",
            "a/../../x",
            "",
            "a//b",
            "./a",
        ] {
            assert_eq!(
                resolve_in(d.path(), bad, Hidden::AllowExceptGit)
                    .unwrap_err()
                    .code,
                VaultErrorCode::InvalidPath,
                "{bad}"
            );
        }
    }
    #[test]
    fn vault_refuse_toujours_les_caches() {
        let d = tempfile::tempdir().unwrap();
        assert!(resolve_in(d.path(), ".gitignore", Hidden::Refuse).is_err());
    }
    #[cfg(unix)]
    #[test]
    fn lien_sortant_refuse_dans_un_projet() {
        let d = tempfile::tempdir().unwrap();
        let dehors = tempfile::tempdir().unwrap();
        std::fs::write(dehors.path().join("f"), "x").unwrap();
        std::os::unix::fs::symlink(dehors.path(), d.path().join("out")).unwrap();
        assert_eq!(
            resolve_in(d.path(), "out/f", Hidden::AllowExceptGit)
                .unwrap_err()
                .code,
            VaultErrorCode::InvalidPath
        );
    }
    use crate::vault::error::{VaultError, VaultErrorCode};

    fn vault() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join(".obsidian")).unwrap();
        d
    }

    #[test]
    fn racine_absente_ou_sans_obsidian() {
        assert_eq!(
            vault_root(None).unwrap_err().code,
            VaultErrorCode::VaultMissing
        );
        assert_eq!(
            vault_root(Some("/nexiste/pas")).unwrap_err().code,
            VaultErrorCode::VaultMissing
        );
        let d = tempfile::tempdir().unwrap();
        assert_eq!(
            vault_root(Some(d.path().to_str().unwrap()))
                .unwrap_err()
                .code,
            VaultErrorCode::VaultMissing
        );
    }

    #[test]
    fn racine_valide() {
        let v = vault();
        assert!(vault_root(Some(v.path().to_str().unwrap())).is_ok());
    }

    #[test]
    fn chemins_refuses() {
        let v = vault();
        for rel in [
            "",
            "/etc/passwd",
            "a/../../x.md",
            "./a.md",
            "a\\b.md",
            ".obsidian/app.json",
            "a/.cache/x.md",
            "a//b.md",
        ] {
            assert_eq!(
                resolve(v.path(), rel).unwrap_err().code,
                VaultErrorCode::InvalidPath,
                "{rel}"
            );
        }
    }

    #[test]
    fn chemins_acceptes() {
        let v = vault();
        assert_eq!(
            resolve(v.path(), "Cours/Maths/Intégrales.md").unwrap(),
            v.path().join("Cours/Maths/Intégrales.md")
        );
    }

    #[cfg(unix)]
    #[test]
    fn lien_symbolique_sortant_refuse() {
        let v = vault();
        let dehors = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(dehors.path(), v.path().join("fuite")).unwrap();
        assert_eq!(
            resolve(v.path(), "fuite/x.md").unwrap_err().code,
            VaultErrorCode::InvalidPath
        );
    }

    #[test]
    fn erreur_serialisee_en_kebab() {
        let e = VaultError::new(VaultErrorCode::VaultMissing, "x");
        assert_eq!(serde_json::to_value(e).unwrap()["code"], "vault-missing");
    }
}
