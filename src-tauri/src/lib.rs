mod launch;
mod overlay;
mod shortcut;
mod tray;

use tauri::WindowEvent;
#[cfg(windows)]
use tauri::Manager;

// Commande de démo, retirée avec le contenu de démo à la Task 7.
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Doit rester le premier plugin enregistré.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Err(e) = launch::on_second_launch(app, &args) {
                eprintln!("Affichage de l'overlay impossible : {e}");
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(windows)]
            if let Some(win) = app.get_webview_window(overlay::MAIN) {
                if let Err(e) = window_vibrancy::apply_acrylic(&win, Some((22, 21, 26, 200))) {
                    eprintln!("Effet acrylique indisponible : {e}");
                }
            }
            tray::create(app.handle())?;
            shortcut::register(app.handle())?;
            let args: Vec<String> = std::env::args().collect();
            if let Err(e) = launch::on_first_launch(app.handle(), &args) {
                eprintln!("Affichage de l'overlay impossible : {e}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // L'overlay se masque dès qu'il perd le focus (clic ailleurs, changement de fenêtre).
            if window.label() == overlay::MAIN {
                if let WindowEvent::Focused(false) = event {
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![greet, overlay::hide_overlay])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
