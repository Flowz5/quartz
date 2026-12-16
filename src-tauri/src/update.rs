//! Mises à jour : type d'installation et dernière version publiée.

use serde::Serialize;
use tauri::utils::config::BundleType;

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

/// Comment Quartz a été installé, d'après le type de paquet que Tauri inscrit dans le binaire
/// à l'empaquetage (et non d'après l'environnement, qu'un autre programme peut avoir laissé).
/// `Dev` : compilé en debug ou binaire non empaqueté (`target/`). `Package` : .deb, .rpm ou
/// AUR (la mise à jour intégrée ne doit pas remplacer un paquet système).
pub fn install_kind(bundle: Option<BundleType>, debug: bool) -> InstallKind {
    if debug {
        return InstallKind::Dev;
    }
    match bundle {
        Some(BundleType::AppImage) => InstallKind::Appimage,
        Some(BundleType::Nsis | BundleType::Msi) => InstallKind::Windows,
        Some(BundleType::Deb | BundleType::Rpm | BundleType::Pacman) => InstallKind::Package,
        _ => InstallKind::Dev,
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
    UpdateInfo {
        version: app.package_info().version.to_string(),
        kind: install_kind(
            tauri::utils::platform::bundle_type(),
            cfg!(debug_assertions),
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

    #[test]
    fn dev_si_debug() {
        assert_eq!(install_kind(Some(BundleType::Deb), true), InstallKind::Dev);
    }

    #[test]
    fn dev_si_binaire_non_empaquete() {
        assert_eq!(install_kind(None, false), InstallKind::Dev);
    }

    #[test]
    fn appimage() {
        assert_eq!(
            install_kind(Some(BundleType::AppImage), false),
            InstallKind::Appimage
        );
    }

    #[test]
    fn paquets_systeme() {
        for b in [BundleType::Deb, BundleType::Rpm, BundleType::Pacman] {
            assert_eq!(install_kind(Some(b), false), InstallKind::Package);
        }
    }

    #[test]
    fn windows() {
        for b in [BundleType::Nsis, BundleType::Msi] {
            assert_eq!(install_kind(Some(b), false), InstallKind::Windows);
        }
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
