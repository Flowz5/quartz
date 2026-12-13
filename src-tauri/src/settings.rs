use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_store::StoreExt;

const STORE_FILE: &str = "settings.json";
const STORE_KEY: &str = "machine";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MachineSettings {
    pub shortcut: Option<String>,
    pub autostart: bool,
    pub hide_on_blur: bool,
    pub vault_path: Option<String>,
    pub projects_dir: Option<String>,
}

impl Default for MachineSettings {
    fn default() -> Self {
        Self {
            shortcut: None,
            autostart: true,
            hide_on_blur: true,
            vault_path: None,
            projects_dir: None,
        }
    }
}

/// Réglages machine tenus en mémoire (source de vérité côté Rust).
pub struct SettingsState(pub Mutex<MachineSettings>);

/// Lit la valeur stockée. Renvoie les réglages et `true` s'il n'y avait encore rien
/// (premier lancement). Une valeur illisible donne les valeurs par défaut.
pub fn parse_settings(value: Option<serde_json::Value>) -> (MachineSettings, bool) {
    match value {
        None => (MachineSettings::default(), true),
        Some(v) => match serde_json::from_value(v) {
            Ok(s) => (s, false),
            Err(e) => {
                eprintln!("Réglages illisibles, valeurs par défaut utilisées : {e}");
                (MachineSettings::default(), false)
            }
        },
    }
}

pub fn load(app: &AppHandle) -> (MachineSettings, bool) {
    match app.store(STORE_FILE) {
        Ok(store) => parse_settings(store.get(STORE_KEY)),
        Err(e) => {
            // Fichier JSON invalide : le plugin refuse de l'ouvrir.
            eprintln!("Réglages illisibles, valeurs par défaut utilisées : {e}");
            (MachineSettings::default(), false)
        }
    }
}

pub fn save(app: &AppHandle, s: &MachineSettings) -> Result<(), String> {
    let store = app.store(STORE_FILE).map_err(|e| e.to_string())?;
    store.set(
        STORE_KEY,
        serde_json::to_value(s).map_err(|e| e.to_string())?,
    );
    store.save().map_err(|e| e.to_string())
}

/// Modifie les réglages en mémoire et les sauvegarde. Renvoie les réglages à jour.
pub fn update(
    app: &AppHandle,
    f: impl FnOnce(&mut MachineSettings),
) -> Result<MachineSettings, String> {
    let state = app
        .try_state::<SettingsState>()
        .ok_or("Réglages non chargés")?;
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    let mut next = guard.clone();
    f(&mut next);
    save(app, &next)?;
    *guard = next.clone();
    Ok(next)
}

/// Réglages courants ; les valeurs par défaut si l'état n'est pas encore enregistré
/// (événement de fenêtre reçu avant la fin du `setup`).
pub fn current(app: &AppHandle) -> MachineSettings {
    app.try_state::<SettingsState>()
        .and_then(|st| st.0.lock().ok().map(|g| g.clone()))
        .unwrap_or_default()
}

#[tauri::command]
pub fn get_machine_settings(state: State<SettingsState>) -> MachineSettings {
    state.0.lock().map(|g| g.clone()).unwrap_or_default()
}

/// Valeur de démarrage automatique à appliquer au premier lancement (activé par défaut,
/// sauf en build de debug pour ne pas inscrire un binaire de développement).
pub fn initial_autostart(first_run: bool, debug_build: bool) -> Option<bool> {
    first_run.then_some(!debug_build)
}

fn apply_autostart(app: &AppHandle, value: bool) -> Result<(), String> {
    let launcher = app.autolaunch();
    let result = if value {
        launcher.enable()
    } else {
        launcher.disable()
    };
    result.map_err(|e| format!("Démarrage automatique impossible à régler : {e}"))
}

/// Au premier lancement, applique et sauvegarde le réglage par défaut.
pub fn init_autostart(app: &AppHandle, first_run: bool) {
    if let Some(value) = initial_autostart(first_run, cfg!(debug_assertions)) {
        let result = apply_autostart(app, value).and_then(|_| update(app, |s| s.autostart = value));
        if let Err(e) = result {
            eprintln!("{e}");
        }
    }
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, value: bool) -> Result<MachineSettings, String> {
    apply_autostart(&app, value)?;
    update(&app, |s| s.autostart = value)
}

#[tauri::command]
pub fn set_paths(
    app: AppHandle,
    vault_path: Option<String>,
    projects_dir: Option<String>,
) -> Result<MachineSettings, String> {
    update(&app, |s| {
        s.vault_path = vault_path;
        s.projects_dir = projects_dir;
    })
}

#[tauri::command]
pub fn set_hide_on_blur(app: AppHandle, value: bool) -> Result<MachineSettings, String> {
    update(&app, |s| s.hide_on_blur = value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn absent_premier_lancement() {
        assert_eq!(parse_settings(None), (MachineSettings::default(), true));
    }
    #[test]
    fn objet_vide_valeurs_par_defaut() {
        assert_eq!(
            parse_settings(Some(json!({}))),
            (MachineSettings::default(), false)
        );
    }
    #[test]
    fn champs_partiels() {
        let (s, _) = parse_settings(Some(json!({ "hideOnBlur": false, "vaultPath": "/v" })));
        assert!(!s.hide_on_blur);
        assert_eq!(s.vault_path.as_deref(), Some("/v"));
        assert!(s.autostart);
    }
    #[test]
    fn champ_de_mauvais_type_donne_les_defauts() {
        assert_eq!(
            parse_settings(Some(json!({ "autostart": "oui" }))).0,
            MachineSettings::default()
        );
    }
    #[test]
    fn champ_inconnu_ignore() {
        assert_eq!(
            parse_settings(Some(json!({ "foo": 1 }))).0,
            MachineSettings::default()
        );
    }
    #[test]
    fn premier_lancement_release() {
        assert_eq!(initial_autostart(true, false), Some(true));
    }
    #[test]
    fn premier_lancement_debug() {
        assert_eq!(initial_autostart(true, true), Some(false));
    }
    #[test]
    fn lancements_suivants() {
        assert_eq!(initial_autostart(false, false), None);
    }
    #[test]
    fn defauts() {
        let d = MachineSettings::default();
        assert!(d.autostart && d.hide_on_blur && d.shortcut.is_none());
    }
}
