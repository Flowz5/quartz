use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::overlay;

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

/// Enregistre le raccourci global (rien sous Wayland). Un échec est journalisé, jamais fatal.
pub fn register(app: &AppHandle) -> Result<(), String> {
    let session = std::env::var("XDG_SESSION_TYPE").ok();
    let display = std::env::var("WAYLAND_DISPLAY").ok();
    if is_wayland(session.as_deref(), display.as_deref()) {
        eprintln!(
            "Wayland détecté : associez « quartz --toggle » à un raccourci de votre compositeur"
        );
        return Ok(());
    }
    let shortcut = default_shortcut(std::env::consts::OS);
    let result = app
        .global_shortcut()
        .on_shortcut(shortcut, |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                if let Err(e) = overlay::toggle(app) {
                    eprintln!("Bascule de l'overlay impossible : {e}");
                }
            }
        });
    if let Err(e) = result {
        eprintln!("Raccourci {shortcut} non enregistré : {e}");
    }
    Ok(())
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
    fn defaut_windows() {
        assert_eq!(default_shortcut("windows"), "Ctrl+Alt+Space");
    }
}
