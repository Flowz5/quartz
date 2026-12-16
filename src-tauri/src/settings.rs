use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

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
    /// Chemin local de chaque projet sur cette machine (id du projet → chemin absolu).
    pub project_paths: HashMap<String, String>,
}

impl Default for MachineSettings {
    fn default() -> Self {
        Self {
            shortcut: None,
            autostart: true,
            hide_on_blur: true,
            vault_path: None,
            projects_dir: None,
            project_paths: HashMap::new(),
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

/// Interprète la lecture de `settings.json`. Seul un fichier **absent** est un premier
/// lancement : un fichier illisible (tronqué, édité à la main) donne les valeurs par défaut
/// sans réappliquer les réglages de premier lancement (démarrage automatique notamment).
pub fn interpret_load(
    file_exists: bool,
    loaded: Result<Option<serde_json::Value>, String>,
) -> (MachineSettings, bool) {
    if !file_exists {
        return (MachineSettings::default(), true);
    }
    match loaded {
        Err(e) => {
            eprintln!("Réglages illisibles, valeurs par défaut utilisées : {e}");
            (MachineSettings::default(), false)
        }
        Ok(None) => (MachineSettings::default(), false),
        Ok(value) => parse_settings(value),
    }
}

/// La perte du focus masque l'overlay si l'option est active et qu'aucun dialogue de Quartz
/// (sélecteur de dossier) n'est ouvert.
pub fn blur_hides(hide_on_blur: bool, suppressed: bool) -> bool {
    hide_on_blur && !suppressed
}

/// Vrai pendant qu'un dialogue système ouvert par Quartz a le focus.
#[derive(Default)]
pub struct BlurSuppressed(pub AtomicBool);

#[tauri::command]
pub fn suppress_blur(state: State<BlurSuppressed>, value: bool) {
    state.0.store(value, Ordering::SeqCst);
}

/// Faut-il masquer l'overlay après une perte de focus ? Lu au moment de la décision.
pub fn blur_should_hide(app: &AppHandle) -> bool {
    let suppressed = app
        .try_state::<BlurSuppressed>()
        .is_some_and(|s| s.0.load(Ordering::SeqCst));
    blur_hides(current(app).hide_on_blur, suppressed)
}

pub fn load(app: &AppHandle) -> (MachineSettings, bool) {
    let exists = app
        .path()
        .app_data_dir()
        .map(|d| d.join(STORE_FILE).exists())
        .unwrap_or(false);
    let loaded = app
        .store(STORE_FILE)
        .map_err(|e| e.to_string())
        .and_then(|store| {
            // À l'ouverture, le plugin ignore une erreur de lecture et renvoie un store vide :
            // on relit explicitement pour la voir.
            if exists {
                store.reload().map_err(|e| e.to_string())?;
            }
            Ok(store.get(STORE_KEY))
        });
    interpret_load(exists, loaded)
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

/// Enregistre (ou efface, avec `None`) le chemin local d'un projet sur cette machine.
#[tauri::command]
pub fn set_project_path(
    app: AppHandle,
    id: String,
    path: Option<String>,
) -> Result<MachineSettings, String> {
    update(&app, |s| match path {
        Some(p) => {
            s.project_paths.insert(id, p);
        }
        None => {
            s.project_paths.remove(&id);
        }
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
    fn chemins_de_projets_par_defaut_vides() {
        assert!(parse_settings(Some(json!({}))).0.project_paths.is_empty());
    }
    #[test]
    fn chemins_de_projets_lus() {
        let (s, _) = parse_settings(Some(json!({"projectPaths": {"p1": "/x"}})));
        assert_eq!(s.project_paths.get("p1").map(String::as_str), Some("/x"));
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
    fn fichier_absent_premier_lancement() {
        assert_eq!(
            interpret_load(false, Ok(None)),
            (MachineSettings::default(), true)
        );
    }
    #[test]
    fn fichier_illisible_pas_un_premier_lancement() {
        assert_eq!(
            interpret_load(true, Err("JSON invalide".into())),
            (MachineSettings::default(), false)
        );
    }
    #[test]
    fn fichier_sans_cle_pas_un_premier_lancement() {
        assert_eq!(
            interpret_load(true, Ok(None)),
            (MachineSettings::default(), false)
        );
    }
    #[test]
    fn fichier_valide_lu() {
        let (s, first) = interpret_load(true, Ok(Some(json!({ "autostart": false }))));
        assert!(!s.autostart);
        assert!(!first);
    }
    #[test]
    fn masque_si_option_et_pas_suspendu() {
        assert!(blur_hides(true, false));
    }
    #[test]
    fn ne_masque_pas_pendant_un_dialogue() {
        assert!(!blur_hides(true, true));
    }
    #[test]
    fn ne_masque_pas_si_option_desactivee() {
        assert!(!blur_hides(false, false));
    }
    #[test]
    fn defauts() {
        let d = MachineSettings::default();
        assert!(d.autostart && d.hide_on_blur && d.shortcut.is_none());
    }
}
