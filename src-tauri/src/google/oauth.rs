//! OAuth Google : logique pure (PKCE, URL d'autorisation, retour du navigateur, réponses).

use base64::prelude::*;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const SCOPES: &str = "openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GoogleErrorCode {
    Cancelled,
    Denied,
    Timeout,
    NotConfigured,
    Keyring,
    Network,
    Reconnect,
    Other,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleError {
    pub code: GoogleErrorCode,
    pub message: String,
}

impl GoogleError {
    pub fn new(code: GoogleErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

const AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";

fn b64url(bytes: &[u8]) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(bytes)
}

/// 32 octets aléatoires en base64url sans padding (verifier PKCE, state).
pub fn random_token() -> String {
    let bytes: [u8; 32] = rand::random();
    b64url(&bytes)
}

/// Défi PKCE S256 : base64url(sha256(verifier)) sans padding.
pub fn pkce_challenge(verifier: &str) -> String {
    b64url(&Sha256::digest(verifier.as_bytes()))
}

pub fn auth_url(client_id: &str, redirect_uri: &str, challenge: &str, state: &str) -> String {
    let query = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", SCOPES)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .finish();
    format!("{AUTH_ENDPOINT}?{query}")
}

#[derive(Debug, PartialEq)]
pub enum Callback {
    Code(String),
    /// Requête sur un autre chemin que « / » (favicon…) : on continue d'attendre.
    Ignore,
}

fn unexpected() -> GoogleError {
    GoogleError::new(
        GoogleErrorCode::Other,
        "Réponse de Google inattendue, réessayez",
    )
}

/// Lit la première ligne de la requête reçue sur la boucle locale (`GET /?… HTTP/1.1`).
pub fn parse_callback(request_line: &str, expected_state: &str) -> Result<Callback, GoogleError> {
    let target = request_line
        .split_whitespace()
        .nth(1)
        .ok_or_else(unexpected)?;
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    if path != "/" {
        return Ok(Callback::Ignore);
    }
    let mut code = None;
    let mut state = None;
    let mut error = None;
    for (k, v) in url::form_urlencoded::parse(query.as_bytes()) {
        match k.as_ref() {
            "code" => code = Some(v.into_owned()),
            "state" => state = Some(v.into_owned()),
            "error" => error = Some(v.into_owned()),
            _ => {}
        }
    }
    if let Some(e) = error {
        return Err(if e == "access_denied" {
            GoogleError::new(GoogleErrorCode::Denied, "Connexion Google refusée")
        } else {
            GoogleError::new(GoogleErrorCode::Other, format!("Erreur Google : {e}"))
        });
    }
    if state.as_deref() != Some(expected_state) {
        return Err(unexpected());
    }
    code.map(Callback::Code).ok_or_else(unexpected)
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TokenResponse {
    pub access_token: String,
    pub expires_in: u64,
    pub id_token: Option<String>,
    pub refresh_token: Option<String>,
}

#[derive(Deserialize)]
struct TokenError {
    error: String,
    error_description: Option<String>,
}

/// Interprète la réponse du point de terminaison de jetons (échange ou rafraîchissement).
pub fn parse_token_response(status: u16, body: &str) -> Result<TokenResponse, GoogleError> {
    if (200..300).contains(&status) {
        return serde_json::from_str(body).map_err(|_| unexpected());
    }
    match serde_json::from_str::<TokenError>(body) {
        Ok(e) if e.error == "invalid_grant" => Err(GoogleError::new(
            GoogleErrorCode::Reconnect,
            "Accès Google expiré ou révoqué, reconnectez Google",
        )),
        Ok(e) => {
            let detail = e
                .error_description
                .map(|d| format!(", {d}"))
                .unwrap_or_default();
            Err(GoogleError::new(
                GoogleErrorCode::Other,
                format!("Erreur Google ({status}) : {}{detail}", e.error),
            ))
        }
        Err(_) => Err(GoogleError::new(
            GoogleErrorCode::Other,
            format!("Erreur Google ({status})"),
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_vecteur() {
        assert_eq!(
            pkce_challenge("dBjjuSRMhMfTDsWEfHgaPsCD9iV5NVGsZu3kjpPjeHg"),
            "pcnNT5FYbJV2e4J6PjAzpzEILQkLyo-EXnRAuOoVEMQ"
        );
    }
    #[test]
    fn jeton_aleatoire() {
        let a = random_token();
        assert_eq!(a.len(), 43);
        assert_ne!(a, random_token());
        assert!(!a.contains(['+', '/', '=']));
    }
    #[test]
    fn url_complete() {
        let u = url::Url::parse(&auth_url("cid", "http://127.0.0.1:5000/", "chal", "st")).unwrap();
        let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
        assert_eq!(
            u.as_str().split('?').next(),
            Some("https://accounts.google.com/o/oauth2/v2/auth")
        );
        assert_eq!(q["client_id"], "cid");
        assert_eq!(q["redirect_uri"], "http://127.0.0.1:5000/");
        assert_eq!(q["response_type"], "code");
        assert_eq!(q["scope"], SCOPES);
        assert_eq!(q["code_challenge"], "chal");
        assert_eq!(q["code_challenge_method"], "S256");
        assert_eq!(q["state"], "st");
        assert_eq!(q["access_type"], "offline");
        assert_eq!(q["prompt"], "consent");
    }
    #[test]
    fn callback_code() {
        assert_eq!(
            parse_callback("GET /?state=st&code=4%2F0Ab&scope=x HTTP/1.1", "st"),
            Ok(Callback::Code("4/0Ab".into()))
        );
    }
    #[test]
    fn callback_favicon_ignore() {
        assert_eq!(
            parse_callback("GET /favicon.ico HTTP/1.1", "st"),
            Ok(Callback::Ignore)
        );
    }
    #[test]
    fn callback_refus() {
        assert_eq!(
            parse_callback("GET /?error=access_denied&state=st HTTP/1.1", "st")
                .unwrap_err()
                .code,
            GoogleErrorCode::Denied
        );
    }
    #[test]
    fn callback_mauvais_state() {
        assert_eq!(
            parse_callback("GET /?state=autre&code=c HTTP/1.1", "st")
                .unwrap_err()
                .code,
            GoogleErrorCode::Other
        );
    }
    #[test]
    fn callback_sans_code() {
        assert_eq!(
            parse_callback("GET /?state=st HTTP/1.1", "st")
                .unwrap_err()
                .code,
            GoogleErrorCode::Other
        );
    }
    #[test]
    fn jetons_ok() {
        let t = parse_token_response(
            200,
            r#"{"access_token":"a","expires_in":3599,"id_token":"i","refresh_token":"r"}"#,
        )
        .unwrap();
        assert_eq!(
            (
                t.access_token.as_str(),
                t.expires_in,
                t.id_token.as_deref(),
                t.refresh_token.as_deref()
            ),
            ("a", 3599, Some("i"), Some("r"))
        );
    }
    #[test]
    fn jetons_invalid_grant() {
        assert_eq!(
            parse_token_response(400, r#"{"error":"invalid_grant"}"#)
                .unwrap_err()
                .code,
            GoogleErrorCode::Reconnect
        );
    }
    #[test]
    fn jetons_autre_erreur() {
        assert_eq!(
            parse_token_response(401, r#"{"error":"invalid_client"}"#)
                .unwrap_err()
                .code,
            GoogleErrorCode::Other
        );
    }
    #[test]
    fn jetons_erreur_avec_description() {
        let e = parse_token_response(
            400,
            r#"{"error":"invalid_request","error_description":"client_secret is missing."}"#,
        )
        .unwrap_err();
        assert_eq!(
            e.message,
            "Erreur Google (400) : invalid_request, client_secret is missing."
        );
    }
    #[test]
    fn jetons_corps_illisible() {
        assert_eq!(
            parse_token_response(200, "<html>").unwrap_err().code,
            GoogleErrorCode::Other
        );
    }
}
