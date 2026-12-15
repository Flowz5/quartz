//! Commandes Tauri de la connexion GitHub. Le jeton est gardé dans le trousseau.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use super::device::{
    DeviceCode, GithubError, GithubErrorCode, Poll, SCOPE, parse_device_code, parse_poll,
};
use crate::keyring;

const DEVICE_ENDPOINT: &str = "https://github.com/login/device/code";
const TOKEN_ENDPOINT: &str = "https://github.com/login/oauth/access_token";
const ENTRY: &str = "github-token";
const GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";

#[derive(Default)]
pub struct GithubState {
    device: Mutex<Option<DeviceCode>>,
    cancel: Mutex<Option<Arc<AtomicBool>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCodeView {
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
}

fn client_config(id: Option<&str>) -> Result<&str, GithubError> {
    match id {
        Some(id) if !id.is_empty() => Ok(id),
        _ => Err(GithubError::new(
            GithubErrorCode::NotConfigured,
            "Connexion GitHub non configurée (voir docs/comptes.md)",
        )),
    }
}

fn client_id() -> Result<&'static str, GithubError> {
    client_config(option_env!("QUARTZ_GITHUB_CLIENT_ID"))
}

fn other(e: impl std::fmt::Display) -> GithubError {
    GithubError::new(GithubErrorCode::Other, e.to_string())
}

fn keyring_error(message: String) -> GithubError {
    GithubError::new(GithubErrorCode::Keyring, message)
}

fn post(endpoint: &str, form: &[(&str, &str)]) -> Result<(u16, String), GithubError> {
    let agent = ureq::Agent::new_with_config(
        ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(20)))
            .build(),
    );
    let mut resp = agent
        .post(endpoint)
        .header("Accept", "application/json")
        .send_form(form.iter().copied())
        .map_err(|_| {
            GithubError::new(
                GithubErrorCode::Network,
                "GitHub injoignable, vérifiez la connexion",
            )
        })?;
    let status = resp.status().as_u16();
    let body = resp.body_mut().read_to_string().map_err(other)?;
    Ok((status, body))
}

/// Demande un code à GitHub et ouvre la page où le saisir.
#[tauri::command]
pub async fn github_device_code(
    app: AppHandle,
    state: State<'_, GithubState>,
) -> Result<DeviceCodeView, GithubError> {
    let id = client_id()?;
    let code = tauri::async_runtime::spawn_blocking(move || {
        let (status, body) = post(DEVICE_ENDPOINT, &[("client_id", id), ("scope", SCOPE)])?;
        parse_device_code(status, &body)
    })
    .await
    .map_err(other)??;
    if let Err(e) = app
        .opener()
        .open_url(code.verification_uri.clone(), None::<&str>)
    {
        eprintln!("Impossible d'ouvrir le navigateur : {e}");
    }
    let view = DeviceCodeView {
        user_code: code.user_code.clone(),
        verification_uri: code.verification_uri.clone(),
        expires_in: code.expires_in,
    };
    if let Ok(mut d) = state.device.lock() {
        *d = Some(code);
    }
    Ok(view)
}

/// Bloquant : interroge GitHub jusqu'au jeton, à l'expiration ou à l'annulation.
fn wait_blocking(code: &DeviceCode, cancel: &AtomicBool) -> Result<String, GithubError> {
    let id = client_id()?;
    let deadline = Instant::now() + Duration::from_secs(code.expires_in);
    let mut interval = Duration::from_secs(code.interval.max(1));
    loop {
        // Attente découpée pour réagir vite à l'annulation.
        let until = Instant::now() + interval;
        while Instant::now() < until {
            if cancel.load(Ordering::SeqCst) {
                return Err(GithubError::new(
                    GithubErrorCode::Cancelled,
                    "Connexion annulée",
                ));
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        if Instant::now() > deadline {
            return Err(GithubError::new(
                GithubErrorCode::Expired,
                "Code expiré, recommencez",
            ));
        }
        let (status, body) = post(
            TOKEN_ENDPOINT,
            &[
                ("client_id", id),
                ("device_code", code.device_code.as_str()),
                ("grant_type", GRANT),
            ],
        )?;
        match parse_poll(status, &body)? {
            Poll::Token(token) => return Ok(token),
            Poll::Pending => {}
            Poll::SlowDown => interval += Duration::from_secs(5),
        }
    }
}

/// Attend que l'utilisateur ait saisi le code, puis range le jeton dans le trousseau.
#[tauri::command]
pub async fn github_wait(state: State<'_, GithubState>) -> Result<(), GithubError> {
    let code = state
        .device
        .lock()
        .ok()
        .and_then(|mut d| d.take())
        .ok_or_else(|| other("Aucune connexion GitHub en cours"))?;
    // Relancer une attente annule la précédente.
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut current) = state.cancel.lock()
        && let Some(previous) = current.replace(cancel.clone())
    {
        previous.store(true, Ordering::SeqCst);
    }
    let flag = cancel.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let token = wait_blocking(&code, &flag)?;
        keyring::store(ENTRY, &token).map_err(keyring_error)
    })
    .await
    .map_err(other)?;
    if let Ok(mut current) = state.cancel.lock()
        && current.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel))
    {
        *current = None;
    }
    result
}

#[tauri::command]
pub fn github_cancel(state: State<GithubState>) {
    if let Ok(mut d) = state.device.lock() {
        *d = None;
    }
    if let Ok(mut current) = state.cancel.lock()
        && let Some(c) = current.take()
    {
        c.store(true, Ordering::SeqCst);
    }
}

/// Jeton GitHub de cette machine ; absent → `reconnect`.
#[tauri::command]
pub async fn github_token() -> Result<String, GithubError> {
    tauri::async_runtime::spawn_blocking(|| {
        keyring::load(ENTRY).map_err(keyring_error)?.ok_or_else(|| {
            GithubError::new(
                GithubErrorCode::Reconnect,
                "GitHub n'est pas connecté sur cette machine",
            )
        })
    })
    .await
    .map_err(other)?
}

#[tauri::command]
pub async fn github_status() -> Result<bool, GithubError> {
    tauri::async_runtime::spawn_blocking(|| {
        Ok(keyring::load(ENTRY).map_err(keyring_error)?.is_some())
    })
    .await
    .map_err(other)?
}

/// Oublie GitHub sur cette machine (pas de révocation : les autres machines restent connectées).
#[tauri::command]
pub async fn github_sign_out() -> Result<(), GithubError> {
    tauri::async_runtime::spawn_blocking(|| keyring::delete(ENTRY).map_err(keyring_error))
        .await
        .map_err(other)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sans_id_non_configure() {
        for id in [None, Some("")] {
            assert_eq!(
                client_config(id).unwrap_err().code,
                GithubErrorCode::NotConfigured
            );
        }
        assert_eq!(client_config(Some("Iv1.x")), Ok("Iv1.x"));
    }
}
