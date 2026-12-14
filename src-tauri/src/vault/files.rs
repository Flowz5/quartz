use std::fs;
use std::io::Write;
use std::path::Path;

use serde::Serialize;
use sha2::{Digest, Sha256};

use super::error::{VaultError, VaultErrorCode};
use super::paths::resolve;

const BOM: &[u8] = b"\xEF\xBB\xBF";
const INBOX: &str = "Inbox.md";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultEntry {
    pub path: String,
    pub dir: bool,
}

/// Note lue : texte sans BOM avec des fins de ligne `\n`, empreinte des octets bruts, et ce
/// qu'il faut pour réécrire le fichier à l'identique (CRLF, BOM).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteContent {
    pub text: String,
    pub hash: String,
    pub crlf: bool,
    pub bom: bool,
}

fn hash(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn is_md(name: &str) -> bool {
    name.len() > 3 && name[name.len() - 3..].eq_ignore_ascii_case(".md")
}

/// Dossiers et notes (`.md`) de la vault, sans entrées cachées ni liens symboliques.
pub fn list(root: &Path) -> Result<Vec<VaultEntry>, VaultError> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<VaultEntry>) -> Result<(), VaultError> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            let kind = entry.file_type()?;
            if name.starts_with('.') || kind.is_symlink() {
                continue;
            }
            let path = entry.path();
            let rel = path
                .strip_prefix(root)
                .map_err(|_| VaultError::new(VaultErrorCode::Io, "Chemin hors de la vault"))?
                .components()
                .map(|c| c.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            if kind.is_dir() {
                out.push(VaultEntry {
                    path: rel,
                    dir: true,
                });
                walk(root, &path, out)?;
            } else if kind.is_file() && is_md(&name) {
                out.push(VaultEntry {
                    path: rel,
                    dir: false,
                });
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(root, root, &mut out)?;
    Ok(out)
}

fn decode(bytes: &[u8]) -> Result<NoteContent, VaultError> {
    let bom = bytes.starts_with(BOM);
    let body = if bom { &bytes[BOM.len()..] } else { bytes };
    let raw = std::str::from_utf8(body).map_err(|_| {
        VaultError::new(
            VaultErrorCode::NotUtf8,
            "Cette note n'est pas en UTF-8 : ouverte en lecture seule",
        )
    })?;
    let crlf = raw.contains("\r\n");
    Ok(NoteContent {
        text: raw.replace("\r\n", "\n"),
        hash: hash(bytes),
        crlf,
        bom,
    })
}

fn encode(text: &str, crlf: bool, bom: bool) -> Vec<u8> {
    let body = if crlf {
        text.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        text.to_string()
    };
    let mut out = Vec::with_capacity(body.len() + 3);
    if bom {
        out.extend_from_slice(BOM);
    }
    out.extend_from_slice(body.as_bytes());
    out
}

pub fn read(root: &Path, rel: &str) -> Result<NoteContent, VaultError> {
    decode(&fs::read(resolve(root, rel)?)?)
}

/// Écrit via un fichier temporaire caché du même dossier, synchronisé puis renommé : le
/// fichier n'est jamais à moitié écrit, et le temporaire disparaît si une étape échoue.
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), VaultError> {
    let dir = path
        .parent()
        .ok_or_else(|| VaultError::new(VaultErrorCode::InvalidPath, "Chemin sans dossier"))?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let tmp = dir.join(format!(".{name}.quartz-tmp"));
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(VaultError::from)
}

/// Enregistre une note si elle n'a pas changé depuis sa lecture (empreinte attendue).
pub fn write(
    root: &Path,
    rel: &str,
    text: &str,
    expected_hash: &str,
    crlf: bool,
    bom: bool,
) -> Result<String, VaultError> {
    let path = resolve(root, rel)?;
    let current = fs::read(&path)?;
    if hash(&current) != expected_hash {
        return Err(VaultError::new(
            VaultErrorCode::Conflict,
            "Cette note a été modifiée ailleurs",
        ));
    }
    let bytes = encode(text, crlf, bom);
    atomic_write(&path, &bytes)?;
    Ok(hash(&bytes))
}

pub fn create_note(root: &Path, rel: &str, text: &str) -> Result<NoteContent, VaultError> {
    if !is_md(rel) {
        return Err(VaultError::new(
            VaultErrorCode::InvalidPath,
            format!("Une note doit finir par .md : {rel}"),
        ));
    }
    let path = resolve(root, rel)?;
    if path.exists() {
        return Err(VaultError::new(
            VaultErrorCode::AlreadyExists,
            "Une note porte déjà ce nom",
        ));
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = text.as_bytes();
    let mut f = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::AlreadyExists {
                VaultError::new(VaultErrorCode::AlreadyExists, "Une note porte déjà ce nom")
            } else {
                VaultError::from(e)
            }
        })?;
    f.write_all(bytes)?;
    f.sync_all()?;
    decode(bytes)
}

pub fn create_dir(root: &Path, rel: &str) -> Result<(), VaultError> {
    let path = resolve(root, rel)?;
    if path.exists() {
        return Err(VaultError::new(
            VaultErrorCode::AlreadyExists,
            "Un dossier porte déjà ce nom",
        ));
    }
    fs::create_dir_all(path)?;
    Ok(())
}

/// Met à la corbeille du système ; jamais de suppression définitive de repli.
pub fn trash(root: &Path, rel: &str) -> Result<(), VaultError> {
    let path = resolve(root, rel)?;
    if !path.exists() {
        return Err(VaultError::new(
            VaultErrorCode::NotFound,
            "Fichier introuvable",
        ));
    }
    trash::delete(&path).map_err(|e| {
        VaultError::new(
            VaultErrorCode::Trash,
            format!("Corbeille indisponible : {e}"),
        )
    })
}

/// Ajoute `- {line}` à la fin de `Inbox.md` (créé s'il manque), en gardant CRLF et BOM.
pub fn append_inbox(root: &Path, line: &str) -> Result<(), VaultError> {
    let path = resolve(root, INBOX)?;
    let (mut note, exists) = match fs::read(&path) {
        Ok(bytes) => (decode(&bytes)?, true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (decode(b"")?, false),
        Err(e) => return Err(e.into()),
    };
    if !note.text.is_empty() && !note.text.ends_with('\n') {
        note.text.push('\n');
    }
    note.text.push_str(&format!("- {line}\n"));
    let bytes = encode(&note.text, note.crlf, note.bom);
    if exists {
        atomic_write(&path, &bytes)
    } else {
        create_note(root, INBOX, &note.text).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::error::VaultErrorCode;
    use std::fs;

    fn vault() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir(d.path().join(".obsidian")).unwrap();
        d
    }

    fn put(v: &tempfile::TempDir, rel: &str, bytes: &[u8]) {
        let p = v.path().join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, bytes).unwrap();
    }

    #[test]
    fn liste_dossiers_et_notes_sans_caches() {
        let v = vault();
        for rel in [
            "Cours/Maths/A.md",
            "Cours/img.png",
            "B.MD",
            ".obsidian/app.json",
            ".trash/x.md",
            "Cours/.cache/y.md",
        ] {
            put(&v, rel, b"x");
        }
        let mut got: Vec<_> = list(v.path())
            .unwrap()
            .into_iter()
            .map(|e| (e.path, e.dir))
            .collect();
        got.sort();
        assert_eq!(
            got,
            vec![
                ("B.MD".to_string(), false),
                ("Cours".to_string(), true),
                ("Cours/Maths".to_string(), true),
                ("Cours/Maths/A.md".to_string(), false),
            ]
        );
    }

    #[test]
    fn lecture_normalise() {
        let v = vault();
        put(&v, "n.md", b"\xEF\xBB\xBFa\r\nb\r\n");
        let n = read(v.path(), "n.md").unwrap();
        assert_eq!((n.text.as_str(), n.crlf, n.bom), ("a\nb\n", true, true));
        assert_eq!(n.hash.len(), 64);
    }

    #[test]
    fn lecture_non_utf8() {
        let v = vault();
        put(&v, "n.md", &[0xFF, 0xFE, 0x41]);
        assert_eq!(
            read(v.path(), "n.md").unwrap_err().code,
            VaultErrorCode::NotUtf8
        );
    }

    #[test]
    fn lecture_absente() {
        let v = vault();
        assert_eq!(
            read(v.path(), "rien.md").unwrap_err().code,
            VaultErrorCode::NotFound
        );
    }

    #[test]
    fn ecriture_rend_crlf_et_bom() {
        let v = vault();
        put(&v, "n.md", b"\xEF\xBB\xBFa\r\nb\r\n");
        let n = read(v.path(), "n.md").unwrap();
        write(v.path(), "n.md", "a\nc\n", &n.hash, true, true).unwrap();
        assert_eq!(
            fs::read(v.path().join("n.md")).unwrap(),
            b"\xEF\xBB\xBFa\r\nc\r\n"
        );
    }

    #[test]
    fn ecriture_lf_sans_bom() {
        let v = vault();
        put(&v, "n.md", b"a\n");
        let n = read(v.path(), "n.md").unwrap();
        assert_eq!((n.crlf, n.bom), (false, false));
        write(v.path(), "n.md", "a\nb\n", &n.hash, false, false).unwrap();
        assert_eq!(fs::read(v.path().join("n.md")).unwrap(), b"a\nb\n");
    }

    #[test]
    fn ecriture_refusee_si_modifie_ailleurs() {
        let v = vault();
        put(&v, "n.md", b"a");
        let n = read(v.path(), "n.md").unwrap();
        put(&v, "n.md", b"obsidian");
        assert_eq!(
            write(v.path(), "n.md", "quartz", &n.hash, false, false)
                .unwrap_err()
                .code,
            VaultErrorCode::Conflict
        );
        assert_eq!(fs::read(v.path().join("n.md")).unwrap(), b"obsidian");
    }

    #[test]
    fn ecriture_note_supprimee() {
        let v = vault();
        put(&v, "n.md", b"a");
        let n = read(v.path(), "n.md").unwrap();
        fs::remove_file(v.path().join("n.md")).unwrap();
        assert_eq!(
            write(v.path(), "n.md", "b", &n.hash, false, false)
                .unwrap_err()
                .code,
            VaultErrorCode::NotFound
        );
        assert!(!v.path().join("n.md").exists());
    }

    fn temporaries(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".quartz-tmp"))
            .collect()
    }

    #[test]
    fn aucune_trace_du_temporaire_apres_succes() {
        let v = vault();
        put(&v, "n.md", b"a");
        let n = read(v.path(), "n.md").unwrap();
        write(v.path(), "n.md", "b", &n.hash, false, false).unwrap();
        assert!(temporaries(v.path()).is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn aucune_trace_du_temporaire_apres_echec() {
        use std::os::unix::fs::PermissionsExt;
        let v = vault();
        put(&v, "D/n.md", b"a");
        let n = read(v.path(), "D/n.md").unwrap();
        let dir = v.path().join("D");
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o555)).unwrap();
        let res = write(v.path(), "D/n.md", "b", &n.hash, false, false);
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(res.is_err());
        assert!(temporaries(&dir).is_empty());
        assert_eq!(fs::read(dir.join("n.md")).unwrap(), b"a");
    }

    #[test]
    fn nouvelle_empreinte_renvoyee() {
        let v = vault();
        put(&v, "n.md", b"a");
        let n = read(v.path(), "n.md").unwrap();
        let h2 = write(v.path(), "n.md", "b", &n.hash, false, false).unwrap();
        assert_ne!(h2, n.hash);
        assert_eq!(read(v.path(), "n.md").unwrap().hash, h2);
    }

    #[test]
    fn creation_note_et_dossiers() {
        let v = vault();
        let n = create_note(v.path(), "Projets/Quartz/Idées.md", "").unwrap();
        assert!(v.path().join("Projets/Quartz/Idées.md").is_file());
        assert_eq!(n.text, "");
        assert_eq!(
            create_note(v.path(), "Projets/Quartz/Idées.md", "")
                .unwrap_err()
                .code,
            VaultErrorCode::AlreadyExists
        );
        assert_eq!(
            create_note(v.path(), "Sans extension", "")
                .unwrap_err()
                .code,
            VaultErrorCode::InvalidPath
        );
    }

    #[test]
    fn creation_dossier() {
        let v = vault();
        create_dir(v.path(), "Nouveau").unwrap();
        assert!(v.path().join("Nouveau").is_dir());
        assert_eq!(
            create_dir(v.path(), "Nouveau").unwrap_err().code,
            VaultErrorCode::AlreadyExists
        );
    }

    #[test]
    fn inbox_creee_puis_completee() {
        let v = vault();
        append_inbox(v.path(), "penser à X").unwrap();
        assert_eq!(
            fs::read_to_string(v.path().join("Inbox.md")).unwrap(),
            "- penser à X\n"
        );
        put(&v, "Inbox.md", b"# Inbox\r\n- a");
        append_inbox(v.path(), "b").unwrap();
        assert_eq!(
            fs::read_to_string(v.path().join("Inbox.md")).unwrap(),
            "# Inbox\r\n- a\r\n- b\r\n"
        );
    }

    #[test]
    fn corbeille_absente() {
        let v = vault();
        assert_eq!(
            trash(v.path(), "rien.md").unwrap_err().code,
            VaultErrorCode::NotFound
        );
    }

    #[test]
    fn vault_debranchee_en_cours() {
        let v = vault();
        put(&v, "n.md", b"a");
        let n = read(v.path(), "n.md").unwrap();
        let root = v.path().to_path_buf();
        fs::remove_dir_all(&root).unwrap();
        assert!(write(&root, "n.md", "b", &n.hash, false, false).is_err());
        assert!(append_inbox(&root, "x").is_err());
        assert!(!root.exists());
    }
}
