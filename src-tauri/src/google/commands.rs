//! Commandes Tauri de la connexion Google. Le refresh token ne quitte jamais Rust.

use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use super::flow::wait_for_code;
use super::oauth::{
    GoogleError, GoogleErrorCode, TokenResponse, auth_url, parse_token_response, pkce_challenge,
    random_token,
};
use super::secrets;
use crate::overlay;

const TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT: &str = "https://oauth2.googleapis.com/revoke";
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(5 * 60);
/// Marge avant expiration en dessous de laquelle le jeton d'accès est rafraîchi.
const EXPIRY_MARGIN: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct GoogleState {
    cancel: Mutex<Option<Arc<AtomicBool>>>,
    access: Mutex<Option<(String, Instant)>>,
}

impl GoogleState {
    fn cache(&self, token: &TokenResponse) {
        if let Ok(mut a) = self.access.lock() {
            let expires = Instant::now() + Duration::from_secs(token.expires_in);
            *a = Some((token.access_token.clone(), expires));
        }
    }

    fn clear(&self) {
        if let Ok(mut a) = self.access.lock() {
            *a = None;
        }
    }

    fn cached(&self) -> Option<String> {
        let a = self.access.lock().ok()?;
        let (token, expires) = a.as_ref()?;
        (*expires > Instant::now() + EXPIRY_MARGIN).then(|| token.clone())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleCredential {
    pub id_token: String,
    pub access_token: String,
}

/// Identifiants du client OAuth « Application de bureau ». Le code secret est facultatif :
/// la console Google ne l'affiche plus toujours, et le PKCE protège l'échange.
fn client_config<'a>(
    id: Option<&'a str>,
    secret: Option<&'a str>,
) -> Result<(&'a str, Option<&'a str>), GoogleError> {
    match id {
        Some(id) if !id.is_empty() => Ok((id, secret.filter(|s| !s.is_empty()))),
        _ => Err(GoogleError::new(
            GoogleErrorCode::NotConfigured,
            "Connexion Google non configurée (voir docs/comptes.md)",
        )),
    }
}

fn client() -> Result<(&'static str, Option<&'static str>), GoogleError> {
    client_config(
        option_env!("QUARTZ_GOOGLE_CLIENT_ID"),
        option_env!("QUARTZ_GOOGLE_CLIENT_SECRET"),
    )
}

/// Formulaire envoyé au point de terminaison de jetons, avec le secret s'il est configuré.
fn with_client<'a>(
    mut form: Vec<(&'a str, &'a str)>,
    client_id: &'a str,
    client_secret: Option<&'a str>,
) -> Vec<(&'a str, &'a str)> {
    form.push(("client_id", client_id));
    if let Some(secret) = client_secret {
        form.push(("client_secret", secret));
    }
    form
}

fn other(e: impl std::fmt::Display) -> GoogleError {
    GoogleError::new(GoogleErrorCode::Other, e.to_string())
}

fn agent() -> ureq::Agent {
    ureq::Agent::new_with_config(
        ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(20)))
            .build(),
    )
}

fn post_token(form: &[(&str, &str)]) -> Result<TokenResponse, GoogleError> {
    let mut resp = agent()
        .post(TOKEN_ENDPOINT)
        .send_form(form.iter().copied())
        .map_err(|_| {
            GoogleError::new(
                GoogleErrorCode::Network,
                "Google injoignable, vérifiez la connexion",
            )
        })?;
    let status = resp.status().as_u16();
    let body = resp.body_mut().read_to_string().map_err(other)?;
    parse_token_response(status, &body)
}

/// Bloquant : boucle locale, navigateur, échange du code et stockage du refresh token.
fn sign_in_blocking(app: &AppHandle, cancel: &AtomicBool) -> Result<TokenResponse, GoogleError> {
    let (client_id, client_secret) = client()?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(other)?;
    let port = listener.local_addr().map_err(other)?.port();
    let redirect = format!("http://127.0.0.1:{port}/");
    let verifier = random_token();
    let state = random_token();
    let url = auth_url(client_id, &redirect, &pkce_challenge(&verifier), &state);
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| other(format!("Impossible d'ouvrir le navigateur : {e}")))?;

    let waited = wait_for_code(&listener, &state, cancel, Instant::now() + SIGN_IN_TIMEOUT);
    if !matches!(&waited, Err(e) if e.code == GoogleErrorCode::Cancelled)
        && let Err(e) = overlay::show(app)
    {
        eprintln!("Affichage de l'overlay impossible : {e}");
    }
    let code = waited?;

    let token = post_token(&with_client(
        vec![
            ("code", code.as_str()),
            ("redirect_uri", redirect.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", verifier.as_str()),
        ],
        client_id,
        client_secret,
    ))?;
    let refresh = token
        .refresh_token
        .as_deref()
        .ok_or_else(|| other("Google n'a pas renvoyé de jeton de rafraîchissement"))?;
    if token.id_token.is_none() {
        return Err(other("Google n'a pas renvoyé de jeton d'identité"));
    }
    secrets::store_refresh_token(refresh)?;
    Ok(token)
}

#[tauri::command]
pub async fn google_sign_in(
    app: AppHandle,
    state: State<'_, GoogleState>,
) -> Result<GoogleCredential, GoogleError> {
    // Relancer une connexion annule la précédente.
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut current) = state.cancel.lock()
        && let Some(previous) = current.replace(cancel.clone())
    {
        previous.store(true, Ordering::SeqCst);
    }
    let flag = cancel.clone();
    let token = tauri::async_runtime::spawn_blocking(move || sign_in_blocking(&app, &flag))
        .await
        .map_err(other)?;
    if let Ok(mut current) = state.cancel.lock()
        && current.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel))
    {
        *current = None;
    }
    let token = token?;
    state.cache(&token);
    Ok(GoogleCredential {
        id_token: token.id_token.unwrap_or_default(),
        access_token: token.access_token,
    })
}

#[tauri::command]
pub fn google_cancel(state: State<GoogleState>) {
    if let Ok(mut current) = state.cancel.lock()
        && let Some(c) = current.take()
    {
        c.store(true, Ordering::SeqCst);
    }
}

/// Jeton d'accès valide pour les API Agenda et Tasks, rafraîchi si besoin.
#[tauri::command]
pub async fn google_access_token(state: State<'_, GoogleState>) -> Result<String, GoogleError> {
    if let Some(token) = state.cached() {
        return Ok(token);
    }
    let refreshed = tauri::async_runtime::spawn_blocking(|| {
        let (client_id, client_secret) = client()?;
        let refresh = secrets::load_refresh_token()?.ok_or_else(|| {
            GoogleError::new(
                GoogleErrorCode::Reconnect,
                "Google n'est pas connecté sur cette machine",
            )
        })?;
        let result = post_token(&with_client(
            vec![
                ("refresh_token", refresh.as_str()),
                ("grant_type", "refresh_token"),
            ],
            client_id,
            client_secret,
        ));
        if matches!(&result, Err(e) if e.code == GoogleErrorCode::Reconnect) {
            secrets::delete_refresh_token()?;
        }
        result
    })
    .await
    .map_err(other)?;
    match refreshed {
        Ok(token) => {
            state.cache(&token);
            Ok(token.access_token)
        }
        Err(e) => {
            state.clear();
            Err(e)
        }
    }
}

/// Vrai si un refresh token Google est présent dans le trousseau.
#[tauri::command]
pub fn google_status() -> Result<bool, GoogleError> {
    Ok(secrets::load_refresh_token()?.is_some())
}

/// Révoque le jeton (sans en attendre le succès), puis l'efface du trousseau.
#[tauri::command]
pub async fn google_sign_out(state: State<'_, GoogleState>) -> Result<(), GoogleError> {
    state.clear();
    tauri::async_runtime::spawn_blocking(|| {
        if let Ok(Some(refresh)) = secrets::load_refresh_token() {
            let _ = agent()
                .post(REVOKE_ENDPOINT)
                .send_form([("token", refresh.as_str())]);
        }
        secrets::delete_refresh_token()
    })
    .await
    .map_err(other)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sans_id_non_configure() {
        assert_eq!(
            client_config(None, Some("s")).unwrap_err().code,
            GoogleErrorCode::NotConfigured
        );
        assert_eq!(
            client_config(Some(""), None).unwrap_err().code,
            GoogleErrorCode::NotConfigured
        );
    }
    #[test]
    fn secret_facultatif() {
        assert_eq!(client_config(Some("id"), None), Ok(("id", None)));
        assert_eq!(client_config(Some("id"), Some("")), Ok(("id", None)));
        assert_eq!(client_config(Some("id"), Some("s")), Ok(("id", Some("s"))));
    }
}
