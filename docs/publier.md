# Publier une version de Quartz

La publication est faite par GitHub Actions (`.github/workflows/release.yml`) quand une étiquette `vX.Y.Z` est poussée. Elle produit une Release **en brouillon** : rien n'est visible ni proposé en mise à jour avant que le brouillon soit publié.

## Une seule fois

### Secrets du dépôt

GitHub → `Flowz5/quartz` → Settings → Secrets and variables → Actions → **New repository secret**, pour chacun :

| Secret | Valeur |
|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | les lignes du même nom de `.env.local` |
| `QUARTZ_GOOGLE_CLIENT_ID`, `QUARTZ_GOOGLE_CLIENT_SECRET`, `QUARTZ_GITHUB_CLIENT_ID` | les lignes du même nom de `.env.local` |
| `TAURI_SIGNING_PRIVATE_KEY` | le contenu du fichier `~/.tauri/quartz.key` (`cat ~/.tauri/quartz.key`) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | **ne pas le créer** : la clé actuelle n'a pas de mot de passe, et un secret absent vaut une chaîne vide. Seulement si la clé est régénérée avec un mot de passe (voir plus bas). |

La clé `~/.tauri/quartz.key` signe les mises à jour ; sa clé publique est dans `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`). **La sauvegarder** (gestionnaire de mots de passe) : si elle est perdue, les installations existantes ne pourront plus se mettre à jour d'elles-mêmes.

Pour changer de clé : `npx tauri signer generate -w ~/.tauri/quartz.key` (avec mot de passe), recopier `~/.tauri/quartz.key.pub` dans `pubkey`, mettre à jour les deux secrets. Les installations antérieures devront être mises à jour à la main une fois.

### Compte AUR

1. Créer un compte sur <https://aur.archlinux.org/register> et y ajouter sa clé SSH publique (My Account → SSH Public Key).
2. `git clone ssh://aur@aur.archlinux.org/quartz-bin.git ~/aur/quartz-bin` (dépôt vide la première fois).

## À chaque version

1. Merger `develop` dans `main` (PR), sur `main` à jour :
   ```sh
   npm run version:set X.Y.Z
   git commit -am "chore: Version X.Y.Z"
   git tag vX.Y.Z
   git push origin main vX.Y.Z
   ```
   Une étiquette qui ne correspond pas à la version des fichiers fait échouer la publication.
2. Attendre la fin du workflow **Publication** (onglet Actions, environ 15 minutes).
3. Sur la page Releases, ouvrir le brouillon « Quartz X.Y.Z » : vérifier la présence du `.deb`, `.rpm`, `.AppImage`, `.exe`, `.msi`, des fichiers `.sig` et de `latest.json`. Écrire les notes de version, puis **Publish release**. Les installations existantes voient la mise à jour dans les 6 heures.
4. Ramener `main` dans `develop` (`git switch develop && git merge main && git push`).
5. AUR :
   ```sh
   cd ~/quartz/packaging/aur
   sed -i "s/^pkgver=.*/pkgver=X.Y.Z/; s/^pkgrel=.*/pkgrel=1/" PKGBUILD
   updpkgsums
   makepkg --printsrcinfo > .SRCINFO
   makepkg -si            # essai local
   cp PKGBUILD .SRCINFO ~/aur/quartz-bin/
   cd ~/aur/quartz-bin && git commit -am "Quartz X.Y.Z" && git push
   ```
   Committer aussi `packaging/aur` dans le dépôt Quartz.
