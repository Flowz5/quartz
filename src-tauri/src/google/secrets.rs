//! Refresh token Google dans le trousseau du système (Secret Service / Credential Manager).
//!
//! Le magasin est ouvert à la demande et refermé après une erreur : un trousseau lancé ou
//! redémarré après Quartz est pris en compte sans relancer l'application.

use keyring_core::{Entry, Error};

use super::oauth::{GoogleError, GoogleErrorCode};

const SERVICE: &str = "dev.flowz5.quartz";
const ENTRY: &str = "google-refresh-token";

fn keyring_error(e: impl std::fmt::Display) -> GoogleError {
    GoogleError::new(
        GoogleErrorCode::Keyring,
        format!("Trousseau système indisponible : {e}"),
    )
}

fn ensure_store() -> Result<(), GoogleError> {
    if keyring_core::get_default_store().is_some() {
        return Ok(());
    }
    #[cfg(target_os = "linux")]
    let store = zbus_secret_service_keyring_store::Store::new().map_err(keyring_error)?;
    #[cfg(windows)]
    let store = windows_native_keyring_store::Store::new().map_err(keyring_error)?;
    #[cfg(not(any(target_os = "linux", windows)))]
    return Err(keyring_error("plateforme non prise en charge"));
    #[cfg(any(target_os = "linux", windows))]
    {
        keyring_core::set_default_store(store);
        Ok(())
    }
}

/// Erreur du magasin : on le referme pour retenter une connexion au prochain appel.
fn failed(e: Error) -> GoogleError {
    keyring_core::unset_default_store();
    keyring_error(e)
}

fn entry() -> Result<Entry, GoogleError> {
    ensure_store()?;
    Entry::new(SERVICE, ENTRY).map_err(failed)
}

pub fn store_refresh_token(t: &str) -> Result<(), GoogleError> {
    entry()?.set_password(t).map_err(failed)
}

/// Entrée absente → `Ok(None)`.
pub fn load_refresh_token() -> Result<Option<String>, GoogleError> {
    match entry()?.get_password() {
        Ok(t) => Ok(Some(t)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(failed(e)),
    }
}

/// Entrée absente → `Ok(())`.
pub fn delete_refresh_token() -> Result<(), GoogleError> {
    match entry()?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(failed(e)),
    }
}
