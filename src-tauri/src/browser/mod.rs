//! Navigateur intégré (étape 7a) : une page web enfant posée sur la zone de contenu de
//! l'overlay. Linux seulement (seule plateforme testée) ; ailleurs, l'interface ouvre le
//! navigateur système (`browser_supported` renvoie faux).

pub mod logic;

#[tauri::command]
pub fn browser_supported() -> bool {
    cfg!(target_os = "linux")
}

#[cfg(target_os = "linux")]
pub use page::*;

#[cfg(target_os = "linux")]
mod page {
    use std::sync::atomic::{AtomicBool, Ordering};

    use serde::Serialize;
    use tauri::webview::{DownloadEvent, NewWindowResponse};
    use tauri::{
        AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview, WebviewBuilder,
        WebviewUrl,
    };

    use super::logic::{self, CrashAction};

    const LABEL: &str = "browser";

    /// Média de la page ; coupé pour le reste de la session après un plantage.
    pub struct BrowserState {
        media: AtomicBool,
    }

    impl Default for BrowserState {
        fn default() -> Self {
            Self {
                media: AtomicBool::new(true),
            }
        }
    }

    #[derive(Serialize, Clone)]
    struct Loading {
        loading: bool,
        url: String,
    }

    #[derive(Serialize, Clone)]
    struct UrlChange {
        url: String,
        provisional: bool,
    }

    #[derive(Serialize, Clone)]
    struct Download {
        name: String,
        ok: bool,
    }

    fn err(e: impl std::fmt::Display) -> String {
        e.to_string()
    }

    fn parse(url: &str) -> Result<url::Url, String> {
        url.parse().map_err(|e: url::ParseError| e.to_string())
    }

    fn page(app: &AppHandle) -> Option<Webview> {
        app.get_webview(LABEL)
    }

    fn place(wv: &Webview, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
        wv.set_position(LogicalPosition::new(x, y)).map_err(err)?;
        wv.set_size(LogicalSize::new(w, h)).map_err(err)
    }

    /// Affiche la page sur la zone donnée (en pixels logiques de la fenêtre) ; la crée au
    /// premier appel. Navigue vers `url` s'il est donné.
    #[tauri::command]
    pub fn browser_show(
        app: AppHandle,
        url: Option<String>,
        x: f64,
        y: f64,
        w: f64,
        h: f64,
    ) -> Result<(), String> {
        if let Some(wv) = page(&app) {
            place(&wv, x, y, w, h)?;
            wv.show().map_err(err)?;
            if let Some(u) = url {
                wv.navigate(parse(&u)?).map_err(err)?;
            }
            return Ok(());
        }
        // Rien à afficher tant qu'aucune adresse n'a été ouverte.
        let Some(u) = url else { return Ok(()) };
        create(&app, parse(&u)?, x, y, w, h)
    }

    fn create(
        app: &AppHandle,
        url: url::Url,
        x: f64,
        y: f64,
        w: f64,
        h: f64,
    ) -> Result<(), String> {
        let window = app
            .get_window(crate::overlay::MAIN)
            .ok_or("Fenêtre de Quartz introuvable")?;
        let data = app
            .path()
            .app_local_data_dir()
            .map_err(err)?
            .join("browser");
        let downloads = app.path().download_dir().ok();
        let (a_nav, a_new, a_title, a_dl) = (app.clone(), app.clone(), app.clone(), app.clone());
        let builder = WebviewBuilder::new(LABEL, WebviewUrl::External(url))
            .data_directory(data)
            .initialization_script(logic::KEY_SCRIPT)
            .on_navigation(move |u| match logic::relayed_key(u.as_str()) {
                Some(name) => {
                    // Palette, adresse : le clavier revient à l'interface de Quartz.
                    if matches!(name, "palette" | "address")
                        && let Some(main) = a_nav.get_webview(crate::overlay::MAIN)
                    {
                        let _ = main.set_focus();
                    }
                    let _ = a_nav.emit("browser://key", name);
                    false
                }
                None => true,
            })
            // `target=_blank`, `window.open` : dans la même page.
            .on_new_window(move |u, _| {
                let app = a_new.clone();
                let _ = a_new.run_on_main_thread(move || {
                    if let Some(wv) = page(&app) {
                        let _ = wv.navigate(u);
                    }
                });
                NewWindowResponse::Deny
            })
            .on_document_title_changed(move |_, title| {
                let _ = a_title.emit("browser://title", title);
            })
            .on_download(move |_, ev| {
                match ev {
                    DownloadEvent::Requested { url, destination } => {
                        let Some(dir) = downloads.as_deref() else {
                            return false;
                        };
                        let name = destination
                            .file_name()
                            .and_then(|n| n.to_str())
                            .filter(|n| !n.is_empty())
                            .map(str::to_string)
                            .or_else(|| url.path_segments()?.next_back().map(str::to_string))
                            .unwrap_or_default();
                        *destination = logic::download_path(dir, &name, |p| p.exists());
                    }
                    DownloadEvent::Finished { url, path, success } => {
                        let name = path
                            .as_deref()
                            .and_then(|p| p.file_name())
                            .and_then(|n| n.to_str())
                            .map(str::to_string)
                            .unwrap_or_else(|| url.to_string());
                        let _ = a_dl.emit("browser://download", Download { name, ok: success });
                    }
                    _ => {}
                }
                true
            });
        let wv = window
            .add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(w, h))
            .map_err(err)?;
        watch(app, &wv);
        Ok(())
    }

    /// Signaux WebKit : adresse courante (redirections, applications à une page) et plantage
    /// du processus de la page.
    fn watch(app: &AppHandle, wv: &Webview) {
        use webkit2gtk::WebViewExt;
        let app = app.clone();
        let _ = wv.with_webview(move |p| {
            let w = p.inner();
            // Début et fin de chargement pris sur WebKit : `on_page_load` de Tauri n'annonce le
            // début qu'après les redirections, trop tard pour l'historique.
            // Phase provisoire (entre le début du chargement et la validation de la page) : un
            // changement d'adresse y est une redirection, pas une nouvelle page.
            let provisional = std::rc::Rc::new(std::cell::Cell::new(false));
            let a_load = app.clone();
            let p_load = provisional.clone();
            w.connect_load_changed(move |w, ev| {
                let loading = match ev {
                    webkit2gtk::LoadEvent::Started => {
                        p_load.set(true);
                        true
                    }
                    webkit2gtk::LoadEvent::Committed => {
                        p_load.set(false);
                        return;
                    }
                    webkit2gtk::LoadEvent::Finished => {
                        p_load.set(false);
                        false
                    }
                    _ => return,
                };
                let url = w.uri().map(|u| u.to_string()).unwrap_or_default();
                let _ = a_load.emit("browser://loading", Loading { loading, url });
            });
            let a_uri = app.clone();
            w.connect_uri_notify(move |w| {
                if let Some(uri) = w.uri().filter(|u| !u.is_empty()) {
                    let _ = a_uri.emit(
                        "browser://url",
                        UrlChange {
                            url: uri.to_string(),
                            provisional: provisional.get(),
                        },
                    );
                }
            });
            w.connect_web_process_terminated(move |w, reason| {
                eprintln!("Page du navigateur arrêtée : {reason:?}");
                let state = app.state::<BrowserState>();
                match logic::on_crash(state.media.load(Ordering::SeqCst)) {
                    CrashAction::ReloadWithoutMedia => {
                        use webkit2gtk::SettingsExt;
                        state.media.store(false, Ordering::SeqCst);
                        if let Some(s) = w.settings() {
                            s.set_enable_media(false);
                        }
                        w.reload();
                        let _ = app.emit("browser://media-off", ());
                    }
                    CrashAction::ShowError => {
                        let _ = app.emit("browser://crashed", ());
                    }
                }
            });
        });
    }

    #[tauri::command]
    pub fn browser_hide(app: AppHandle) -> Result<(), String> {
        match page(&app) {
            Some(wv) => wv.hide().map_err(err),
            None => Ok(()),
        }
    }

    #[tauri::command]
    pub fn browser_navigate(app: AppHandle, url: String) -> Result<(), String> {
        match page(&app) {
            Some(wv) => wv.navigate(parse(&url)?).map_err(err),
            None => Err("Aucune page ouverte".into()),
        }
    }

    #[tauri::command]
    pub fn browser_reload(app: AppHandle) -> Result<(), String> {
        match page(&app) {
            Some(wv) => wv.reload().map_err(err),
            None => Ok(()),
        }
    }

    #[tauri::command]
    pub fn browser_focus(app: AppHandle) -> Result<(), String> {
        match page(&app) {
            Some(wv) => wv.set_focus().map_err(err),
            None => Ok(()),
        }
    }
}
