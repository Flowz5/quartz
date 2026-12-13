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

La fenêtre est cachée au lancement : l'afficher avec le raccourci, l'icône de la barre système ou `quartz --toggle`.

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

Sous Wayland, Quartz n'enregistre pas de raccourci global : il faut lier `quartz --toggle` à un raccourci du compositeur et ajouter des règles de fenêtre pour l'overlay. Voir [docs/linux-wayland.md](docs/linux-wayland.md) (Hyprland, GNOME, KDE).

## Documentation

- [docs/plan.md](docs/plan.md) : design général
- [docs/etape-1-socle.md](docs/etape-1-socle.md) : plan de l'étape 1
