# Étape 1 — Socle : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi.

**Objectif :** une appli Tauri qui tourne en arrière-plan et s'affiche ou se masque comme un overlay centré (raccourci global, `quartz --toggle`, icône système), avec la disposition B (colonne d'icônes et barre de palette) et le design system Quartz, mais encore sans contenu métier.

**Architecture :** côté Rust (`src-tauri/src/`), uniquement le système : la fenêtre overlay, l'instance unique et les arguments, le raccourci global, l'icône système. La logique pure est isolée dans des fonctions testées avec `cargo test`. Côté React (`src/`), le shell : la colonne d'icônes, la barre de palette, une zone de contenu vide par section, et l'état dans Zustand. Rust et React communiquent par une commande (`hide_overlay`) et un événement (`overlay-shown`).

**Stack :** Tauri 2, React 19, TypeScript, Vite, npm, Tailwind CSS v4, `lucide-react`, Zustand, Vitest + Testing Library, oxlint.

**Spec :** [`docs/plan.md`](plan.md), §5.1 à §5.3 et §6.

## Contraintes globales

- Aucun emoji dans l'interface : uniquement des icônes `lucide-react`.
- Interface en français.
- Raccourci par défaut : Linux `Ctrl+Super+Space` ; Windows `Ctrl+Alt+Space`.
- Sous Wayland, Quartz **n'enregistre pas** de raccourci global ; c'est `quartz --toggle` qui sert.
- Fenêtre : sans décorations, transparente, toujours au premier plan, absente de la barre des tâches, cachée au démarrage.
- Taille : 70 % × 75 % du moniteur, bornée entre `900×600` et `1400×900`, centrée **sur le moniteur où se trouve le curseur**.
- Palette (hex exacts) : fond `#16151A`, surface `#1F1D24`, surface surélevée `#2A2731`, bordures `#3A3642`, texte `#ECE9F1`, texte secondaire `#A39FAD`, accent `#8AB8E0` ; Notes `#E8B75A`, Agenda `#A98BE0`, Projets `#E8A3B8`, Navigateur `#8FCBA6`, réserve `#D9925E`.
- Identifiant de l'appli : `dev.flowz5.quartz`.
- Branche de travail : `feature/socle`, partie de `develop`. Commits au format `type: Message en français`, **sans attribution Claude**.

## Points de vigilance pour la revue

1. **Raccourci pressé en rafale** (toggle deux fois très vite) : la fenêtre finit dans un état cohérent (visible ou cachée), sans clignoter ni rester visible sans focus.
2. **`Échap` avec du texte dans la palette** : le premier `Échap` vide la saisie, le second masque la fenêtre (comme Raycast).
3. **Relancer `quartz` alors qu'il tourne déjà** : aucune deuxième instance, la fenêtre existante s'affiche.
4. **Plusieurs écrans** : l'overlay s'ouvre centré sur l'écran du curseur, à la bonne taille pour **cet** écran.
5. **Masquage à la perte du focus suivi d'un clic sur « Afficher » dans le menu de l'icône système** : la fenêtre s'affiche (le menu fait un *show*, pas un *toggle*).

---

### Task 1 : Squelette Tauri + outillage

**Fichiers :**
- Créer : tout le squelette `create-tauri-app` (template `react-ts`, npm) à la racine du dépôt
- Modifier : `package.json` (scripts `test`, `lint`), `vite.config.ts` (config Vitest), `src-tauri/tauri.conf.json` (`productName: "Quartz"`, `identifier: "dev.flowz5.quartz"`)
- Créer : `src/test/setup.ts`

- [ ] **Étape 1 : dépendances système** (à faire par l'utilisateur, demande sudo)

Lancer : `sudo pacman -S --needed webkit2gtk-4.1 libayatana-appindicator`
Résultat attendu : paquets installés.

- [ ] **Étape 2 : générer le squelette dans le dépôt existant**

Lancer `npm create tauri-app@latest` dans un dossier temporaire (nom `quartz`, identifiant `dev.flowz5.quartz`, npm, React, TypeScript), puis copier le résultat à la racine de `~/quartz`, **en gardant** `README.md`, `.gitignore` (à fusionner) et `docs/`.

- [ ] **Étape 3 : ajouter l'outillage**

```bash
npm i lucide-react zustand
npm i -D tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom oxlint
```
Scripts : `"test": "vitest run"`, `"lint": "oxlint"`. Vitest : `environment: "jsdom"`, `setupFiles: ["src/test/setup.ts"]` (qui importe `@testing-library/jest-dom/vitest`).

- [ ] **Étape 4 : vérifier**

Lancer : `npm run test -- --passWithNoTests && npm run lint && cargo test --manifest-path src-tauri/Cargo.toml && npm run tauri dev`
Résultat attendu : tout passe, et une fenêtre Tauri de démo s'ouvre.

- [ ] **Étape 5 : commit** : `chore: Squelette Tauri 2 + React + outillage`

---

### Task 2 : Design system et sections

**Fichiers :**
- Créer : `src/styles/theme.css` (variables CSS et `@theme` Tailwind de la palette), `src/app/sections.ts`
- Modifier : `src/main.tsx` (importer `theme.css`)
- Test : `src/app/sections.test.ts`

**Interfaces :**
- Produit :
  ```ts
  export type SectionId = "home" | "notes" | "agenda" | "projects" | "browser" | "settings";
  export interface Section { id: SectionId; label: string; color: string; icon: LucideIcon; placement: "top" | "bottom" }
  export const SECTIONS: readonly Section[];
  export function getSection(id: SectionId): Section;
  ```
  Ordre : `home` (Accueil, `Search`, accent `#8AB8E0`), `notes` (Notes, `FileText`, `#E8B75A`), `agenda` (Agenda, `Calendar`, `#A98BE0`), `projects` (Projets, `Folder`, `#E8A3B8`), `browser` (Navigateur, `Globe`, `#8FCBA6`), `settings` (Paramètres, `SlidersHorizontal`, `#A39FAD`, `placement: "bottom"`).

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
test("les sections ont l'ordre et les couleurs de la spec", () => {
  expect(SECTIONS.map(s => s.id)).toEqual(["home","notes","agenda","projects","browser","settings"]);
  expect(getSection("notes").color).toBe("#E8B75A");
  expect(getSection("agenda").color).toBe("#A98BE0");
  expect(getSection("projects").color).toBe("#E8A3B8");
  expect(getSection("browser").color).toBe("#8FCBA6");
  expect(getSection("settings").placement).toBe("bottom");
});
test("aucun libellé ne contient d'emoji", () => {
  for (const s of SECTIONS) expect(s.label).not.toMatch(/\p{Extended_Pictographic}/u);
});
```

- [ ] **Étape 2 : lancer et vérifier l'échec** : `npm run test -- sections` → ÉCHEC (module introuvable)
- [ ] **Étape 3 : implémenter `sections.ts` et `theme.css`** (variables `--q-bg`, `--q-surface`, `--q-surface-2`, `--q-border`, `--q-text`, `--q-text-2`, `--q-accent`, exposées dans `@theme` pour Tailwind ; `body` transparent, police système)
- [ ] **Étape 4 : lancer et vérifier le succès** : `npm run test -- sections` → OK
- [ ] **Étape 5 : commit** : `feat: Design system Quartz et définition des sections`

---

### Task 3 : Fenêtre overlay (Rust)

**Fichiers :**
- Créer : `src-tauri/src/overlay.rs`
- Modifier : `src-tauri/Cargo.toml` (`window-vibrancy`, dépendance `cfg(windows)`), `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json` (fenêtre `main` : `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, `visible: false`, `resizable: false`, `shadow: false`), `src-tauri/capabilities/default.json` si nécessaire

**Interfaces :**
- Produit :
  ```rust
  pub fn overlay_size(monitor_w: f64, monitor_h: f64) -> (f64, f64); // taille logique
  pub fn show(app: &AppHandle) -> tauri::Result<()>;   // dimensionne, centre sur l'écran du curseur, affiche, focus, émet "overlay-shown"
  pub fn hide(app: &AppHandle) -> tauri::Result<()>;
  pub fn toggle(app: &AppHandle) -> tauri::Result<()>; // visible ET focalisée → hide, sinon show
  #[tauri::command] pub fn hide_overlay(app: AppHandle) -> Result<(), String>;
  ```
  Masquage sur `WindowEvent::Focused(false)` de la fenêtre `main`.

- [ ] **Étape 1 : écrire les tests qui échouent** (`#[cfg(test)]` dans `overlay.rs`)

```rust
#[test] fn taille_ecran_1080p() { assert_eq!(overlay_size(1920.0, 1080.0), (1344.0, 810.0)); }
#[test] fn bornee_au_minimum() { assert_eq!(overlay_size(1280.0, 720.0), (900.0, 600.0)); }
#[test] fn bornee_au_maximum() { assert_eq!(overlay_size(3840.0, 2160.0), (1400.0, 900.0)); }
#[test] fn ecran_plus_petit_que_le_minimum() { assert_eq!(overlay_size(800.0, 500.0), (800.0, 500.0)); }
```

- [ ] **Étape 2 : lancer et vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml overlay` → ÉCHEC
- [ ] **Étape 3 : implémenter `overlay.rs`** : `overlay_size` = `clamp(0.7·w, 900, 1400)` × `clamp(0.75·h, 600, 900)`, mais jamais plus grand que l'écran lui-même. `show` : écran via `app.cursor_position()` + `window.monitor_from_point(...)`, avec repli sur `primary_monitor()` ; taille et position en coordonnées **logiques** (diviser par `scale_factor`). Sous Windows uniquement (`#[cfg(windows)]`), appliquer `window_vibrancy::apply_acrylic` dans `setup` (non testable ici : à vérifier à l'étape 8). `toggle` : on teste « visible **et** focalisée » pour qu'une fenêtre visible mais sans focus soit ramenée devant au lieu d'être masquée.
- [ ] **Étape 4 : lancer et vérifier le succès** : `cargo test --manifest-path src-tauri/Cargo.toml overlay` → OK
- [ ] **Étape 5 : commit** : `feat: Fenêtre overlay centrée sur l'écran du curseur`

---

### Task 4 : Instance unique et arguments de lancement

**Fichiers :**
- Créer : `src-tauri/src/launch.rs`
- Modifier : `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml` (`tauri-plugin-single-instance`)

**Interfaces :**
- Consomme : `overlay::show`, `overlay::toggle` (Task 3)
- Produit :
  ```rust
  #[derive(Debug, PartialEq)] pub enum LaunchMode { Show, Toggle, Hidden }
  pub fn launch_mode(args: &[String]) -> LaunchMode; // args[0] = binaire, ignoré
  ```
  Premier lancement : `Show` ou `Toggle` → `overlay::show` ; `Hidden` → rien (mode prévu pour le démarrage automatique de l'étape 2). Lancement secondaire (callback single-instance) : `Toggle` → `overlay::toggle` ; `Show` ou `Hidden` → `overlay::show`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
fn a(v: &[&str]) -> Vec<String> { v.iter().map(|s| s.to_string()).collect() }
#[test] fn sans_argument() { assert_eq!(launch_mode(&a(&["quartz"])), LaunchMode::Show); }
#[test] fn toggle() { assert_eq!(launch_mode(&a(&["quartz", "--toggle"])), LaunchMode::Toggle); }
#[test] fn hidden() { assert_eq!(launch_mode(&a(&["quartz", "--hidden"])), LaunchMode::Hidden); }
#[test] fn toggle_prioritaire() { assert_eq!(launch_mode(&a(&["quartz", "--hidden", "--toggle"])), LaunchMode::Toggle); }
#[test] fn argument_inconnu_ignore() { assert_eq!(launch_mode(&a(&["quartz", "--foo"])), LaunchMode::Show); }
```

- [ ] **Étape 2 : lancer et vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml launch` → ÉCHEC
- [ ] **Étape 3 : implémenter `launch_mode`** et brancher `tauri_plugin_single_instance::init` (**enregistré en premier plugin**) ainsi que le traitement du premier lancement dans `setup`
- [ ] **Étape 4 : lancer et vérifier le succès** : `cargo test` → OK. Vérification manuelle : `npm run tauri build -- --debug`, lancer le binaire, puis `<binaire> --toggle` deux fois → la fenêtre s'affiche puis se masque, et `pgrep -c quartz` vaut `1`.
- [ ] **Étape 5 : commit** : `feat: Instance unique et option --toggle`

---

### Task 5 : Raccourci global (Windows / X11) et détection de Wayland

**Fichiers :**
- Créer : `src-tauri/src/shortcut.rs`
- Modifier : `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml` (`tauri-plugin-global-shortcut`)

**Interfaces :**
- Consomme : `overlay::toggle` (Task 3)
- Produit :
  ```rust
  pub fn is_wayland(xdg_session_type: Option<&str>, wayland_display: Option<&str>) -> bool;
  pub fn default_shortcut(os: &str) -> &'static str; // os = std::env::consts::OS
  pub fn register(app: &AppHandle) -> Result<(), String>; // n'enregistre rien sous Wayland
  ```

- [ ] **Étape 1 : écrire les tests qui échouent**

```rust
#[test] fn wayland_par_session() { assert!(is_wayland(Some("wayland"), None)); }
#[test] fn wayland_par_display() { assert!(is_wayland(None, Some("wayland-1"))); }
#[test] fn x11() { assert!(!is_wayland(Some("x11"), None)); }
#[test] fn rien() { assert!(!is_wayland(None, None)); }
#[test] fn defaut_linux() { assert_eq!(default_shortcut("linux"), "Ctrl+Super+Space"); }
#[test] fn defaut_windows() { assert_eq!(default_shortcut("windows"), "Ctrl+Alt+Space"); }
```

- [ ] **Étape 2 : lancer et vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml shortcut` → ÉCHEC
- [ ] **Étape 3 : implémenter.** `register` : si `is_wayland(env XDG_SESSION_TYPE, env WAYLAND_DISPLAY)`, écrire dans le log `Wayland détecté : associez « quartz --toggle » à un raccourci de votre compositeur` et retourner `Ok`. Sinon, enregistrer `default_shortcut(OS)` avec un handler qui appelle `overlay::toggle` **uniquement sur `ShortcutState::Pressed`**. En cas d'échec de l'enregistrement, écrire un log et ne pas planter.
- [ ] **Étape 4 : lancer et vérifier le succès** : `cargo test` → OK
- [ ] **Étape 5 : commit** : `feat: Raccourci global hors Wayland`

---

### Task 6 : Icône dans la barre système

**Fichiers :**
- Créer : `src-tauri/src/tray.rs`
- Modifier : `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml` (feature `tray-icon` de `tauri`)

**Interfaces :**
- Consomme : `overlay::show` (Task 3)
- Produit : `pub fn create(app: &AppHandle) -> tauri::Result<()>`, avec le menu **« Afficher Quartz »** (→ `overlay::show`, jamais `toggle`) et **« Quitter »** (→ `app.exit(0)`). Le clic gauche sur l'icône appelle `overlay::show`.

- [ ] **Étape 1 : implémenter** (pas de logique pure à tester)
- [ ] **Étape 2 : vérifier à la main** : `npm run tauri dev`, l'icône apparaît dans la barre de Caelestia ; « Afficher Quartz » ouvre la fenêtre, même juste après un masquage par perte du focus ; « Quitter » arrête le processus.
- [ ] **Étape 3 : commit** : `feat: Icône et menu dans la barre système`

---

### Task 7 : Shell React (colonne d'icônes, palette, Échap)

**Fichiers :**
- Créer : `src/app/shell-store.ts`, `src/app/Shell.tsx`, `src/app/Rail.tsx`, `src/app/PaletteBar.tsx`, `src/app/SectionView.tsx`, `src/app/overlay.ts`
- Modifier : `src/App.tsx` (afficher `<Shell />`), suppression du contenu de démo
- Test : `src/app/shell-store.test.ts`, `src/app/Shell.test.tsx`

**Interfaces :**
- Consomme : `SECTIONS`, `getSection` (Task 2) ; commande `hide_overlay` et événement `overlay-shown` (Task 3)
- Produit :
  ```ts
  // shell-store.ts : Zustand + persist (localStorage, clé "quartz.shell")
  interface ShellState { section: SectionId; query: string; setSection(id: SectionId): void; setQuery(q: string): void }
  export const useShell: UseBoundStore<StoreApi<ShellState>>;   // seule `section` est persistée

  // overlay.ts : adaptateur, simulé dans les tests
  export function hideOverlay(): Promise<void>;                 // invoke("hide_overlay")
  export function onOverlayShown(cb: () => void): Promise<() => void>; // listen("overlay-shown")
  ```
  Comportement : à `overlay-shown`, focus sur la barre de palette. `Échap` : si `query` n'est pas vide, on la vide ; sinon `hideOverlay()`. `Ctrl+K` : focus sur la barre de palette. Clic sur une icône : `setSection`. L'icône active prend `color` de sa section, avec un fond de la même couleur à environ 15 %. `SectionView` affiche le titre de la section et « Bientôt disponible » (texte secondaire). Chaque bouton de la colonne a un `aria-label` égal au `label` de sa section.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
// shell-store.test.ts
test("la section par défaut est home", () => expect(useShell.getState().section).toBe("home"));
test("seule la section est persistée", () => {
  useShell.getState().setSection("agenda"); useShell.getState().setQuery("abc");
  expect(JSON.parse(localStorage.getItem("quartz.shell")!).state).toEqual({ section: "agenda" });
});

// Shell.test.tsx (vi.mock("./overlay"))
test("Échap vide d'abord la saisie, puis masque", async () => {
  render(<Shell />); const input = screen.getByRole("searchbox");
  await user.type(input, "echo"); await user.keyboard("{Escape}");
  expect(input).toHaveValue(""); expect(hideOverlay).not.toHaveBeenCalled();
  await user.keyboard("{Escape}"); expect(hideOverlay).toHaveBeenCalledOnce();
});
test("cliquer sur une icône change de section", async () => {
  render(<Shell />); await user.click(screen.getByRole("button", { name: "Agenda" }));
  expect(screen.getByRole("heading", { name: "Agenda" })).toBeInTheDocument();
});
test("Ctrl+K remet le focus dans la palette", async () => {
  render(<Shell />); await user.click(screen.getByRole("button", { name: "Notes" }));
  await user.keyboard("{Control>}k{/Control}"); expect(screen.getByRole("searchbox")).toHaveFocus();
});
test("overlay-shown donne le focus à la palette", async () => {
  render(<Shell />); await act(() => shownCallback()); // callback capturé via le mock de onOverlayShown
  expect(screen.getByRole("searchbox")).toHaveFocus();
});
```

- [ ] **Étape 2 : lancer et vérifier l'échec** : `npm run test` → ÉCHEC
- [ ] **Étape 3 : implémenter**, dans l'esprit de la maquette B : colonne de 48 px fond `--q-bg`, barre de palette avec l'icône `Search`, le placeholder « Rechercher ou taper une commande… » et la touche `Ctrl K` affichée à droite, conteneur racine arrondi (`rounded-[14px]`, bordure `--q-border`, fond `--q-surface` à environ 97 % d'opacité)
- [ ] **Étape 4 : lancer et vérifier le succès** : `npm run test && npm run lint` → OK
- [ ] **Étape 5 : vérifier à la main** : `npm run tauri build -- --debug`, puis lancer `<binaire> --toggle` : le panneau arrondi apparaît sans bordure de fenêtre, le curseur est dans la palette, le clic ailleurs le masque, et la section active est conservée d'une ouverture à l'autre et après redémarrage.
- [ ] **Étape 6 : commit** : `feat: Shell Quartz (colonne d'icônes, palette, Échap)`

---

### Task 8 : Intégration Hyprland et documentation

**Fichiers :**
- Créer : `docs/linux-wayland.md`
- Modifier : `README.md` (lancement en dev, build, lien vers `docs/linux-wayland.md`)

- [ ] **Étape 1 : écrire `docs/linux-wayland.md`** : pourquoi Wayland n'a pas de raccourci natif ; Hyprland (`bind = CTRL SUPER, SPACE, exec, quartz --toggle` + règles de fenêtre pour la classe ou le titre `Quartz` : `float`, `center`, `pin`, `dimaround`, `noborder`, `noshadow`, et blur via `layerrule` ou `windowrule` selon la version) ; GNOME et KDE (raccourci personnalisé qui lance `quartz --toggle`) ; la variable `WEBKIT_DISABLE_DMABUF_RENDERER=1` en cas d'écran blanc.
- [ ] **Étape 2 : vérifier à la main** sous Hyprland : avec le binaire de debug dans le `PATH` et le bind ajouté, `Ctrl+Super+Espace` affiche et masque Quartz, l'arrière-plan est assombri, et le raccourci pressé vite cinq fois de suite laisse un état cohérent.
- [ ] **Étape 3 : commit** : `docs: Intégration Wayland et Hyprland`

---

**Reporté à l'étape 2 :** démarrage automatique (`tauri-plugin-autostart` avec `--hidden`), raccourci configurable, aide Wayland dans Paramètres.

**Fin de l'étape 1 :** `npm run test`, `npm run lint` et `cargo test` passent ; les vérifications manuelles des Tasks 4, 6, 7 et 8 sont OK ; on ouvre une PR `feature/socle` → `develop` (merge après validation de l'utilisateur).
