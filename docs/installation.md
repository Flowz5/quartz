# Installer Quartz

Les fichiers d'installation sont sur la page des versions : <https://github.com/Flowz5/quartz/releases/latest>.

## Linux

Quartz a besoin de WebKitGTK 4.1 : **Ubuntu 22.04**, **Debian 12**, **Linux Mint 21**, **Fedora 37** ou plus récents.

Le navigateur intégré a besoin des greffons GStreamer « good » pour lire les vidéos et le son : les paquets `.deb`, `.rpm` et AUR les installent d'eux-mêmes. Avec l'AppImage, les installer à la main s'ils manquent : `sudo apt install gstreamer1.0-plugins-good` (Ubuntu, Mint, Debian), `sudo dnf install gstreamer1-plugins-good` (Fedora), `sudo pacman -S gst-plugins-good` (Arch). Sans eux, Quartz coupe le média du navigateur après le premier plantage et l'indique en bas de la page.

| Système | Fichier | Installation |
|---|---|---|
| Ubuntu, Linux Mint, Debian | `Quartz_X.Y.Z_amd64.deb` | double-clic, ou `sudo apt install ./Quartz_X.Y.Z_amd64.deb` |
| Fedora, openSUSE | `Quartz-X.Y.Z-1.x86_64.rpm` | `sudo dnf install ./Quartz-X.Y.Z-1.x86_64.rpm` |
| Arch, Manjaro, EndeavourOS | AUR `quartz-bin` | `yay -S quartz-bin` (ou `paru -S quartz-bin`) |
| Toute autre distribution | `Quartz_X.Y.Z_amd64.AppImage` | `chmod +x Quartz_X.Y.Z_amd64.AppImage` puis le lancer |

## Windows

Télécharger `Quartz_X.Y.Z_x64-setup.exe` (ou le `.msi`) et le lancer.

Quartz n'est pas signé par un certificat payant : au premier lancement, Windows affiche **« Windows a protégé votre ordinateur »**. Cliquer sur **Informations complémentaires**, puis **Exécuter quand même**.

## Premier lancement

Quartz démarre caché. Raccourci par défaut : **Ctrl + Super + Espace** (modifiable dans Paramètres > Général).

### Raccourci global sous Wayland

Wayland ne laisse pas une application enregistrer un raccourci global : il faut associer la commande `quartz --toggle` à un raccourci du bureau. Paramètres > Général affiche les instructions adaptées à votre bureau, avec ce qu'il faut copier.

- **GNOME** : Paramètres → Clavier → Raccourcis clavier → Raccourcis personnalisés → +. Nom `Quartz`, commande `quartz --toggle`, raccourci Ctrl + Super + Espace.
- **KDE Plasma** : Configuration du système → Clavier → Raccourcis → Ajouter une nouvelle → Commande ou script. Commande `quartz --toggle`, raccourci Ctrl + Meta + Espace.
- **Hyprland** : copier le bloc proposé par Quartz dans `~/.config/hypr/hyprland.lua`, puis `hyprctl reload`.

Avec l'AppImage, remplacer `quartz` par le chemin complet du fichier `.AppImage`.

### Connexion Google

L'application Google de Quartz n'est pas encore vérifiée par Google. À la connexion, Google affiche **« Google n'a pas validé cette application »** : cliquer sur **Paramètres avancés**, puis **Accéder à Quartz (non sécurisé)**. Tant que la vérification n'est pas faite, l'Agenda et les Tâches sont limités à **100 utilisateurs**.

## Mises à jour

Quartz cherche une nouvelle version au démarrage puis toutes les 6 heures. Quand il en trouve une, un bandeau s'affiche en bas de la fenêtre :

- **Windows et AppImage** : « Installer et redémarrer ». Le téléchargement est vérifié (signature) avant d'être installé ; les notes en cours sont enregistrées avant la relance.
- **`.deb`, `.rpm`** : « Voir la nouvelle version » ouvre la page de la version ; installer le nouveau fichier comme la première fois. Le système de mise à jour intégré ne sait pas remplacer un paquet installé par le gestionnaire de paquets.
- **AUR** : la nouvelle version arrive avec `yay -Syu`.

Paramètres > Général affiche la version installée et permet de lancer une recherche à la main.
