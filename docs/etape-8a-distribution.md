# Étape 8a — Distribution : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** Quartz s'installe sur Windows et les Linux courants depuis une Release GitHub construite automatiquement, et se tient à jour (installation intégrée pour Windows et AppImage, lien vers la Release pour `.deb`, `.rpm` et AUR).

**Architecture :** GitHub Actions : `ci.yml` (vérifications sur chaque PR) et `release.yml` (`tauri-action` sur une étiquette `v*`, Release en brouillon avec `latest.json` signé). Rust : `update.rs` détecte le type d'installation et lit la dernière version publiée pour les paquets système. TS : `src/update/` (comparaison de versions, store `useUpdate`, bandeau `UpdateBanner`, ligne « Version » des Paramètres) au-dessus de `@tauri-apps/plugin-updater` et `@tauri-apps/plugin-process`. Script `scripts/version.ts` pour la version unique.

**Stack :** existante + `tauri-plugin-updater`, `tauri-plugin-process` (Rust et JS), `tauri-apps/tauri-action`.

**Spec :** [`docs/distribution.md`](distribution.md) (design de l'étape 8a, validé le 2026-12-16), [`docs/plan.md`](plan.md) §8.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français.
- Version unique `X.Y.Z` dans `package.json` (+ racine de `package-lock.json`), `src-tauri/Cargo.toml` (+ entrée `quartz` de `Cargo.lock`), `src-tauri/tauri.conf.json`. Étiquette `vX.Y.Z` ≠ version → la publication échoue.
- Point d'accès des mises à jour : `https://github.com/Flowz5/quartz/releases/latest/download/latest.json`.
- Vérification au démarrage puis toutes les **6 h** ; jamais en `dev` ; erreur réseau automatique → silencieuse.
- Textes : « Quartz X.Y.Z est disponible », « Installer et redémarrer », « Voir la nouvelle version », « Plus tard », « Téléchargement… N % », « Installation… », « Mise à jour impossible : <erreur> », « Des fichiers de projet ne sont pas enregistrés. », « Installer quand même », « Annuler », « Version X.Y.Z », « Rechercher une mise à jour », « Quartz est à jour », « Vérification impossible ».
- Linux construit sur **Ubuntu 22.04** ; Windows sur `windows-latest`. Paquets : `deb`, `rpm`, `appimage`, `nsis`, `msi`.
- Aucun secret dans le dépôt : secrets GitHub `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `QUARTZ_GOOGLE_CLIENT_ID`, `QUARTZ_GOOGLE_CLIENT_SECRET`, `QUARTZ_GITHUB_CLIENT_ID`, `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/etape-8a-distribution` (existe, contient le design).

## Points de vigilance (revue)

1. **Étiquette avec `v`** : `latest.json` peut porter `0.2.0` ou `v0.2.0` ; la comparaison ignore le `v`, et une version égale ou plus ancienne n'affiche rien. Testé en tâche 3.
2. **Mise à jour pendant une édition** : une note non enregistrée est écrite avant l'installation ; un onglet de projet modifié demande confirmation. Testé en tâche 4.
3. **Hors ligne au démarrage** : aucune erreur visible ; la vérification manuelle, elle, dit « Vérification impossible ». Testé en tâche 4.
4. **Paquet système** (`/usr/bin/quartz`) : jamais d'« Installer et redémarrer » (qui échouerait), toujours le lien. Testé en tâches 2 et 4.
5. **Binaire de développement** lancé par le raccourci Hyprland (`target/debug/quartz`) : aucune vérification, aucun appel réseau. Testé en tâches 2 et 4.

---

### Task 1 : Version unique et intégration continue

**Files :**
- Create : `scripts/version.ts`, `scripts/version.test.ts`, `.github/workflows/ci.yml`
- Modify : `package.json` (script `version:set`)

**Interfaces :**
- `export function setVersion(files: VersionFiles, version: string): VersionFiles` — `VersionFiles = { packageJson, packageLock, cargoToml, cargoLock, tauriConf }` (textes). Remplace la version de chacun ; refuse (`throw`) une version hors `^\d+\.\d+\.\d+$`. Seule la première `version = ` de `[package]` dans `Cargo.toml`, et celle du bloc `name = "quartz"` dans `Cargo.lock`. Le reste du texte est inchangé (pas de reformatage JSON : remplacement ciblé).
- `export function readVersions(files: VersionFiles): string[]` — les cinq versions lues.
- CLI : `node scripts/version.ts set X.Y.Z` écrit les fichiers ; `node scripts/version.ts check vX.Y.Z` sort en code 1 avec « Étiquette vX.Y.Z, version des fichiers : … » si une version diffère. Script npm : `"version:set": "node scripts/version.ts set"`.

- [ ] **Step 1 : tests** `scripts/version.test.ts` (jeux de texte minimaux en dur) :
  - `met_la_version_partout` : `setVersion(f, "1.2.3")` puis `readVersions` → cinq fois `"1.2.3"`.
  - `ne_touche_pas_les_dependances` : `Cargo.toml` avec `serde = { version = "1" }` et `Cargo.lock` avec un autre paquet → leurs versions inchangées.
  - `refuse_une_version_invalide` : `"1.2"`, `"v1.2.3"`, `"1.2.3-beta"` → `throw`.
  - `conserve_le_reste` : texte identique hors de la ligne de version.
- [ ] **Step 2 :** `npx vitest run scripts` → échec.
- [ ] **Step 3 :** implémenter `scripts/version.ts` (TS exécuté directement par Node 24, sans dépendance).
- [ ] **Step 4 :** `npx vitest run scripts` → passe ; `node scripts/version.ts check v0.1.0` → code 0 ; `node scripts/version.ts check v0.1.1` → code 1.
- [ ] **Step 5 : `ci.yml`** : `on: pull_request` et `push` sur `develop`, `main` ; job `ubuntu-22.04` : `actions/checkout@v4`, `actions/setup-node@v4` (Node 24, cache npm), `dtolnay/rust-toolchain@stable` (composants `clippy`, `rustfmt`), `Swatinem/rust-cache@v2` (`workspaces: src-tauri`), `apt-get install libwebkit2gtk-4.1-dev librsvg2-dev patchelf libdbus-1-dev`, puis `npm ci`, `npm test`, `npx tsc --noEmit`, `npm run lint`, et dans `src-tauri` : `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`. Aucun secret : les `option_env!` absents sont déjà gérés.
- [ ] **Step 6 :** vérifier localement la même suite (`npm test && npx tsc --noEmit && npm run lint`, puis `cargo fmt --check && cargo clippy -q -- -D warnings && cargo test -q`) → tout passe.
- [ ] **Step 7 :** commit `ci: Version unique et vérifications sur chaque PR`.

### Task 2 : Type d'installation et plugins de mise à jour (Rust)

**Files :**
- Create : `src-tauri/src/update.rs`
- Modify : `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `package.json` (dépendances JS `@tauri-apps/plugin-updater`, `@tauri-apps/plugin-process`)

**Interfaces :**
- `#[derive(Serialize, PartialEq, Debug)] #[serde(rename_all = "lowercase")] pub enum InstallKind { Dev, Appimage, Windows, Package }`.
- `pub fn install_kind(exe: &Path, appimage: Option<&OsStr>, debug: bool, windows: bool) -> InstallKind` : `Dev` si `debug` ou si un composant du chemin vaut `target` ; sinon `Windows` si `windows` ; sinon `Appimage` si `appimage` est non vide ; sinon `Package`.
- `pub fn latest_version(json: &str) -> Option<String>` : champ `version` de `latest.json`, `v` initial retiré.
- Commandes : `update_info() -> UpdateInfo { version: String, kind: InstallKind }` (version = `app.package_info().version`), `update_latest() -> Result<Option<String>, String>` (GET du point d'accès via `ureq`, en `spawn_blocking`, puis `latest_version`).
- Configuration : `plugins.updater = { pubkey, endpoints: [<point d'accès>], windows: { installMode: "passive" } }` et `bundle.createUpdaterArtifacts = true` dans `tauri.conf.json` ; capacités `updater:default`, `process:allow-restart`.

- [ ] **Step 1 : tests** dans `update.rs` :
  - `dev_si_debug` : `install_kind("/usr/bin/quartz", None, true, false)` → `Dev`.
  - `dev_si_dossier_target` : `/home/x/quartz/src-tauri/target/release/quartz`, `debug=false` → `Dev`.
  - `appimage` : `/tmp/.mount_Quartz/usr/bin/quartz` avec `APPIMAGE=/home/x/Quartz.AppImage` → `Appimage` (le chemin monté contient `usr` : ce n'est pas `Package`).
  - `appimage_vide_ignore` : `Some("")` → `Package`.
  - `paquet_systeme` : `/usr/bin/quartz`, rien d'autre → `Package`.
  - `windows` : `C:\Program Files\Quartz\quartz.exe`, `windows=true` → `Windows`.
  - `version_lue` : `{"version":"v0.2.0","platforms":{}}` → `Some("0.2.0")` ; `{"version":"0.2.0"}` → `Some("0.2.0")` ; JSON invalide → `None`.
- [ ] **Step 2 :** `cargo test -q update` → échec.
- [ ] **Step 3 :** implémenter ; `cargo add tauri-plugin-updater tauri-plugin-process` (updater pour les cibles desktop), enregistrer les deux plugins dans `lib.rs`, ajouter les commandes ; `npm i @tauri-apps/plugin-updater @tauri-apps/plugin-process`.
- [ ] **Step 4 : clé de signature** : `npx tauri signer generate --ci -w ~/.tauri/quartz.key` (sans mot de passe, hors dépôt) ; coller le contenu de `~/.tauri/quartz.key.pub` dans `pubkey`. Vérifier `git status` : aucune clé privée suivie.
- [ ] **Step 5 :** `cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check` → passe ; `npm run tauri build -- --debug --no-bundle` → construit.
- [ ] **Step 6 :** commit `feat: Type d'installation et plugins de mise à jour`.

### Task 3 : Logique de mise à jour (store)

**Files :**
- Create : `src/update/version.ts`, `src/update/version.test.ts`, `src/update/api.ts`, `src/update/update-store.ts`, `src/update/update-store.test.ts`, `src/update/init.ts`
- Modify : `src/main.tsx` (`initUpdates()`), `src/projects/workspace/workspace-store.ts` (exporter l'écriture immédiate et la présence de brouillons)

**Interfaces :**
- `version.ts` : `export function isNewer(candidate: string, current: string): boolean` — `v` initial ignoré, comparaison numérique des trois nombres ; texte non conforme → `false`.
- `api.ts` : `getUpdateInfo(): Promise<{ version: string; kind: "dev" | "appimage" | "windows" | "package" }>` ; `getLatestVersion(): Promise<string | null>` ; `RELEASES_URL = "https://github.com/Flowz5/quartz/releases/latest"` ; ré-export de `check` (plugin-updater) et `relaunch` (plugin-process).
- `workspace-store.ts` : `useWorkspace.getState().persistNow(): void` (l'actuel `flush` interne) et `hasDrafts(): boolean` (un onglet a `draft !== null`).
- `useUpdate` (zustand) :
  - état : `current: string | null`, `kind`, `available: string | null`, `dismissed: boolean`, `phase: "idle" | "confirm" | "downloading" | "installing" | "error"`, `progress: number | null` (0–100), `error: string | null`, `manual: "checking" | "uptodate" | "failed" | null`.
  - `check(manual: boolean): Promise<void>` : `dev` → rien (manuel : `uptodate`). `appimage`/`windows` → `check()` du plugin ; `package` → `getLatestVersion()` ; `available` posé seulement si `isNewer`. Échec : automatique → silencieux ; manuel → `manual = "failed"`. Le `Update` du plugin est gardé hors état (variable du module) pour `install`.
  - `install(force = false): Promise<void>` : `useNotes.getState().flush()` attendu ; `persistNow()` ; si `hasDrafts()` et pas `force` → `phase = "confirm"` et stop ; sinon `downloadAndInstall` avec progression → `relaunch()`. Erreur → `phase = "error"`, `error`.
  - `dismiss()` : `dismissed = true` (jusqu'au prochain lancement : pas de persistance).
- `init.ts` : `initUpdates()` lit `getUpdateInfo`, puis `check(false)` tout de suite et toutes les 6 h (`setInterval`, 21 600 000 ms), rien en `dev`.

- [ ] **Step 1 : tests** `version.test.ts` : `isNewer("0.2.0","0.1.0")`, `isNewer("v0.10.0","0.9.9")` → vrai ; `isNewer("0.1.0","0.1.0")`, `isNewer("0.0.9","0.1.0")`, `isNewer("abc","0.1.0")` → faux.
- [ ] **Step 2 : tests** `update-store.test.ts` (API et plugins simulés par `vi.mock`) :
  - `dev_ne_verifie_rien` : ni `check` ni `getLatestVersion` appelés.
  - `appimage_nouvelle_version` : `check` renvoie `{ version: "0.2.0" }` → `available = "0.2.0"`.
  - `version_egale_rien` : `package`, `getLatestVersion` → `"v0.1.0"` pour `current = "0.1.0"` → `available = null`.
  - `hors_ligne_automatique_silencieux` / `hors_ligne_manuel` : rejet → `manual` reste `null` / devient `"failed"` ; `error` reste `null`.
  - `install_enregistre_les_notes_dabord` : `flush` résolu avant `downloadAndInstall`.
  - `install_brouillon_demande_confirmation` : `hasDrafts()` vrai → `phase = "confirm"`, pas de téléchargement ; `install(true)` → téléchargement puis `relaunch`.
  - `install_echec` : `downloadAndInstall` rejette → `phase = "error"`, `error` = message.
- [ ] **Step 3 :** `npx vitest run src/update` → échec.
- [ ] **Step 4 :** implémenter (y compris les deux exports du workspace) et appeler `initUpdates()` dans `main.tsx`.
- [ ] **Step 5 :** `npm test && npx tsc --noEmit && npm run lint` → passe.
- [ ] **Step 6 :** commit `feat: Recherche et installation des mises à jour`.

### Task 4 : Bandeau et Paramètres

**Files :**
- Create : `src/update/UpdateBanner.tsx`, `src/update/UpdateBanner.test.tsx`
- Modify : `src/app/Shell.tsx` (bandeau en bas de `<main>`), `src/settings/SettingsView.tsx` (groupe Général), `src/settings/SettingsView.test.tsx`

**Interfaces :**
- Consomme `useUpdate`, `RELEASES_URL`, `openUrl` (plugin opener).
- `UpdateBanner` : visible si `available && !dismissed` ; bandeau pleine largeur en bas de la zone principale (bordure `q-border`, fond `q-surface-2`, icône `Download` de Lucide), même ton que le « flash » mais persistant :
  - `appimage`/`windows` : « Quartz X.Y.Z est disponible » + « Installer et redémarrer » + « Plus tard » ; `downloading` → « Téléchargement… N % » (sans N si taille inconnue) ; `installing` → « Installation… » ; `confirm` → « Des fichiers de projet ne sont pas enregistrés. » + « Installer quand même » (`install(true)`) + « Annuler » (retour `idle`) ; `error` → « Mise à jour impossible : <erreur> » + « Plus tard ».
  - `package` : « Voir la nouvelle version » (`openUrl(RELEASES_URL)`) + « Plus tard ».
- Paramètres > Général : `Row` « Version X.Y.Z » avec bouton « Rechercher une mise à jour » (`check(true)`) et, à côté, « Quartz est à jour », « Quartz X.Y.Z est disponible » ou « Vérification impossible » selon `manual`/`available`. En `dev` : bouton absent, version suivie de « (développement) ».

- [ ] **Step 1 : tests** `UpdateBanner.test.tsx` : rien sans `available` ; `appimage` → bouton « Installer et redémarrer » appelle `install()` ; `package` → pas de ce bouton, « Voir la nouvelle version » ouvre `RELEASES_URL` ; « Plus tard » masque ; `confirm` → « Installer quand même » appelle `install(true)` ; `downloading` à 42 → « Téléchargement… 42 % ».
- [ ] **Step 2 : tests** `SettingsView.test.tsx` : « Version 0.1.0 » affichée ; clic sur « Rechercher une mise à jour » → `check(true)` ; `manual = "failed"` → « Vérification impossible » ; `dev` → pas de bouton.
- [ ] **Step 3 :** `npx vitest run src/update src/settings` → échec.
- [ ] **Step 4 :** implémenter.
- [ ] **Step 5 :** `npm test && npx tsc --noEmit && npm run lint` → passe.
- [ ] **Step 6 :** commit `feat: Bandeau de mise à jour et version dans les Paramètres`.

### Task 5 : Icône Quartz

**Files :**
- Create : `src-tauri/icons/quartz.svg`
- Modify : toutes les icônes de `src-tauri/icons/` (régénérées)

- [ ] **Step 1 :** dessiner `quartz.svg` (1024×1024, fond transparent) : cristal hexagonal vertical à pointe, 3 facettes visibles en dégradé quartz rose `#E8A3B8` → améthyste `#A98BE0`, arêtes légèrement plus claires ; lisible à 32 px (pas de détail fin).
- [ ] **Step 2 :** `npx tauri icon src-tauri/icons/quartz.svg` → les fichiers listés dans `bundle.icon` sont régénérés (la barre système reprend l'icône de la fenêtre).
- [ ] **Step 3 :** `npm run tauri build -- --debug --no-bundle` ; montrer à l'utilisateur l'icône à 32 px et 256 px ; ajuster selon son avis.
- [ ] **Step 4 :** commit `feat: Icône Quartz`.

### Task 6 : Publication et paquet Arch

**Files :**
- Create : `.github/workflows/release.yml`, `packaging/aur/PKGBUILD`, `packaging/aur/.SRCINFO`

**Interfaces :**
- `release.yml` : `on: push: tags: ["v*"]`. Job `version` (ubuntu-22.04) : `node scripts/version.ts check ${{ github.ref_name }}`. Job `build` (`needs: version`, matrice `ubuntu-22.04` / `windows-latest`) : mêmes préparations que `ci.yml` (dépendances système sur Ubuntu seulement), `npm ci`, puis `tauri-apps/tauri-action@v0` avec `tagName: ${{ github.ref_name }}`, `releaseName: "Quartz __VERSION__"`, `releaseDraft: true`, `includeUpdaterJson: true` ; `env` : les neuf secrets des contraintes globales + `GITHUB_TOKEN`. `permissions: contents: write`.
- `PKGBUILD` `quartz-bin` : `pkgver` = version, `arch=(x86_64)`, `depends=(webkit2gtk-4.1 gtk3 libayatana-appindicator)`, `provides=(quartz)`, `conflicts=(quartz)`, `source` = `.deb` de la Release (`Quartz_${pkgver}_amd64.deb`), `package()` extrait `data.tar.gz` dans `$pkgdir`.

- [ ] **Step 1 :** vérifier le nom sur l'AUR (`https://aur.archlinux.org/rpc/v5/info?arg[]=quartz-bin`) ; s'il est pris, `quartz-overlay-bin` partout.
- [ ] **Step 2 :** écrire `release.yml` ; le valider avec `actionlint` s'il est installé, sinon relire contre la doc de `tauri-action` (noms d'entrées exacts).
- [ ] **Step 3 :** écrire le `PKGBUILD` (`sha256sums=('SKIP')` jusqu'à la première Release, à remplacer à chaque version : documenté en tâche 7) ; `makepkg --printsrcinfo > .SRCINFO` → sans erreur.
- [ ] **Step 4 :** commit `ci: Publication des versions et paquet AUR`.

### Task 7 : Documentation

**Files :**
- Create : `docs/installation.md`, `docs/publier.md`
- Modify : `docs/plan.md` (étape 8 : 8a faite, liens), `README.md` s'il existe (lien vers l'installation)

- [ ] **Step 1 : `installation.md`** : téléchargement par système (Ubuntu/Mint/Debian `.deb`, Fedora `.rpm`, Arch `yay -S quartz-bin`, autres `.AppImage` + `chmod +x`, Windows `.exe`) ; versions minimales (Ubuntu 22.04, Debian 12, Mint 21, Fedora 37) ; SmartScreen (« Informations complémentaires > Exécuter quand même ») ; avertissement Google (« Paramètres avancés > Accéder à Quartz (non sécurisé) ») et plafond de 100 utilisateurs ; raccourci global sous Wayland (`quartz --toggle` : GNOME, KDE, Hyprland) ; mises à jour selon le type d'installation.
- [ ] **Step 2 : `publier.md`** : une fois : secrets GitHub (liste des neuf, où trouver chaque valeur, clé `~/.tauri/quartz.key`, mot de passe vide), compte AUR + clé SSH. À chaque version : `develop` → `main` (accord), `npm run version:set X.Y.Z`, commit, étiquette `vX.Y.Z`, push de l'étiquette, attendre le workflow, relire et publier le brouillon, puis AUR (`pkgver`, `updpkgsums`, `makepkg --printsrcinfo > .SRCINFO`, push vers `ssh://aur@aur.archlinux.org/quartz-bin.git`).
- [ ] **Step 3 :** commit `docs: Installation et publication`.

### Task 8 : Essai de bout en bout (avec l'utilisateur)

- [ ] **Step 1 :** pousser la branche, ouvrir la PR vers `develop` : `ci.yml` passe sur GitHub.
- [ ] **Step 2 :** l'utilisateur ajoute les secrets (`publier.md`). Après merge dans `develop` puis `main` (accord de l'utilisateur à chaque fois), la première vraie publication `v0.1.0` sert d'essai : le brouillon permet de tout vérifier avant de publier.
- [ ] **Step 3 :** sur le brouillon : six fichiers attendus (`.deb`, `.rpm`, `.AppImage`, `.exe`, `.msi`, `latest.json`) + signatures. L'utilisateur installe l'AppImage puis le `.deb` (ou le `PKGBUILD` local) et vérifie : démarrage, Google, GitHub, version dans les Paramètres.
- [ ] **Step 4 :** mise à jour réelle : publier `v0.1.1` (même flux) → l'AppImage `0.1.0` affiche le bandeau, installe et redémarre en `0.1.1` ; l'installation paquet affiche « Voir la nouvelle version ».
