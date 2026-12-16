mod browser;
mod github;
mod google;
mod hyprland;
mod keyring;
mod launch;
mod overlay;
mod project_create;
mod project_files;
mod project_git;
mod projects;
mod session;
mod settings;
mod shortcut;
mod textfile;
mod tray;
mod update;
mod vault;

use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    session::apply_dmabuf_workaround();
    tauri::Builder::default()
        // Doit rester le premier plugin enregistré.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Err(e) = launch::on_second_launch(app, &args) {
                eprintln!("Affichage de l'overlay impossible : {e}");
            }
        }))
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            #[cfg(windows)]
            if let Some(win) = app.get_webview_window(overlay::MAIN) {
                if let Err(e) = window_vibrancy::apply_acrylic(&win, Some((22, 21, 26, 200))) {
                    eprintln!("Effet acrylique indisponible : {e}");
                }
            }
            let (machine, first_run) = settings::load(app.handle());
            app.manage(settings::SettingsState(std::sync::Mutex::new(machine)));
            app.manage(settings::BlurSuppressed::default());
            app.manage(google::commands::GoogleState::default());
            app.manage(github::commands::GithubState::default());
            app.manage(vault::watch::VaultWatch::default());
            #[cfg(target_os = "linux")]
            app.manage(browser::BrowserState::default());
            settings::init_autostart(app.handle(), first_run);
            tray::create(app.handle())?;
            let wanted = shortcut::effective_shortcut(
                settings::current(app.handle()).shortcut.as_deref(),
                std::env::consts::OS,
            );
            if let Err(e) = shortcut::register(app.handle(), &wanted) {
                eprintln!("Raccourci {wanted} non enregistré : {e}");
            }
            let args: Vec<String> = std::env::args().collect();
            if let Err(e) = launch::on_first_launch(app.handle(), &args) {
                eprintln!("Affichage de l'overlay impossible : {e}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // L'overlay se masque quand il perd le focus (clic ailleurs, changement de fenêtre).
            // La décision est différée : un toggle rapide a pu le réafficher et lui rendre le
            // focus pendant que cet événement attendait dans la file.
            if window.label() == overlay::MAIN && matches!(event, WindowEvent::Focused(false)) {
                let window = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(80));
                    let target = window.clone();
                    let _ = window.run_on_main_thread(move || {
                        let visible = target.is_visible().unwrap_or(false);
                        let focused = target.is_focused().unwrap_or(false);
                        if settings::blur_should_hide(target.app_handle())
                            && overlay::should_hide_on_blur(visible, focused)
                        {
                            let _ = target.hide();
                        }
                    });
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            github::commands::github_cancel,
            github::commands::github_device_code,
            github::commands::github_sign_out,
            github::commands::github_status,
            github::commands::github_token,
            github::commands::github_wait,
            google::commands::google_access_token,
            google::commands::google_cancel,
            google::commands::google_sign_in,
            google::commands::google_sign_out,
            google::commands::google_status,
            overlay::hide_overlay,
            overlay::quit_app,
            settings::get_machine_settings,
            settings::set_hide_on_blur,
            settings::set_autostart,
            settings::set_paths,
            settings::set_project_path,
            settings::suppress_blur,
            browser::browser_supported,
            #[cfg(target_os = "linux")]
            browser::browser_show,
            #[cfg(target_os = "linux")]
            browser::browser_hide,
            #[cfg(target_os = "linux")]
            browser::browser_navigate,
            #[cfg(target_os = "linux")]
            browser::browser_reload,
            #[cfg(target_os = "linux")]
            browser::browser_focus,
            #[cfg(target_os = "linux")]
            browser::browser_back,
            #[cfg(target_os = "linux")]
            browser::browser_forward,
            update::update_info,
            update::update_latest,
            project_create::create_dir,
            project_create::create_init,
            project_create::create_origin,
            project_create::create_push,
            project_files::project_files,
            project_files::project_list_dir,
            project_files::project_open_file,
            project_files::project_read,
            project_files::project_stat,
            project_files::project_write,
            project_git::project_fetch,
            project_git::project_git,
            projects::projects_check,
            projects::projects_clone,
            projects::projects_open_dir,
            projects::projects_remote,
            projects::projects_scan,
            session::session_info,
            shortcut::set_shortcut,
            vault::commands::vault_append_inbox,
            vault::commands::vault_create_dir,
            vault::commands::vault_create_note,
            vault::commands::vault_list,
            vault::commands::vault_open,
            vault::commands::vault_read,
            vault::commands::vault_trash,
            vault::commands::vault_write
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
