# Étape 8a — Distribution (paquets, publication, mises à jour) : design

> Date : 2026-12-15 · Statut : validé le 2026-12-16 · Plan : [`etape-8a-distribution.md`](etape-8a-distribution.md)
> Spec générale : [`plan.md`](plan.md), §8 (étape 8 « Finitions et packaging »). L'étape 7 Navigateur est reportée (choix de l'utilisateur). L'étape 8 est découpée : **8a Distribution** (ce document), **8b Finitions** (petits défauts reportés, à trier ensuite).

## 1. Intention

**Que n'importe qui puisse installer Quartz et le garder à jour** : Windows et les distributions Linux courantes (Arch comme l'utilisateur, Ubuntu, Mint, Debian, Fedora…). *Choix de l'utilisateur : « sur tout ».* Les mises à jour doivent arriver d'elles-mêmes autant que possible. *Choix de l'utilisateur.*

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- **Publication automatique sur GitHub** : pousser une étiquette `vX.Y.Z` lance la construction sur GitHub et crée une Release (brouillon) avec :
  - Linux : `.deb` (Ubuntu, Mint, Debian), `.rpm` (Fedora, openSUSE), `.AppImage` (toutes) ;
  - Windows : installeur `.exe` (NSIS) et `.msi`.
- **Arch** : un `PKGBUILD` `quartz-bin` dans le dépôt (`packaging/aur/`) qui reprend le `.deb` de la Release ; la publication sur l'AUR est faite par l'utilisateur (compte AUR), documentée.
- **Mises à jour** :
  - **Windows et AppImage** : Quartz vérifie au démarrage puis toutes les 6 h ; une nouvelle version → bandeau discret « Quartz X.Y.Z est disponible » + « Installer et redémarrer » (téléchargement signé, vérifié, puis relance).
  - **`.deb`, `.rpm`, AUR** : la mise à jour intégrée de Tauri ne sait pas remplacer un paquet système. Même bandeau, mais avec « Voir la nouvelle version » qui ouvre la page de la Release (ou rappelle `yay -Syu` pour l'AUR). *Limite technique, expliquée à l'utilisateur.*
  - Version de développement (lancée depuis `~/quartz`) : aucune vérification.
- **Vérifications sur chaque PR** (intégration continue) : tests front, `tsc`, lint, tests Rust, clippy, `cargo fmt`. *Ma proposition : la publication réutilise les mêmes garde-fous.*
- **Icône Quartz** à la place de l'icône par défaut de Tauri : un cristal de quartz stylisé, sobre, aux teintes de l'appli. *Ma proposition.*
- **Doc d'installation** (`docs/installation.md`) : téléchargement par système, avertissement Windows SmartScreen, avertissement Google « appli non validée » (voir §3), raccourci global sous Wayland (GNOME, KDE, Hyprland). **Doc de publication** (`docs/publier.md`) : monter la version, étiqueter, vérifier puis publier le brouillon, mettre à jour l'AUR.

### Non-objectifs
- Signature de code Windows (certificat payant) : SmartScreen affichera « Windows a protégé votre ordinateur » au premier lancement, contournable par « Informations complémentaires > Exécuter quand même ». Documenté.
- macOS, Flatpak, Snap, dépôt APT/RPM hébergé.
- **Vérification Google** : l'appli reste « En production, non vérifiée » (*choix de l'utilisateur*) : les autres utilisateurs voient l'avertissement Google et passent par « Paramètres avancés » ; plafond de 100 utilisateurs pour Agenda et Tâches. La vérification pourra être demandée plus tard sans changer le code.
- Navigateur (étape 7, reportée) et petits défauts (8b).

### Anti-objectifs
- **Une mise à jour non signée ou altérée installée** : la signature est vérifiée par Tauri avec la clé publique intégrée ; sinon rien n'est installé.
- **Un secret dans le dépôt** : clés Firebase, GitHub, Google et clé de signature uniquement dans les secrets GitHub (et `.env.local` en local).
- **Un paquet Linux qui ne démarre pas sur Ubuntu ou Debian** parce qu'il a été compilé sur un système trop récent : construction sur Ubuntu 22.04.
- Une mise à jour qui s'installe sans que l'utilisateur l'ait demandée, ou qui coupe un travail en cours (brouillon non enregistré) sans prévenir.

## 3. Contraintes

- Dépôt GitHub **public** (`Flowz5/quartz`) : les Releases sont téléchargeables sans compte, condition pour la mise à jour des autres.
- Clés lues à la compilation : `VITE_FIREBASE_*` (front) et `QUARTZ_GOOGLE_CLIENT_ID`, `QUARTZ_GOOGLE_CLIENT_SECRET`, `QUARTZ_GITHUB_CLIENT_ID` (Rust, `option_env!`). Sur GitHub, ce sont des secrets du dépôt passés en variables d'environnement à la construction (`build.rs` lit déjà `.env.local` en local ; l'environnement suffit en CI).
- Mises à jour : `tauri-plugin-updater` + `tauri-plugin-process` ; clé de signature générée par `tauri signer generate`, privée dans les secrets GitHub, publique dans `tauri.conf.json` ; point d'accès `https://github.com/Flowz5/quartz/releases/latest/download/latest.json` (fichier produit par `tauri-action`).
- Dépendance Linux : WebKitGTK 4.1 → Ubuntu 22.04+, Debian 12+, Mint 21+, Fedora 37+.
- Version unique `X.Y.Z` dans `package.json`, `src-tauri/Cargo.toml` et `src-tauri/tauri.conf.json`, contrôlée par la publication (étiquette ≠ version → échec).
- Flux Git de l'utilisateur : la publication part de `main` après merge de `develop` (avec son accord à chaque fois).

## 4. Approches

- **A. Construction et publication par GitHub Actions avec `tauri-action`** — *retenue (une seule voie raisonnable)*. Linux sur Ubuntu 22.04 (compatibilité), Windows sur une machine Windows de GitHub, Release et `latest.json` produits ensemble.
- **B. Construction locale sur le PC de l'utilisateur** — écartée : les paquets compilés sur Arch exigent des bibliothèques trop récentes pour Ubuntu/Debian, et Windows est impossible depuis Linux.

## 5. Design

### 5.1 Publication
- `.github/workflows/ci.yml` : sur chaque PR et chaque push vers `develop`/`main`, Ubuntu 22.04 : `npm ci`, `npm test`, `npx tsc --noEmit`, `npm run lint`, `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt --check` (dépendances système WebKitGTK installées).
- `.github/workflows/release.yml` : sur une étiquette `v*` : vérifie que l'étiquette égale la version des trois fichiers, puis matrice Ubuntu 22.04 + Windows, `tauri-action` en **brouillon** de Release, nom « Quartz X.Y.Z », avec `latest.json` signé. L'utilisateur relit et publie le brouillon (la mise à jour des autres ne part qu'à la publication).
- Script `npm run version -- X.Y.Z` (ou équivalent) qui met la version dans les trois fichiers.

### 5.2 Mises à jour dans Quartz
- Type d'installation détecté côté Rust : `appimage` (variable `APPIMAGE` présente), `windows`, `package` (Linux installé par `.deb`/`.rpm`/AUR : binaire sous `/usr`), `dev` (binaire de développement : `cfg!(debug_assertions)` ou chemin dans un dossier `target/`).
- Vérification au démarrage puis toutes les 6 h (pas en `dev`) ; erreur réseau → silencieuse, nouvelle tentative au prochain tour.
- Bandeau en bas de l'overlay (style « flash », persistant jusqu'à fermeture) : « Quartz X.Y.Z est disponible » + action selon le type :
  - `appimage`/`windows` : « Installer et redémarrer » → s'il reste un brouillon de projet ou une note en cours d'enregistrement, Quartz enregistre les notes (`flush`) et prévient pour les brouillons de projet (gardés dans `localStorage`, donc retrouvés après relance) ; téléchargement avec progression, installation, relance ;
  - `package` : « Voir la nouvelle version » (page de la Release).
  - « Plus tard » ferme le bandeau jusqu'au prochain lancement.
- Paramètres > Général : ligne « Version X.Y.Z » + « Rechercher une mise à jour ».

### 5.3 Arch (AUR)
- `packaging/aur/PKGBUILD` (`quartz-bin`, nom à vérifier sur l'AUR avant publication ; repli `quartz-overlay-bin`) : télécharge le `.deb` de la Release, l'extrait, dépendances `webkit2gtk-4.1`, `gtk3`, `libayatana-appindicator`. `.SRCINFO` régénéré à chaque version. Mise à jour décrite dans `docs/publier.md`.

### 5.4 Icône
- SVG source `src-tauri/icons/quartz.svg` (cristal hexagonal, facettes en dégradé quartz rose → améthyste discret, fond transparent), icônes générées par `npx tauri icon`. Icône de la barre système monochrome si celle d'aujourd'hui l'est.

## 6. Ce que l'utilisateur fera lui-même (documenté pas à pas)
- Ajouter les secrets du dépôt sur GitHub (valeurs de son `.env.local` + clé de signature générée localement).
- Relire et publier le brouillon de la première Release.
- Créer son compte AUR et publier `quartz-bin`.

## 7. Ce qui reste au constructeur
- Détails des workflows (cache, versions des actions), libellés exacts du bandeau, emplacement exact de « Rechercher une mise à jour ».
- Vérification de la règle `package` sur les chemins réels des paquets (`/usr/bin/quartz`).
