use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter};

use crate::overlay;

const SHOW_ID: &str = "show";
const SETTINGS_ID: &str = "settings";
const QUIT_ID: &str = "quit";

fn show(app: &AppHandle) {
    // Toujours un affichage, jamais une bascule : si l'overlay vient d'être masqué par la
    // perte du focus (ouverture du menu), « Afficher » doit bien le faire réapparaître.
    if let Err(e) = overlay::show(app) {
        eprintln!("Affichage de l'overlay impossible : {e}");
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, SHOW_ID, "Afficher Quartz", true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, SETTINGS_ID, "Paramètres", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, QUIT_ID, "Quitter", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &settings_item, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id("quartz")
        .tooltip("Quartz")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            SHOW_ID => show(app),
            SETTINGS_ID => {
                show(app);
                if let Err(e) = app.emit("open-section", "settings") {
                    eprintln!("Ouverture des paramètres impossible : {e}");
                }
            }
            QUIT_ID => {
                // Le front enregistre la note ouverte puis appelle `quit_app` ; sortie forcée
                // au bout de 2 s s'il ne répond pas.
                if let Err(e) = app.emit("quit-requested", ()) {
                    eprintln!("Demande de sortie non émise : {e}");
                    app.exit(0);
                }
                let app = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(2));
                    app.exit(0);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
