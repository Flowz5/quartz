use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum VaultErrorCode {
    VaultMissing,
    InvalidPath,
    NotFound,
    AlreadyExists,
    Conflict,
    NotUtf8,
    TooLarge,
    Trash,
    Io,
}

/// Erreur renvoyée au front : un code stable et un message en français.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VaultError {
    pub code: VaultErrorCode,
    pub message: String,
}

impl VaultError {
    pub fn new(code: VaultErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl From<std::io::Error> for VaultError {
    fn from(e: std::io::Error) -> Self {
        if e.kind() == std::io::ErrorKind::NotFound {
            Self::new(VaultErrorCode::NotFound, "Fichier introuvable")
        } else {
            Self::new(
                VaultErrorCode::Io,
                format!("Erreur d'accès au fichier : {e}"),
            )
        }
    }
}
