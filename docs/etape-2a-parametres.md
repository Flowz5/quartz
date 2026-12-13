# Étape 2a — Paramètres locaux : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi.

**Objectif :** un onglet Paramètres qui règle Quartz sur cette machine : raccourci global, démarrage automatique, masquage au clic ailleurs, aide Wayland et chemins (vault, dossier de projets). Il corrige aussi la taille de l'overlay en multi-écrans sous Hyprland et solde les points laissés par la revue de l'étape 1.

**Architecture :** les réglages « machine » sont **possédés par Rust** (`src-tauri/src/settings.rs`). Ils sont stockés avec `tauri-plugin-store` dans `settings.json`, sous la clé `machine`, et tenus en mémoire dans un état Tauri (`Mutex<MachineSettings>`), car Rust en a besoin dès le démarrage (raccourci, masquage). Le front lit et modifie ces réglages uniquement par des commandes, via un adaptateur (`src/settings/api.ts`) qui est simulé dans les tests. Les réglages « compte » (synchronisés via Firestore) sont à l'étape 2b.

**Stack :** existante, plus `tauri-plugin-store`, `tauri-plugin-autostart` et `tauri-plugin-dialog` (sélection de dossier).

**Spec :** [`docs/plan.md`](plan.md), §5.1, §5.2, §5.9 (groupes Général et Chemins), §6. Revue de l'étape 1 : points reportés listés en Task 8.

## Contraintes globales

- Aucun emoji dans l'interface (icônes `lucide-react`), interface en français.
- Réglages machine et leurs valeurs par défaut :
  - `shortcut` : `null`, ce qui veut dire le défaut de l'OS (Linux `Ctrl+Super+Space`, Windows `Ctrl+Alt+Space`) ;
  - `autostart` : `true` ;
  - `hideOnBlur` : `true` ;
  - `vaultPath` : `null` ;
  - `projectsDir` : `null`.
- Format JSON en camelCase (`#[serde(rename_all = "camelCase")]`).
- Sous Wayland, aucun raccourci n'est enregistré par Quartz, comme à l'étape 1. Le champ raccourci est désactivé et remplacé par l'aide Wayland.
- Le démarrage automatique lance `quartz --hidden`.
- Branche : `feature/parametres`, créée depuis `develop`. Commits au format `type: Message en français`, **sans attribution Claude**.

## Points de vigilance pour la revue

1. **`settings.json` corrompu ou édité à la main** (JSON invalide, champ de mauvais type) : Quartz démarre avec les valeurs par défaut et écrit un message dans le log, sans planter. Testé en Task 1.
2. **Raccourci déjà pris par une autre appli, ou invalide** : l'erreur s'affiche sous le champ, et l'ancien raccourci reste actif et enregistré. La partie validation est testée en Task 3 ; l'échec d'enregistrement se vérifie à la main.
3. **`Échap` pendant la capture d'un raccourci** : annule la capture **sans masquer l'overlay**. Testé en Task 6.
4. **Écran tourné de 90° sous Hyprland** (`transform` 1, 3, 5 ou 7) : largeur et hauteur sont inversées avant le calcul de taille. Testé en Task 5.
5. **Hyprland détecté mais IPC injoignable ou réponse illisible** : on revient au comportement de l'étape 1, sans erreur visible. Testé en Task 5.

---

### Task 1 : Réglages machine (Rust)

**Fichiers :**
- Créer : `src-tauri/src/settings.rs`
- Modifier : `src-tauri/src/lib.rs` (plugin store, `manage`, commande), `src-tauri/Cargo.toml` (`tauri-plugin-store`), `src-tauri/capabilities/default.json` si le plugin l'exige

**Interfaces :**
- Produit :
  ```rust
  #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
  #[serde(default, rename_all = "camelCase")]
  pub struct MachineSettings { pub shortcut: Option<String>, pub autostart: bool, pub hide_on_blur: bool,
                               pub vault_path: Option<String>, pub projects_dir: Option<String> }
  impl Default for MachineSettings { /* valeurs des Contraintes globales */ }
  pub struct SettingsState(pub Mutex<MachineSettings>);
  pub fn parse_settings(value: Option<serde_json::Value>) -> (MachineSettings, bool /* premier lancement */);
  pub fn load(app: &AppHandle) -> (MachineSettings, bool);          // store "settings.json", clé "machine"
  pub fn save(app: &AppHandle, s: &MachineSettings) -> Result<(), String>;
  pub fn update(app: &AppHandle, f: impl FnOnce(&mut MachineSettings)) -> Result<MachineSettings, String>; // modifie l'état + sauvegarde
  #[tauri::command] pub fn get_machine_settings(state: State<SettingsState>) -> MachineSettings;
  ```

- [ ] **Étape 1 : écrire les tests qui échouent** (`#[cfg(test)]` dans `settings.rs`)

```rust
#[test] fn absent_premier_lancement() { assert_eq!(parse_settings(None), (MachineSettings::default(), true)); }
#[test] fn objet_vide_valeurs_par_defaut() { assert_eq!(parse_settings(Some(json!({}))), (MachineSettings::default(), false)); }
#[test] fn champs_partiels() {
    let (s, _) = parse_settings(Some(json!({ "hideOnBlur": false, "vaultPath": "/v" })));
    assert!(!s.hide_on_blur); assert_eq!(s.vault_path.as_deref(), Some("/v")); assert!(s.autostart);
}
#[test] fn champ_de_mauvais_type_donne_les_defauts() { assert_eq!(parse_settings(Some(json!({ "autostart": "oui" }))).0, MachineSettings::default()); }
#[test] fn champ_inconnu_ignore() { assert_eq!(parse_settings(Some(json!({ "foo": 1 }))).0, MachineSettings::default()); }
#[test] fn defauts() { let d = MachineSettings::default(); assert!(d.autostart && d.hide_on_blur && d.shortcut.is_none()); }
```

- [ ] **Étape 2 : vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml settings` → ÉCHEC
- [ ] **Étape 3 : implémenter.** Un JSON illisible donne les valeurs par défaut et écrit dans le log `Réglages illisibles, valeurs par défaut utilisées : {e}`. Dans `setup`, `load` est appelé **avant** l'enregistrement du raccourci, puis `app.manage(SettingsState(...))`.
- [ ] **Étape 4 : vérifier le succès** : `cargo test --manifest-path src-tauri/Cargo.toml` → OK
- [ ] **Étape 5 : commit** : `feat: Réglages machine persistés`

---

### Task 2 : Masquage au clic ailleurs optionnel

**Fichiers :**
- Modifier : `src-tauri/src/overlay.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/settings.rs`

**Interfaces :**
- Consomme : `SettingsState`, `settings::update` (Task 1)
- Produit :
  ```rust
  #[derive(Debug, PartialEq)] pub enum ToggleAction { Show, Hide }
  pub fn toggle_action(visible: bool, focused: bool) -> ToggleAction;   // overlay.rs ; utilisé par toggle()
  #[tauri::command] pub fn set_hide_on_blur(app: AppHandle, value: bool) -> Result<MachineSettings, String>;
  ```
  Le gestionnaire `Focused(false)` de `lib.rs` ne fait rien si `hide_on_blur` vaut `false`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
#[test] fn visible_et_focalisee_masque() { assert_eq!(toggle_action(true, true), ToggleAction::Hide); }
#[test] fn visible_sans_focus_affiche() { assert_eq!(toggle_action(true, false), ToggleAction::Show); }
#[test] fn cachee_affiche() { assert_eq!(toggle_action(false, false), ToggleAction::Show); }
```

- [ ] **Étape 2 : vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml toggle_action` → ÉCHEC
- [ ] **Étape 3 : implémenter** `toggle_action`, faire passer `toggle` par cette fonction, ajouter la commande et la garde dans le gestionnaire.
- [ ] **Étape 4 : vérifier le succès** : `cargo test --manifest-path src-tauri/Cargo.toml` → OK
- [ ] **Étape 5 : commit** : `feat: Option de masquage au clic ailleurs`

---

### Task 3 : Raccourci configurable (Rust)

**Fichiers :**
- Modifier : `src-tauri/src/shortcut.rs`, `src-tauri/src/lib.rs`

**Interfaces :**
- Consomme : `MachineSettings.shortcut`, `settings::update` (Task 1)
- Produit :
  ```rust
  pub fn effective_shortcut(configured: Option<&str>, os: &str) -> String;  // configuré, sinon default_shortcut(os)
  pub fn validate_shortcut(s: &str) -> Result<(), String>;                // via le parseur du plugin (Shortcut::from_str)
  pub fn register(app: &AppHandle, shortcut: &str) -> Result<(), String>;  // remplace l'ancienne signature ; ne fait rien sous Wayland
  #[tauri::command] pub fn set_shortcut(app: AppHandle, shortcut: Option<String>) -> Result<MachineSettings, String>;
  ```
  `set_shortcut` suit cet ordre :
  1. valider le raccourci ;
  2. retirer tous les raccourcis (`unregister_all`) ;
  3. enregistrer le nouveau ;
  4. en cas d'échec, **réenregistrer l'ancien** et renvoyer `Err("Raccourci indisponible : {e}")` ;
  5. sinon, sauvegarder.

  `None` remet le défaut de l'OS. Sous Wayland, la commande sauvegarde sans rien enregistrer.

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
#[test] fn configure_prioritaire() { assert_eq!(effective_shortcut(Some("Alt+K"), "linux"), "Alt+K"); }
#[test] fn defaut_si_absent() { assert_eq!(effective_shortcut(None, "windows"), "Ctrl+Alt+Space"); }
#[test] fn valide() { assert!(validate_shortcut("Ctrl+Super+Space").is_ok()); }
#[test] fn invalide() { assert!(validate_shortcut("Ctrl+Truc").is_err()); }
#[test] fn vide_invalide() { assert!(validate_shortcut("").is_err()); }
```

- [ ] **Étape 2 : vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml shortcut` → ÉCHEC
- [ ] **Étape 3 : implémenter.** Au démarrage : `register(app, &effective_shortcut(settings.shortcut.as_deref(), OS))`.
- [ ] **Étape 4 : vérifier le succès** : `cargo test --manifest-path src-tauri/Cargo.toml` → OK
- [ ] **Étape 5 : commit** : `feat: Raccourci global configurable`

---

### Task 4 : Démarrage automatique

**Fichiers :**
- Modifier : `src-tauri/src/settings.rs`, `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml` (`tauri-plugin-autostart`)

**Interfaces :**
- Consomme : `load` (son booléen « premier lancement »), `settings::update` (Task 1)
- Produit :
  ```rust
  pub fn initial_autostart(first_run: bool, debug_build: bool) -> Option<bool>; // Some(valeur) à appliquer au premier lancement
  #[tauri::command] pub fn set_autostart(app: AppHandle, value: bool) -> Result<MachineSettings, String>;
  ```
  Plugin : `tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"]))`. Au premier lancement, la valeur de `initial_autostart` est appliquée au plugin et sauvegardée. **En build de debug, le défaut est `false`**, pour ne pas inscrire au démarrage de session un binaire de développement. `set_autostart` appelle `enable` ou `disable`, puis sauvegarde ; si l'appel au plugin échoue, rien n'est sauvegardé.

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
#[test] fn premier_lancement_release() { assert_eq!(initial_autostart(true, false), Some(true)); }
#[test] fn premier_lancement_debug() { assert_eq!(initial_autostart(true, true), Some(false)); }
#[test] fn lancements_suivants() { assert_eq!(initial_autostart(false, false), None); }
```

- [ ] **Étape 2 : vérifier l'échec** → ÉCHEC
- [ ] **Étape 3 : implémenter**
- [ ] **Étape 4 : vérifier le succès** : `cargo test` → OK. À la main, sous X11, GNOME ou KDE : activer l'option crée `~/.config/autostart/Quartz.desktop` avec `--hidden`, et la désactiver le supprime.
- [ ] **Étape 5 : commit** : `feat: Démarrage automatique avec la session`

---

### Task 5 : Session, compositeur et écran actif sous Hyprland

**Fichiers :**
- Créer : `src-tauri/src/hyprland.rs`, `src-tauri/src/session.rs`
- Modifier : `src-tauri/src/overlay.rs` (`show`), `src-tauri/src/shortcut.rs` (`is_wayland` déplacé dans `session.rs`), `src-tauri/src/lib.rs`

**Interfaces :**
- Produit :
  ```rust
  // session.rs
  #[derive(Debug, Clone, Copy, PartialEq, Serialize)] #[serde(rename_all = "lowercase")]
  pub enum Compositor { Hyprland, Gnome, Kde, Other }
  pub fn is_wayland(xdg_session_type: Option<&str>, wayland_display: Option<&str>) -> bool;  // repris de shortcut.rs, mêmes tests
  pub fn detect_compositor(hyprland_signature: Option<&str>, current_desktop: Option<&str>) -> Compositor;
  #[derive(Serialize)] #[serde(rename_all = "camelCase")]
  pub struct SessionInfo { pub wayland: bool, pub compositor: Compositor, pub default_shortcut: String }
  #[tauri::command] pub fn session_info() -> SessionInfo;
  // hyprland.rs
  pub fn focused_monitor_logical_size(monitors_json: &str) -> Option<(f64, f64)>;
  pub fn query_monitors() -> Option<String>;  // socket $XDG_RUNTIME_DIR/hypr/$HYPRLAND_INSTANCE_SIGNATURE/.socket.sock, requête "j/monitors", délai max 200 ms
  ```
  `detect_compositor` :
  - `HYPRLAND_INSTANCE_SIGNATURE` défini → `Hyprland` ;
  - sinon, `XDG_CURRENT_DESKTOP` contient `GNOME` → `Gnome`, ou `KDE` → `Kde` ;
  - sinon → `Other`.

  Dans `overlay::show`, sous Wayland avec Hyprland : la taille est calculée par `overlay_size` sur l'écran focalisé (taille logique = `width/scale` × `height/scale`, inversées si `transform` est impair). Seule la taille est appliquée (`LogicalSize`), la position est laissée à la règle `center`. Si `query_monitors` ou le parsing échoue, on garde le comportement actuel.

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
// hyprland.rs
const DEUX: &str = r#"[{"name":"eDP-1","width":1920,"height":1080,"scale":1.5,"transform":0,"focused":true},
                      {"name":"HDMI-A-1","width":1920,"height":1080,"scale":1.0,"transform":0,"focused":false}]"#;
#[test] fn ecran_focalise_a_l_echelle() { assert_eq!(focused_monitor_logical_size(DEUX), Some((1280.0, 720.0))); }
#[test] fn ecran_tourne() {
    let j = r#"[{"width":1920,"height":1080,"scale":1.0,"transform":1,"focused":true}]"#;
    assert_eq!(focused_monitor_logical_size(j), Some((1080.0, 1920.0)));
}
#[test] fn aucun_focalise() { assert_eq!(focused_monitor_logical_size(r#"[{"width":1,"height":1,"scale":1.0,"transform":0,"focused":false}]"#), None); }
#[test] fn reponse_illisible() { assert_eq!(focused_monitor_logical_size("ok"), None); }
// session.rs (en plus des 4 tests is_wayland déplacés)
#[test] fn hyprland() { assert_eq!(detect_compositor(Some("abc"), Some("Hyprland")), Compositor::Hyprland); }
#[test] fn gnome() { assert_eq!(detect_compositor(None, Some("ubuntu:GNOME")), Compositor::Gnome); }
#[test] fn kde() { assert_eq!(detect_compositor(None, Some("KDE")), Compositor::Kde); }
#[test] fn autre() { assert_eq!(detect_compositor(None, None), Compositor::Other); }
```

- [ ] **Étape 2 : vérifier l'échec** → ÉCHEC
- [ ] **Étape 3 : implémenter**
- [ ] **Étape 4 : vérifier le succès** : `cargo test` → OK. À la main sous Hyprland : avec le focus sur l'écran du portable (eDP-1, échelle 1,5), `quartz --toggle` doit donner une fenêtre de 900×600 centrée sur cet écran (vérifier avec `hyprctl clients -j`). Sur HDMI-A-1 : 1344×810.
- [ ] **Étape 5 : commit** : `feat: Taille de l'overlay sur l'écran actif sous Hyprland`

---

### Task 6 : Onglet Paramètres (front)

**Fichiers :**
- Créer : `src/settings/api.ts`, `src/settings/accelerator.ts`, `src/settings/wayland-help.ts`, `src/settings/SettingsView.tsx`, `src/settings/ShortcutField.tsx`
- Modifier : `src/app/SectionView.tsx` (section `settings` → `<SettingsView />`), `src-tauri/src/lib.rs` (plugin dialog), `package.json` (`@tauri-apps/plugin-dialog`), `src-tauri/capabilities/default.json` (`dialog:allow-open`)
- Test : `src/settings/accelerator.test.ts`, `src/settings/wayland-help.test.ts`, `src/settings/SettingsView.test.tsx`

**Interfaces :**
- Consomme : les commandes `get_machine_settings`, `set_hide_on_blur`, `set_shortcut`, `set_autostart`, `session_info` (Tasks 1 à 5) ; ajouter en Rust la commande `set_paths(vault_path: Option<String>, projects_dir: Option<String>) -> Result<MachineSettings, String>`
- Produit :
  ```ts
  // api.ts : adaptateur, simulé dans les tests
  export interface MachineSettings { shortcut: string | null; autostart: boolean; hideOnBlur: boolean; vaultPath: string | null; projectsDir: string | null }
  export interface SessionInfo { wayland: boolean; compositor: "hyprland" | "gnome" | "kde" | "other"; defaultShortcut: string }
  export function getMachineSettings(): Promise<MachineSettings>;
  export function getSessionInfo(): Promise<SessionInfo>;
  export function setShortcut(s: string | null): Promise<MachineSettings>;   // rejette avec le message d'erreur Rust
  export function setAutostart(v: boolean): Promise<MachineSettings>;
  export function setHideOnBlur(v: boolean): Promise<MachineSettings>;
  export function setPaths(p: { vaultPath: string | null; projectsDir: string | null }): Promise<MachineSettings>;
  export function pickFolder(): Promise<string | null>;                       // dialog open({ directory: true })
  // accelerator.ts
  export function toAccelerator(e: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "code">): string | null;
  // wayland-help.ts
  export function waylandHelp(c: SessionInfo["compositor"]): { title: string; steps: string[]; snippet: string | null };
  ```
  `toAccelerator` :
  - ordre `Ctrl+Alt+Shift+Super+<code>` ;
  - `null` s'il manque Ctrl, Alt ou Super (Shift seul ne suffit pas), ou si la touche est elle-même un modificateur (`Control*`, `Alt*`, `Shift*`, `Meta*`) ;
  - pour une lettre, la touche vient de `key` (`KeyA` pour un A tapé, même en AZERTY où son `code` est `KeyQ`) ; sinon, c'est le `code` de l'événement (`Space`, `F5`, `Digit1`…).

  `waylandHelp("hyprland")` donne un `snippet` Lua sur le modèle de `docs/linux-wayland.md`, avec trois éléments :
  - un `hl.bind(...)` qui lance `quartz --toggle` ;
  - la règle `quartz-overlay` ;
  - `hl.exec_cmd("quartz --hidden")` dans le bloc de démarrage, car Hyprland ne lit pas `~/.config/autostart`.

  `gnome` et `kde` donnent des `steps` sans `snippet`.

  **Vue Paramètres :**
  - Titre « Paramètres ».
  - Groupe **Général** :
    - « Raccourci global » : `ShortcutField`, ou bien l'aide Wayland avec un bouton `Copy` si `wayland`. Le bouton « Rétablir le défaut » appelle `setShortcut(null)`.
    - « Démarrer avec la session » (interrupteur).
    - « Masquer quand Quartz perd le focus » (interrupteur).
  - Groupe **Chemins** : « Vault Obsidian » et « Dossier des projets », chacun avec le chemin affiché (ou « Non défini ») et un bouton « Choisir… ».

  `ShortcutField` :
  - un clic sur « Modifier » lance la capture ;
  - le premier `keydown` qui donne un accélérateur appelle `setShortcut` ;
  - pendant la capture, `Échap` annule ; l'événement est arrêté (`stopPropagation` + `preventDefault`, écoute en phase de capture) pour que le `Échap` global du shell ne masque pas l'overlay ;
  - une erreur renvoyée par `setShortcut` s'affiche sous le champ (`role="alert"`), et l'ancien raccourci reste affiché.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
// accelerator.test.ts
test("combinaison complète dans l'ordre", () =>
  expect(toAccelerator({ ctrlKey: true, altKey: false, shiftKey: true, metaKey: true, code: "Space" })).toBe("Ctrl+Shift+Super+Space"));
test("sans modificateur", () => expect(toAccelerator({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, code: "KeyK" })).toBeNull());
test("modificateur seul", () => expect(toAccelerator({ ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, code: "ControlLeft" })).toBeNull());
// wayland-help.test.ts
test("Hyprland : bind, règle et démarrage", () => {
  const h = waylandHelp("hyprland");
  expect(h.snippet).toContain("quartz --toggle"); expect(h.snippet).toContain("quartz-overlay"); expect(h.snippet).toContain("quartz --hidden");
});
test("GNOME : étapes sans snippet", () => { const h = waylandHelp("gnome"); expect(h.snippet).toBeNull(); expect(h.steps.join(" ")).toContain("quartz --toggle"); });
// SettingsView.test.tsx (vi.mock("./api") et vi.mock("../app/overlay"))
test("affiche les réglages chargés", ...);            // interrupteurs cochés selon getMachineSettings, raccourci affiché
test("basculer le masquage appelle setHideOnBlur(false)", ...);
test("capture : Ctrl+Alt+K enregistre Ctrl+Alt+KeyK", ...);
test("capture : Échap annule sans masquer l'overlay", ...);   // render(<Shell />) section settings ; hideOverlay non appelé, setShortcut non appelé
test("erreur de setShortcut affichée, ancien raccourci conservé", ...);
test("sous Wayland : aide affichée à la place du champ", ...);  // getSessionInfo → { wayland: true, compositor: "hyprland" }
```

- [ ] **Étape 2 : vérifier l'échec** : `npm run test` → ÉCHEC
- [ ] **Étape 3 : implémenter**, dans le style du shell (surfaces `--q-surface-2`, bordures `--q-border`, accent de la section Paramètres)
- [ ] **Étape 4 : vérifier le succès** : `npm run test && npm run lint && npx tsc --noEmit` → OK
- [ ] **Étape 5 : vérifier à la main** : changer le raccourci, puis redémarrer Quartz → le réglage est conservé. Les chemins choisis sont aussi conservés.
- [ ] **Étape 6 : commit** : `feat: Onglet Paramètres (raccourci, démarrage, masquage, chemins)`

---

### Task 7 : Entrée « Paramètres » dans le menu de l'icône système

**Fichiers :**
- Modifier : `src-tauri/src/tray.rs`, `src/app/overlay.ts`, `src/app/Shell.tsx`
- Test : `src/app/Shell.test.tsx`

**Interfaces :**
- Consomme : `overlay::show` ; `SectionId` (étape 1)
- Produit : un événement Rust → front `open-section`, de charge utile `SectionId`. Côté front : `onOpenSection(cb: (id: SectionId) => void): Promise<() => void>` dans `overlay.ts`. Le menu devient « Afficher Quartz », « Paramètres », « Quitter ». « Paramètres » fait `overlay::show` puis émet `open-section` avec `"settings"`.

- [ ] **Étape 1 : écrire le test qui échoue** : `test("open-section change de section", ...)` (le callback est capturé par le mock, comme pour `onOverlayShown` ; il est appelé avec `"settings"`, et on vérifie que le titre « Paramètres » est affiché)
- [ ] **Étape 2 : vérifier l'échec** → ÉCHEC
- [ ] **Étape 3 : implémenter**
- [ ] **Étape 4 : vérifier le succès** : `npm run test` → OK. À la main : clic droit sur l'icône, « Paramètres » → la fenêtre s'ouvre sur l'onglet Paramètres.
- [ ] **Étape 5 : commit** : `feat: Accès aux paramètres depuis l'icône système`

---

### Task 8 : Nettoyage, sécurité et documentation

**Fichiers :**
- Modifier : `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`, `package.json` (retrait d'`opener`), `src-tauri/capabilities/default.json`, `src-tauri/tauri.conf.json` (CSP), `README.md`, `docs/linux-wayland.md`, `docs/plan.md` (§8 : découpage 2a/2b)
- Créer : rien

**Interfaces :**
- Produit : `pub fn needs_dmabuf_workaround(nvidia_present: bool, already_set: bool) -> bool` (dans `session.rs`). Elle est appelée au tout début de `run()`, avant le builder : si NVIDIA est présent (`/proc/driver/nvidia` existe) et que la variable n'est pas déjà définie, `WEBKIT_DISABLE_DMABUF_RENDERER=1` est définie.

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
#[test] fn nvidia_sans_variable() { assert!(needs_dmabuf_workaround(true, false)); }
#[test] fn nvidia_variable_deja_definie() { assert!(!needs_dmabuf_workaround(true, true)); }
#[test] fn sans_nvidia() { assert!(!needs_dmabuf_workaround(false, false)); }
```

- [ ] **Étape 2 : vérifier l'échec** → ÉCHEC
- [ ] **Étape 3 : implémenter**, puis le reste du nettoyage :
  - retirer `tauri-plugin-opener` (Rust, npm, `opener:default`) ;
  - mettre en place une CSP : `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ipc: http://ipc.localhost` ;
  - corriger les avertissements `cargo clippy` ;
  - README : sans argument, la fenêtre **s'affiche** ; elle ne reste cachée qu'avec `--hidden` ;
  - `docs/linux-wayland.md` :
    - sous Hyprland, la taille suit l'écran actif ;
    - la limite multi-écrans reste valable pour les autres compositeurs Wayland ;
    - ajout du démarrage automatique sous Hyprland (`hl.exec_cmd("quartz --hidden")`) ;
  - `docs/plan.md` §8 : remplacer l'étape 2 par « 2a. Paramètres locaux » et « 2b. Comptes (Firebase Auth, trousseau, synchro Firestore, réglages compte) ».
- [ ] **Étape 4 : vérifier le succès** : `npm run test && npm run lint && cargo test --manifest-path src-tauri/Cargo.toml && cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` → OK. Build de debug : l'interface s'affiche normalement, sans erreur CSP dans la console (`WEBKIT_INSPECTOR` ou clic droit → Inspecter).
- [ ] **Étape 5 : commit** : `chore: Nettoyage, CSP et documentation`

---

**Reporté à l'étape 2b :** Firebase Auth (email + Google en boucle locale avec PKCE), trousseau système, réglages « compte » synchronisés via Firestore (groupes Comptes, Apparence, Navigateur), règles de sécurité Firestore.

**Fin de l'étape 2a :** `npm run test`, `npm run lint`, `cargo test` et `cargo clippy` passent ; les vérifications manuelles des Tasks 4 à 7 sont OK ; PR `feature/parametres` → `develop` (merge après ta validation).
