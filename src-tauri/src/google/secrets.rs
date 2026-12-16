//! Refresh token Google dans le trousseau du système.

use super::oauth::{GoogleError, GoogleErrorCode};
use crate::keyring;

const ENTRY: &str = "google-refresh-token";

fn keyring_error(message: String) -> GoogleError {
    GoogleError::new(GoogleErrorCode::Keyring, message)
}

pub fn store_refresh_token(t: &str) -> Result<(), GoogleError> {
    keyring::store(ENTRY, t).map_err(keyring_error)
}

/// Entrée absente → `Ok(None)`.
pub fn load_refresh_token() -> Result<Option<String>, GoogleError> {
    keyring::load(ENTRY).map_err(keyring_error)
}

/// Entrée absente → `Ok(())`.
pub fn delete_refresh_token() -> Result<(), GoogleError> {
    keyring::delete(ENTRY).map_err(keyring_error)
}
