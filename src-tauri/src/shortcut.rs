use std::str::FromStr;

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::overlay;
use crate::settings::{self, MachineSettings};

/// Session Wayland : aucun raccourci global possible côté appli, c'est le compositeur
/// qui doit lancer `quartz --toggle`.
pub fn is_wayland(xdg_session_type: Option<&str>, wayland_display: Option<&str>) -> bool {
    xdg_session_type.is_some_and(|t| t.eq_ignore_ascii_case("wayland"))
        || wayland_display.is_some_and(|d| !d.is_empty())
}

/// Raccourci par défaut selon l'OS (`std::env::consts::OS`).
pub fn default_shortcut(os: &str) -> &'static str {
    match os {
        "windows" => "Ctrl+Alt+Space",
        _ => "Ctrl+Super+Space",
    }
}

/// Raccourci réellement utilisé : celui des réglages, sinon le défaut de l'OS.
pub fn effective_shortcut(configured: Option<&str>, os: &str) -> String {
    configured.unwrap_or_else(|| default_shortcut(os)).to_string()
}

/// Vérifie la syntaxe avec le parseur du plugin (`Ctrl+Super+Space`, `Alt+KeyK`…).
pub fn validate_shortcut(s: &str) -> Result<(), String> {
    Shortcut::from_str(s)
        .map(|_| ())
        .map_err(|e| format!("Raccourci invalide : {e}"))
}

fn on_wayland() -> bool {
    let session = std::env::var("XDG_SESSION_TYPE").ok();
    let display = std::env::var("WAYLAND_DISPLAY").ok();
    is_wayland(session.as_deref(), display.as_deref())
}

/// Enregistre `shortcut` comme raccourci global de bascule. Ne fait rien sous Wayland.
pub fn register(app: &AppHandle, shortcut: &str) -> Result<(), String> {
    if on_wayland() {
        eprintln!(
            "Wayland détecté : associez « quartz --toggle » à un raccourci de votre compositeur"
        );
        return Ok(());
    }
    app.global_shortcut()
        .on_shortcut(shortcut, |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                if let Err(e) = overlay::toggle(app) {
                    eprintln!("Bascule de l'overlay impossible : {e}");
                }
            }
        })
        .map_err(|e| e.to_string())
}

/// Change le raccourci (`None` : défaut de l'OS). En cas d'échec, l'ancien reste actif.
#[tauri::command]
pub fn set_shortcut(app: AppHandle, shortcut: Option<String>) -> Result<MachineSettings, String> {
    let os = std::env::consts::OS;
    let next = effective_shortcut(shortcut.as_deref(), os);
    validate_shortcut(&next)?;
    if !on_wayland() {
        let previous = effective_shortcut(settings::current(&app).shortcut.as_deref(), os);
        app.global_shortcut()
            .unregister_all()
            .map_err(|e| e.to_string())?;
        if let Err(e) = register(&app, &next) {
            if let Err(e2) = register(&app, &previous) {
                eprintln!("Raccourci {previous} non réenregistré : {e2}");
            }
            return Err(format!("Raccourci indisponible : {e}"));
        }
    }
    settings::update(&app, |s| s.shortcut = shortcut)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wayland_par_session() {
        assert!(is_wayland(Some("wayland"), None));
    }
    #[test]
    fn wayland_par_display() {
        assert!(is_wayland(None, Some("wayland-1")));
    }
    #[test]
    fn x11() {
        assert!(!is_wayland(Some("x11"), None));
    }
    #[test]
    fn rien() {
        assert!(!is_wayland(None, None));
    }
    #[test]
    fn defaut_linux() {
        assert_eq!(default_shortcut("linux"), "Ctrl+Super+Space");
    }
    #[test]
    fn configure_prioritaire() {
        assert_eq!(effective_shortcut(Some("Alt+K"), "linux"), "Alt+K");
    }
    #[test]
    fn defaut_si_absent() {
        assert_eq!(effective_shortcut(None, "windows"), "Ctrl+Alt+Space");
    }
    #[test]
    fn valide() {
        assert!(validate_shortcut("Ctrl+Super+Space").is_ok());
    }
    #[test]
    fn invalide() {
        assert!(validate_shortcut("Ctrl+Truc").is_err());
    }
    #[test]
    fn vide_invalide() {
        assert!(validate_shortcut("").is_err());
    }
    #[test]
    fn defaut_windows() {
        assert_eq!(default_shortcut("windows"), "Ctrl+Alt+Space");
    }
}
