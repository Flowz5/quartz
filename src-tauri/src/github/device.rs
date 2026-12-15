//! Connexion GitHub par code (device flow) : lecture des réponses, sans réseau.

use serde::{Deserialize, Serialize};

pub const SCOPE: &str = "repo";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GithubErrorCode {
    Cancelled,
    Denied,
    Expired,
    NotConfigured,
    Keyring,
    Network,
    Reconnect,
    Other,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubError {
    pub code: GithubErrorCode,
    pub message: String,
}

impl GithubError {
    pub fn new(code: GithubErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, PartialEq)]
pub enum Poll {
    Token(String),
    Pending,
    SlowDown,
}

#[derive(Deserialize)]
struct Raw {
    device_code: Option<String>,
    user_code: Option<String>,
    verification_uri: Option<String>,
    expires_in: Option<u64>,
    interval: Option<u64>,
    access_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

fn unexpected() -> GithubError {
    GithubError::new(
        GithubErrorCode::Other,
        "Réponse de GitHub inattendue, réessayez",
    )
}

fn read(body: &str) -> Result<Raw, GithubError> {
    serde_json::from_str(body).map_err(|_| unexpected())
}

/// Erreur renvoyée par GitHub (champ `error`), hors attentes du sondage.
fn github_error(error: &str, description: Option<String>) -> GithubError {
    match error {
        "expired_token" => GithubError::new(GithubErrorCode::Expired, "Code expiré, recommencez"),
        "access_denied" => {
            GithubError::new(GithubErrorCode::Denied, "Connexion refusée sur GitHub")
        }
        "device_flow_disabled" | "incorrect_client_credentials" => GithubError::new(
            GithubErrorCode::NotConfigured,
            "Connexion GitHub mal configurée (voir docs/comptes.md)",
        ),
        _ => GithubError::new(
            GithubErrorCode::Other,
            description.unwrap_or_else(|| format!("Erreur GitHub : {error}")),
        ),
    }
}

pub fn parse_device_code(status: u16, body: &str) -> Result<DeviceCode, GithubError> {
    let raw = read(body)?;
    if let Some(error) = raw.error {
        return Err(github_error(&error, raw.error_description));
    }
    match raw {
        Raw {
            device_code: Some(device_code),
            user_code: Some(user_code),
            verification_uri: Some(verification_uri),
            expires_in: Some(expires_in),
            ..
        } if status == 200 => Ok(DeviceCode {
            device_code,
            user_code,
            verification_uri,
            expires_in,
            interval: raw.interval.unwrap_or(5),
        }),
        _ => Err(unexpected()),
    }
}

pub fn parse_poll(status: u16, body: &str) -> Result<Poll, GithubError> {
    let raw = read(body)?;
    match (raw.access_token, raw.error) {
        (Some(token), None) if status == 200 && !token.is_empty() => Ok(Poll::Token(token)),
        (_, Some(e)) if e == "authorization_pending" => Ok(Poll::Pending),
        (_, Some(e)) if e == "slow_down" => Ok(Poll::SlowDown),
        (_, Some(e)) => Err(github_error(&e, raw.error_description)),
        _ => Err(unexpected()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_lu() {
        let d = parse_device_code(
            200,
            r#"{"device_code":"dc","user_code":"WDJB-MJHT","verification_uri":"https://github.com/login/device","expires_in":899,"interval":5}"#,
        )
        .unwrap();
        assert_eq!((d.user_code.as_str(), d.interval), ("WDJB-MJHT", 5));
        assert_eq!(d.device_code, "dc");
    }
    #[test]
    fn flux_desactive() {
        assert_eq!(
            parse_device_code(200, r#"{"error":"device_flow_disabled"}"#)
                .unwrap_err()
                .code,
            GithubErrorCode::NotConfigured
        );
    }
    #[test]
    fn code_reponse_illisible() {
        assert_eq!(
            parse_device_code(500, "oops").unwrap_err().code,
            GithubErrorCode::Other
        );
    }
    #[test]
    fn attente() {
        assert_eq!(
            parse_poll(200, r#"{"error":"authorization_pending"}"#).unwrap(),
            Poll::Pending
        );
        assert_eq!(
            parse_poll(200, r#"{"error":"slow_down","interval":10}"#).unwrap(),
            Poll::SlowDown
        );
    }
    #[test]
    fn jeton() {
        assert_eq!(
            parse_poll(
                200,
                r#"{"access_token":"gho_x","token_type":"bearer","scope":"repo"}"#
            )
            .unwrap(),
            Poll::Token("gho_x".into())
        );
    }
    #[test]
    fn fins() {
        assert_eq!(
            parse_poll(200, r#"{"error":"expired_token"}"#)
                .unwrap_err()
                .code,
            GithubErrorCode::Expired
        );
        assert_eq!(
            parse_poll(200, r#"{"error":"access_denied"}"#)
                .unwrap_err()
                .code,
            GithubErrorCode::Denied
        );
        assert_eq!(
            parse_poll(502, "<html>").unwrap_err().code,
            GithubErrorCode::Other
        );
    }
}
