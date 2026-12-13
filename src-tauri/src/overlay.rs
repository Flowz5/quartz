use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

/// Libellé de la fenêtre overlay dans tauri.conf.json.
pub const MAIN: &str = "main";
/// Événement émis vers le front à chaque affichage.
pub const SHOWN_EVENT: &str = "overlay-shown";

/// Taille logique de l'overlay pour un écran de `monitor_w` × `monitor_h` (logique) :
/// 70 % × 75 %, bornée à [900×600, 1400×900], sans jamais dépasser l'écran.
pub fn overlay_size(monitor_w: f64, monitor_h: f64) -> (f64, f64) {
    // `* 7.0 / 10.0` plutôt que `* 0.7` : résultats exacts sur les tailles d'écran courantes.
    let w = (monitor_w * 7.0 / 10.0).clamp(900.0, 1400.0).min(monitor_w);
    let h = (monitor_h * 3.0 / 4.0).clamp(600.0, 900.0).min(monitor_h);
    (w, h)
}

fn window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    app.get_webview_window(MAIN).ok_or(tauri::Error::WindowNotFound)
}

/// Écran sous le curseur, sinon l'écran principal.
fn target_monitor(app: &AppHandle) -> tauri::Result<Option<Monitor>> {
    if let Ok(p) = app.cursor_position() {
        if let Ok(Some(m)) = app.monitor_from_point(p.x, p.y) {
            return Ok(Some(m));
        }
    }
    app.primary_monitor()
}

/// Dimensionne et centre l'overlay sur l'écran du curseur, l'affiche, lui donne le focus
/// et prévient le front.
pub fn show(app: &AppHandle) -> tauri::Result<()> {
    let win = window(app)?;
    if let Some(m) = target_monitor(app)? {
        // Calcul en logique (taille de l'écran / facteur d'échelle), application en physique
        // pour ne pas dépendre du facteur d'échelle courant de la fenêtre (multi-écrans).
        let scale = m.scale_factor();
        let (mw, mh) = (m.size().width as f64, m.size().height as f64);
        let (lw, lh) = overlay_size(mw / scale, mh / scale);
        let (pw, ph) = ((lw * scale).round(), (lh * scale).round());
        let x = m.position().x as f64 + (mw - pw) / 2.0;
        let y = m.position().y as f64 + (mh - ph) / 2.0;
        win.set_size(PhysicalSize::new(pw as u32, ph as u32))?;
        win.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32))?;
    }
    win.show()?;
    win.unminimize()?;
    win.set_focus()?;
    win.emit(SHOWN_EVENT, ())?;
    Ok(())
}

pub fn hide(app: &AppHandle) -> tauri::Result<()> {
    window(app)?.hide()
}

/// Visible ET focalisée : on masque. Sinon (cachée, ou visible sans focus) : on affiche.
pub fn toggle(app: &AppHandle) -> tauri::Result<()> {
    let win = window(app)?;
    if win.is_visible()? && win.is_focused()? {
        hide(app)
    } else {
        show(app)
    }
}

#[tauri::command]
pub fn hide_overlay(app: AppHandle) -> Result<(), String> {
    hide(&app).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taille_ecran_1080p() {
        assert_eq!(overlay_size(1920.0, 1080.0), (1344.0, 810.0));
    }
    #[test]
    fn bornee_au_minimum() {
        assert_eq!(overlay_size(1280.0, 720.0), (900.0, 600.0));
    }
    #[test]
    fn bornee_au_maximum() {
        assert_eq!(overlay_size(3840.0, 2160.0), (1400.0, 900.0));
    }
    #[test]
    fn ecran_plus_petit_que_le_minimum() {
        assert_eq!(overlay_size(800.0, 500.0), (800.0, 500.0));
    }
}
