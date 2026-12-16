use crate::hyprland;
use crate::session::{self, Compositor};

use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Monitor, PhysicalPosition,
    PhysicalSize, Size, Window,
};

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

/// Rectangle logique (x, y, largeur, hauteur) de l'overlay centré sur un écran décrit en
/// coordonnées physiques (position, taille) avec son facteur d'échelle.
pub fn placement(
    monitor_pos: (i32, i32),
    monitor_size: (u32, u32),
    scale: f64,
) -> (f64, f64, f64, f64) {
    let (mx, my) = (monitor_pos.0 as f64 / scale, monitor_pos.1 as f64 / scale);
    let (mw, mh) = (monitor_size.0 as f64 / scale, monitor_size.1 as f64 / scale);
    let (w, h) = overlay_size(mw, mh);
    (mx + (mw - w) / 2.0, my + (mh - h) / 2.0, w, h)
}

/// Décision prise après la perte du focus, une fois les événements en attente traités :
/// on ne masque que si la fenêtre est encore visible et n'a pas récupéré le focus entre-temps.
pub fn should_hide_on_blur(visible: bool, focused: bool) -> bool {
    visible && !focused
}

#[derive(Debug, PartialEq)]
pub enum ToggleAction {
    Show,
    Hide,
}

/// Visible ET focalisée : on masque. Sinon (cachée, ou visible sans focus) : on affiche,
/// pour qu'une fenêtre restée visible derrière une autre soit ramenée devant.
pub fn toggle_action(visible: bool, focused: bool) -> ToggleAction {
    if visible && focused {
        ToggleAction::Hide
    } else {
        ToggleAction::Show
    }
}

/// Fenêtre de l'overlay. `get_window` et non `get_webview_window` : ce dernier renvoie `None`
/// dès qu'une page enfant (navigateur) est ajoutée à la fenêtre.
fn window(app: &AppHandle) -> tauri::Result<Window> {
    app.get_window(MAIN).ok_or(tauri::Error::WindowNotFound)
}

/// Écran sous le curseur, sinon l'écran principal.
fn target_monitor(app: &AppHandle) -> tauri::Result<Option<Monitor>> {
    if let Ok(p) = app.cursor_position()
        && let Ok(Some(m)) = app.monitor_from_point(p.x, p.y)
    {
        return Ok(Some(m));
    }
    app.primary_monitor()
}

/// Dimensionne et centre l'overlay sur l'écran du curseur, l'affiche, lui donne le focus
/// et prévient le front.
pub fn show(app: &AppHandle) -> tauri::Result<()> {
    let win = window(app)?;
    if let Err(e) = fit_to_screen(app, &win) {
        eprintln!("Placement de l'overlay impossible : {e}");
    }
    win.show()?;
    win.unminimize()?;
    win.set_focus()?;
    // Le clavier revient à l'interface de Quartz, même si la page du navigateur l'avait au
    // moment du masquage (sinon GTK la refocalise et la palette ne reçoit rien).
    if let Some(main) = app.get_webview(MAIN) {
        let _ = main.set_focus();
    }
    win.emit(SHOWN_EVENT, ())?;
    Ok(())
}

/// Dimensionne (et place, hors Wayland) l'overlay pour l'écran où il va s'ouvrir.
/// - Hyprland : écran focalisé lu par IPC ; seule la taille est appliquée, la règle
///   `center` du compositeur s'occupe de la position.
/// - Autres Wayland : position du curseur inconnue (tao renvoie 0,0), donc écran d'origine.
/// - X11 / Windows : écran du curseur.
fn fit_to_screen(app: &AppHandle, win: &Window) -> tauri::Result<()> {
    if session::current_is_wayland()
        && session::current_compositor() == Compositor::Hyprland
        && let Some((mw, mh)) = hyprland::query_monitors()
            .as_deref()
            .and_then(hyprland::focused_monitor_logical_size)
    {
        let (w, h) = overlay_size(mw, mh);
        return lock_size(win, LogicalSize::new(w, h).into());
    }
    if let Some(m) = target_monitor(app)? {
        let (x, y, w, h) = placement(
            (m.position().x, m.position().y),
            (m.size().width, m.size().height),
            m.scale_factor(),
        );
        apply_geometry(win, x, y, w, h, m.scale_factor())?;
    }
    Ok(())
}

/// Linux (GTK) : tao reconvertit toute valeur physique avec l'échelle *courante* de la
/// fenêtre, on lui passe donc du logique. Windows : on applique en physique, d'après l'échelle
/// de l'écran cible, la position d'abord pour que le changement de DPI précède le dimensionnement.
fn apply_geometry(win: &Window, x: f64, y: f64, w: f64, h: f64, scale: f64) -> tauri::Result<()> {
    if cfg!(windows) {
        win.set_position(PhysicalPosition::new(
            (x * scale).round() as i32,
            (y * scale).round() as i32,
        ))?;
        lock_size(
            win,
            PhysicalSize::new((w * scale).round() as u32, (h * scale).round() as u32).into(),
        )
    } else {
        lock_size(win, LogicalSize::new(w, h).into())?;
        win.set_position(LogicalPosition::new(x, y))
    }
}

/// Fixe la taille de l'overlay. Les compositeurs Wayland (Hyprland notamment) ignorent une
/// simple demande de taille une fois la fenêtre déjà affichée une fois, mais imposent les
/// contraintes min/max : on pose donc min = max = taille voulue, puis la taille.
fn lock_size(win: &Window, size: Size) -> tauri::Result<()> {
    win.set_min_size(Some(size))?;
    win.set_max_size(Some(size))?;
    win.set_size(size)
}

pub fn hide(app: &AppHandle) -> tauri::Result<()> {
    window(app)?.hide()
}

/// Visible ET focalisée : on masque. Sinon (cachée, ou visible sans focus) : on affiche.
pub fn toggle(app: &AppHandle) -> tauri::Result<()> {
    let win = window(app)?;
    match toggle_action(win.is_visible()?, win.is_focused()?) {
        ToggleAction::Hide => hide(app),
        ToggleAction::Show => show(app),
    }
}

/// Quitte Quartz (entrée « Quitter Quartz » de la palette).
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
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
    fn placement_ecran_echelle_1() {
        assert_eq!(
            placement((0, 0), (1920, 1080), 1.0),
            (288.0, 135.0, 1344.0, 810.0)
        );
    }
    #[test]
    fn placement_ecran_echelle_1_5_decale() {
        // eDP 1920x1080 physiques à 1,5 = 1280x720 logiques, placé à droite d'un écran de 1920.
        assert_eq!(
            placement((2880, 0), (1920, 1080), 1.5),
            (2110.0, 60.0, 900.0, 600.0)
        );
    }
    #[test]
    fn visible_et_focalisee_masque() {
        assert_eq!(toggle_action(true, true), ToggleAction::Hide);
    }
    #[test]
    fn visible_sans_focus_affiche() {
        assert_eq!(toggle_action(true, false), ToggleAction::Show);
    }
    #[test]
    fn cachee_affiche() {
        assert_eq!(toggle_action(false, false), ToggleAction::Show);
    }
    #[test]
    fn masque_si_toujours_sans_focus() {
        assert!(should_hide_on_blur(true, false));
    }
    #[test]
    fn ne_masque_pas_si_refocalisee() {
        assert!(!should_hide_on_blur(true, true));
    }
    #[test]
    fn rien_a_faire_si_deja_cachee() {
        assert!(!should_hide_on_blur(false, false));
    }
    #[test]
    fn ecran_plus_petit_que_le_minimum() {
        assert_eq!(overlay_size(800.0, 500.0), (800.0, 500.0));
    }
}
