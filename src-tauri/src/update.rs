//! Mises à jour : type d'installation et dernière version publiée.

use std::ffi::OsStr;
use std::path::Path;

use serde::Serialize;

#[derive(Serialize, PartialEq, Debug, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum InstallKind {
    Dev,
    Appimage,
    Windows,
    Package,
}

/// Fichier de version produit par la publication (Release GitHub la plus récente).
pub const LATEST_JSON: &str =
    "https://github.com/Flowz5/quartz/releases/latest/download/latest.json";

/// Comment Quartz a été installé : décide de la façon de se mettre à jour.
/// `Dev` : binaire de développement (compilé en debug ou lancé depuis un dossier `target`).
/// `Package` : Linux installé par .deb, .rpm ou l'AUR (la mise à jour intégrée ne sait pas
/// remplacer un paquet système).
pub fn install_kind(
    exe: &Path,
    appimage: Option<&OsStr>,
    debug: bool,
    windows: bool,
) -> InstallKind {
    if debug || exe.components().any(|c| c.as_os_str() == "target") {
        InstallKind::Dev
    } else if windows {
        InstallKind::Windows
    } else if appimage.is_some_and(|a| !a.is_empty()) {
        InstallKind::Appimage
    } else {
        InstallKind::Package
    }
}

/// Version annoncée par `latest.json`, sans le `v` éventuel.
pub fn latest_version(json: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(json).ok()?;
    let v = value.get("version")?.as_str()?;
    Some(v.strip_prefix('v').unwrap_or(v).to_string())
}

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    kind: InstallKind,
}

#[tauri::command]
pub fn update_info(app: tauri::AppHandle) -> UpdateInfo {
    let exe = std::env::current_exe().unwrap_or_default();
    let appimage = std::env::var_os("APPIMAGE");
    UpdateInfo {
        version: app.package_info().version.to_string(),
        kind: install_kind(
            &exe,
            appimage.as_deref(),
            cfg!(debug_assertions),
            cfg!(windows),
        ),
    }
}

/// Dernière version publiée, pour les paquets système (sans passer par le plugin).
#[tauri::command]
pub async fn update_latest() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let agent = ureq::Agent::new_with_config(
            ureq::Agent::config_builder()
                .timeout_global(Some(std::time::Duration::from_secs(20)))
                .build(),
        );
        let body = agent
            .get(LATEST_JSON)
            .call()
            .map_err(|e| e.to_string())?
            .body_mut()
            .read_to_string()
            .map_err(|e| e.to_string())?;
        Ok(latest_version(&body))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kind(exe: &str, appimage: Option<&str>, debug: bool, windows: bool) -> InstallKind {
        install_kind(Path::new(exe), appimage.map(OsStr::new), debug, windows)
    }

    #[test]
    fn dev_si_debug() {
        assert_eq!(kind("/usr/bin/quartz", None, true, false), InstallKind::Dev);
    }

    #[test]
    fn dev_si_dossier_target() {
        assert_eq!(
            kind(
                "/home/x/quartz/src-tauri/target/release/quartz",
                None,
                false,
                false
            ),
            InstallKind::Dev
        );
    }

    #[test]
    fn appimage() {
        assert_eq!(
            kind(
                "/tmp/.mount_Quartz/usr/bin/quartz",
                Some("/home/x/Quartz.AppImage"),
                false,
                false
            ),
            InstallKind::Appimage
        );
    }

    #[test]
    fn appimage_vide_ignore() {
        assert_eq!(
            kind("/usr/bin/quartz", Some(""), false, false),
            InstallKind::Package
        );
    }

    #[test]
    fn paquet_systeme() {
        assert_eq!(
            kind("/usr/bin/quartz", None, false, false),
            InstallKind::Package
        );
    }

    #[test]
    fn windows() {
        assert_eq!(
            kind(r"C:\Program Files\Quartz\quartz.exe", None, false, true),
            InstallKind::Windows
        );
    }

    #[test]
    fn version_lue() {
        assert_eq!(
            latest_version(r#"{"version":"v0.2.0","platforms":{}}"#).as_deref(),
            Some("0.2.0")
        );
        assert_eq!(
            latest_version(r#"{"version":"0.2.0"}"#).as_deref(),
            Some("0.2.0")
        );
        assert_eq!(latest_version("pas du json"), None);
    }
}
