# Quartz

Appli desktop de gestion générale : notes, emploi du temps, projets, et plus encore.

Quartz tourne en arrière-plan et s'affiche en overlay centré, avec un raccourci global, la commande `quartz --toggle` ou l'icône de la barre système.

## Prérequis

- Node.js et npm
- Rust (stable)
- Linux : `webkit2gtk-4.1` et `libayatana-appindicator` (Arch : `sudo pacman -S --needed webkit2gtk-4.1 libayatana-appindicator`)

## Développement

```sh
npm install
npm run tauri dev
```

Sans argument, Quartz affiche sa fenêtre au lancement ; avec `--hidden`, il démarre caché (c'est le mode du démarrage automatique). Ensuite : raccourci, icône de la barre système ou `quartz --toggle`.

Les réglages propres à la machine (raccourci, démarrage automatique, masquage, chemins) se changent dans l'onglet Paramètres et sont stockés dans `~/.local/share/dev.flowz5.quartz/settings.json`.

Tests et lint :

```sh
npm run test
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
```

## Build

```sh
npm run tauri build                          # release + paquets
npm run tauri build -- --debug --no-bundle   # binaire de debug seul : src-tauri/target/debug/quartz
```

## Linux / Wayland

Sous Wayland, Quartz n'enregistre pas de raccourci global : il faut lier `quartz --toggle` à un raccourci du compositeur et ajouter des règles de fenêtre pour l'overlay. L'onglet Paramètres affiche l'aide adaptée à votre compositeur. Voir [docs/linux-wayland.md](docs/linux-wayland.md) (Hyprland, GNOME, KDE).

## Comptes

La connexion (email ou Google) et la synchronisation des réglages sont optionnelles. Elles demandent une configuration Google Cloud / Firebase et un fichier `.env.local` (modèle : `.env.example`) : voir [docs/comptes.md](docs/comptes.md).

## Documentation

- [docs/plan.md](docs/plan.md) : design général
- [docs/etape-1-socle.md](docs/etape-1-socle.md) : plan de l'étape 1
- [docs/etape-2a-parametres.md](docs/etape-2a-parametres.md) : plan de l'étape 2a
- [docs/etape-2b-comptes.md](docs/etape-2b-comptes.md) : plan de l'étape 2b
- [docs/comptes.md](docs/comptes.md) : configuration des comptes
