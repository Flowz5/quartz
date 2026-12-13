#[derive(Debug, PartialEq)]
pub enum LaunchMode {
    Show,
    Toggle,
    Hidden,
}

use tauri::AppHandle;

use crate::overlay;

/// Mode de lancement d'après la ligne de commande (`args[0]`, le binaire, est ignoré).
/// `--toggle` l'emporte sur `--hidden` ; les arguments inconnus sont ignorés.
pub fn launch_mode(args: &[String]) -> LaunchMode {
    let has = |flag: &str| args.iter().skip(1).any(|a| a == flag);
    if has("--toggle") {
        LaunchMode::Toggle
    } else if has("--hidden") {
        LaunchMode::Hidden
    } else {
        LaunchMode::Show
    }
}

/// Premier lancement : `--hidden` ne montre rien (démarrage automatique), sinon on affiche.
pub fn on_first_launch(app: &AppHandle, args: &[String]) -> tauri::Result<()> {
    match launch_mode(args) {
        LaunchMode::Hidden => Ok(()),
        LaunchMode::Show | LaunchMode::Toggle => overlay::show(app),
    }
}

/// Lancement alors que Quartz tourne déjà : `--toggle` bascule, le reste affiche.
pub fn on_second_launch(app: &AppHandle, args: &[String]) -> tauri::Result<()> {
    match launch_mode(args) {
        LaunchMode::Toggle => overlay::toggle(app),
        LaunchMode::Show | LaunchMode::Hidden => overlay::show(app),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn a(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }
    #[test]
    fn sans_argument() {
        assert_eq!(launch_mode(&a(&["quartz"])), LaunchMode::Show);
    }
    #[test]
    fn toggle() {
        assert_eq!(launch_mode(&a(&["quartz", "--toggle"])), LaunchMode::Toggle);
    }
    #[test]
    fn hidden() {
        assert_eq!(launch_mode(&a(&["quartz", "--hidden"])), LaunchMode::Hidden);
    }
    #[test]
    fn toggle_prioritaire() {
        assert_eq!(
            launch_mode(&a(&["quartz", "--hidden", "--toggle"])),
            LaunchMode::Toggle
        );
    }
    #[test]
    fn argument_inconnu_ignore() {
        assert_eq!(launch_mode(&a(&["quartz", "--foo"])), LaunchMode::Show);
    }
}
