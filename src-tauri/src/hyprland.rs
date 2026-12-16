use serde::Deserialize;

#[derive(Deserialize)]
struct Monitor {
    width: f64,
    height: f64,
    scale: f64,
    #[serde(default)]
    transform: i64,
    focused: bool,
}

/// Taille logique de l'écran focalisé d'après la réponse JSON de `j/monitors`.
/// Les transformations impaires (90° et 270°, retournées ou non) inversent largeur et hauteur.
pub fn focused_monitor_logical_size(monitors_json: &str) -> Option<(f64, f64)> {
    let monitors: Vec<Monitor> = serde_json::from_str(monitors_json).ok()?;
    let m = monitors.into_iter().find(|m| m.focused)?;
    if m.scale <= 0.0 {
        return None;
    }
    let (w, h) = (m.width / m.scale, m.height / m.scale);
    Some(if m.transform % 2 == 1 { (h, w) } else { (w, h) })
}

/// Interroge l'IPC de Hyprland (`j/monitors`). `None` si Hyprland ne répond pas.
#[cfg(unix)]
pub fn query_monitors() -> Option<String> {
    use std::io::{Read, Write};
    use std::os::unix::net::UnixStream;
    use std::time::Duration;

    let runtime = std::env::var("XDG_RUNTIME_DIR").ok()?;
    let signature = std::env::var("HYPRLAND_INSTANCE_SIGNATURE").ok()?;
    let path = format!("{runtime}/hypr/{signature}/.socket.sock");
    let mut stream = UnixStream::connect(path).ok()?;
    let timeout = Some(Duration::from_millis(200));
    stream.set_read_timeout(timeout).ok()?;
    stream.set_write_timeout(timeout).ok()?;
    stream.write_all(b"j/monitors").ok()?;
    let mut out = String::new();
    stream.read_to_string(&mut out).ok()?;
    Some(out)
}

#[cfg(not(unix))]
pub fn query_monitors() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    const DEUX: &str = r#"[{"name":"eDP-1","width":1920,"height":1080,"scale":1.5,"transform":0,"focused":true},
                          {"name":"HDMI-A-1","width":1920,"height":1080,"scale":1.0,"transform":0,"focused":false}]"#;

    #[test]
    fn ecran_focalise_a_l_echelle() {
        assert_eq!(focused_monitor_logical_size(DEUX), Some((1280.0, 720.0)));
    }
    #[test]
    fn ecran_tourne() {
        let j = r#"[{"width":1920,"height":1080,"scale":1.0,"transform":1,"focused":true}]"#;
        assert_eq!(focused_monitor_logical_size(j), Some((1080.0, 1920.0)));
    }
    #[test]
    fn aucun_focalise() {
        let j = r#"[{"width":1,"height":1,"scale":1.0,"transform":0,"focused":false}]"#;
        assert_eq!(focused_monitor_logical_size(j), None);
    }
    #[test]
    fn reponse_illisible() {
        assert_eq!(focused_monitor_logical_size("ok"), None);
    }
}
