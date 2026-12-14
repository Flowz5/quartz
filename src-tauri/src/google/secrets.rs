//! Refresh token Google dans le trousseau du système (Secret Service / Credential Manager).

use keyring::{Entry, Error};

use super::oauth::{GoogleError, GoogleErrorCode};

const SERVICE: &str = "dev.flowz5.quartz";
const ENTRY: &str = "google-refresh-token";

fn keyring_error(e: impl std::fmt::Display) -> GoogleError {
    GoogleError::new(
        GoogleErrorCode::Keyring,
        format!("Trousseau système indisponible : {e}"),
    )
}

fn entry() -> Result<Entry, GoogleError> {
    Entry::new(SERVICE, ENTRY).map_err(keyring_error)
}

pub fn store_refresh_token(t: &str) -> Result<(), GoogleError> {
    entry()?.set_password(t).map_err(keyring_error)
}

/// Entrée absente → `Ok(None)`.
pub fn load_refresh_token() -> Result<Option<String>, GoogleError> {
    match entry()?.get_password() {
        Ok(t) => Ok(Some(t)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(keyring_error(e)),
    }
}

/// Entrée absente → `Ok(())`.
pub fn delete_refresh_token() -> Result<(), GoogleError> {
    match entry()?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(keyring_error(e)),
    }
}
