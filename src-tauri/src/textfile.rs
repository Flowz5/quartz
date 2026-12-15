//! Fichiers texte lus et écrits sans risque : empreinte, écriture atomique, CRLF et BOM
//! conservés. Partagé par la vault et les projets.

use std::fs;
use std::io::Write;
use std::path::Path;

use sha2::{Digest, Sha256};

use crate::vault::error::{VaultError, VaultErrorCode};

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextContent {
    pub text: String,
    pub hash: String,
    pub crlf: bool,
    pub bom: bool,
}

const BOM: &[u8] = b"\xEF\xBB\xBF";

pub fn hash(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// Texte sans BOM avec des fins de ligne `\n`, empreinte des octets bruts, et ce qu'il faut
/// pour réécrire le fichier à l'identique (CRLF, BOM).
pub fn decode(bytes: &[u8]) -> Result<TextContent, VaultError> {
    let bom = bytes.starts_with(BOM);
    let body = if bom { &bytes[BOM.len()..] } else { bytes };
    let raw = std::str::from_utf8(body).map_err(|_| {
        VaultError::new(
            VaultErrorCode::NotUtf8,
            "Fichier binaire ou trop gros pour l'éditeur",
        )
    })?;
    let crlf = raw.contains("\r\n");
    Ok(TextContent {
        text: raw.replace("\r\n", "\n"),
        hash: hash(bytes),
        crlf,
        bom,
    })
}

pub fn encode(text: &str, crlf: bool, bom: bool) -> Vec<u8> {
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

/// Écrit via un fichier temporaire caché du même dossier, synchronisé puis renommé : le
/// fichier n'est jamais à moitié écrit, et le temporaire disparaît si une étape échoue.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), VaultError> {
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

/// Lit un fichier texte ; au-delà de `max_bytes`, refuse sans le lire.
pub fn read_path(path: &Path, max_bytes: Option<u64>) -> Result<TextContent, VaultError> {
    if let Some(max) = max_bytes
        && fs::metadata(path)?.len() > max
    {
        return Err(VaultError::new(
            VaultErrorCode::TooLarge,
            "Fichier binaire ou trop gros pour l'éditeur",
        ));
    }
    decode(&fs::read(path)?)
}

/// Écrit `text`. Avec une empreinte attendue, le fichier doit exister et ne pas avoir changé
/// depuis sa lecture ; sans, il ne doit pas exister (création).
pub fn write_path(
    path: &Path,
    text: &str,
    expected_hash: Option<&str>,
    crlf: bool,
    bom: bool,
) -> Result<String, VaultError> {
    let bytes = encode(text, crlf, bom);
    match expected_hash {
        Some(expected) => {
            let current = fs::read(path)?;
            if hash(&current) != expected {
                return Err(VaultError::new(
                    VaultErrorCode::Conflict,
                    "Ce fichier a été modifié ailleurs",
                ));
            }
            atomic_write(path, &bytes)?;
        }
        None => {
            let mut f = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(path)
                .map_err(|e| {
                    if e.kind() == std::io::ErrorKind::AlreadyExists {
                        VaultError::new(VaultErrorCode::AlreadyExists, "Ce fichier existe déjà")
                    } else {
                        VaultError::from(e)
                    }
                })?;
            f.write_all(&bytes)?;
            f.sync_all()?;
        }
    }
    Ok(hash(&bytes))
}

/// Empreinte du fichier, ou `None` s'il n'existe pas.
pub fn stat_hash(path: &Path) -> Result<Option<String>, VaultError> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(hash(&bytes))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAX: u64 = 2_097_152;

    #[test]
    fn trop_gros() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("gros.txt");
        fs::write(&p, vec![b'a'; MAX as usize + 1]).unwrap();
        assert_eq!(
            read_path(&p, Some(MAX)).unwrap_err().code,
            VaultErrorCode::TooLarge
        );
        fs::write(&p, vec![b'a'; MAX as usize]).unwrap();
        assert!(read_path(&p, Some(MAX)).is_ok());
    }
    #[test]
    fn binaire_non_utf8() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("img.png");
        fs::write(&p, [0x89, 0x50, 0xff, 0xfe]).unwrap();
        assert_eq!(
            read_path(&p, Some(MAX)).unwrap_err().code,
            VaultErrorCode::NotUtf8
        );
    }
    #[test]
    fn conflit_si_modifie() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.ts");
        fs::write(&p, "un").unwrap();
        let lu = read_path(&p, None).unwrap();
        fs::write(&p, "deux").unwrap();
        assert_eq!(
            write_path(&p, "x", Some(&lu.hash), false, false)
                .unwrap_err()
                .code,
            VaultErrorCode::Conflict
        );
        assert_eq!(fs::read_to_string(&p).unwrap(), "deux");
    }
    #[test]
    fn crlf_bom_conserves() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("w.txt");
        fs::write(&p, b"\xEF\xBB\xBFa\r\nb\r\n").unwrap();
        let lu = read_path(&p, None).unwrap();
        assert_eq!((lu.text.as_str(), lu.crlf, lu.bom), ("a\nb\n", true, true));
        let h = write_path(&p, "a\nc\n", Some(&lu.hash), lu.crlf, lu.bom).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"\xEF\xBB\xBFa\r\nc\r\n");
        assert_eq!(h, hash(b"\xEF\xBB\xBFa\r\nc\r\n"));
    }
    #[test]
    fn creation_seulement_si_absent() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("n.txt");
        write_path(&p, "x", None, false, false).unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "x");
        assert_eq!(
            write_path(&p, "y", None, false, false).unwrap_err().code,
            VaultErrorCode::AlreadyExists
        );
    }
    #[test]
    fn ecriture_sur_fichier_disparu() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("parti.txt");
        assert_eq!(
            write_path(&p, "y", Some("abc"), false, false)
                .unwrap_err()
                .code,
            VaultErrorCode::NotFound
        );
    }
    #[test]
    fn stat() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.txt");
        assert_eq!(stat_hash(&p).unwrap(), None);
        fs::write(&p, "abc").unwrap();
        assert_eq!(stat_hash(&p).unwrap(), Some(hash(b"abc")));
    }
}
