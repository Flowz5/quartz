use serde::Serialize;

/// Session Wayland : aucun raccourci global possible côté appli, c'est le compositeur
/// qui doit lancer `quartz --toggle`.
pub fn is_wayland(xdg_session_type: Option<&str>, wayland_display: Option<&str>) -> bool {
    xdg_session_type.is_some_and(|t| t.eq_ignore_ascii_case("wayland"))
        || wayland_display.is_some_and(|d| !d.is_empty())
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Compositor {
    Hyprland,
    Gnome,
    Kde,
    Other,
}

pub fn detect_compositor(
    hyprland_signature: Option<&str>,
    current_desktop: Option<&str>,
) -> Compositor {
    if hyprland_signature.is_some_and(|s| !s.is_empty()) {
        return Compositor::Hyprland;
    }
    let desktop = current_desktop.unwrap_or("").to_ascii_uppercase();
    if desktop.contains("GNOME") {
        Compositor::Gnome
    } else if desktop.contains("KDE") {
        Compositor::Kde
    } else {
        Compositor::Other
    }
}

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok()
}

/// Session courante sous Wayland ?
pub fn current_is_wayland() -> bool {
    is_wayland(
        env("XDG_SESSION_TYPE").as_deref(),
        env("WAYLAND_DISPLAY").as_deref(),
    )
}

pub fn current_compositor() -> Compositor {
    detect_compositor(
        env("HYPRLAND_INSTANCE_SIGNATURE").as_deref(),
        env("XDG_CURRENT_DESKTOP").as_deref(),
    )
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub wayland: bool,
    pub compositor: Compositor,
    pub default_shortcut: String,
}

#[tauri::command]
pub fn session_info() -> SessionInfo {
    SessionInfo {
        wayland: current_is_wayland(),
        compositor: current_compositor(),
        default_shortcut: crate::shortcut::default_shortcut(std::env::consts::OS).to_string(),
    }
}

/// WebKitGTK + pilote NVIDIA : écran blanc possible avec le rendu DMA-BUF.
/// On désactive ce rendu sauf si l'utilisateur a déjà choisi lui-même.
pub fn needs_dmabuf_workaround(nvidia_present: bool, already_set: bool) -> bool {
    nvidia_present && !already_set
}

/// À appeler au tout début de `run()`, avant le moindre thread.
#[cfg(target_os = "linux")]
pub fn apply_dmabuf_workaround() {
    const VAR: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
    let nvidia = std::path::Path::new("/proc/driver/nvidia").exists();
    if needs_dmabuf_workaround(nvidia, std::env::var_os(VAR).is_some()) {
        // SAFETY : appelé avant la création de tout thread (début de `run`).
        unsafe { std::env::set_var(VAR, "1") };
    }
}

#[cfg(not(target_os = "linux"))]
pub fn apply_dmabuf_workaround() {}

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
    fn nvidia_sans_variable() {
        assert!(needs_dmabuf_workaround(true, false));
    }
    #[test]
    fn nvidia_variable_deja_definie() {
        assert!(!needs_dmabuf_workaround(true, true));
    }
    #[test]
    fn sans_nvidia() {
        assert!(!needs_dmabuf_workaround(false, false));
    }
    #[test]
    fn hyprland() {
        assert_eq!(
            detect_compositor(Some("abc"), Some("Hyprland")),
            Compositor::Hyprland
        );
    }
    #[test]
    fn gnome() {
        assert_eq!(
            detect_compositor(None, Some("ubuntu:GNOME")),
            Compositor::Gnome
        );
    }
    #[test]
    fn kde() {
        assert_eq!(detect_compositor(None, Some("KDE")), Compositor::Kde);
    }
    #[test]
    fn autre() {
        assert_eq!(detect_compositor(None, None), Compositor::Other);
    }
}
