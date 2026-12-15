# Comptes : configuration

Quartz fonctionne sans compte. Pour activer la connexion (email ou Google) et la synchronisation des réglages, il faut configurer une fois le projet Google Cloud / Firebase, puis remplir `.env.local`.

Projet utilisé : **`quartz-9fbf7`** (offre Spark, gratuite).

## 1. Google Cloud

Activer d'abord les deux API dans la bibliothèque d'API : [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=quartz-9fbf7) et [Google Tasks API](https://console.cloud.google.com/apis/library/tasks.googleapis.com?project=quartz-9fbf7). Sans elles, la connexion Google marche mais l'Agenda affiche « Google : … has not been used in project … or it is disabled ».

Dans la [console Google Cloud](https://console.cloud.google.com/auth/overview?project=quartz-9fbf7), section **Google Auth Platform** :

1. **Branding** : nom `Quartz`, adresse d'assistance et coordonnées du développeur. Pas de logo : un logo déclenche une validation par Google. Pour pouvoir publier, Google demande aussi une page d'accueil et des règles de confidentialité. Des adresses sur le domaine Firebase du projet suffisent (`https://quartz-9fbf7.firebaseapp.com`, `https://quartz-9fbf7.firebaseapp.com/confidentialite`), avec `quartz-9fbf7.firebaseapp.com` dans les domaines autorisés.
2. **Accès aux données** : ajouter les scopes suivants. Ceux de l'Agenda et de Tasks n'apparaissent qu'une fois les API activées (voir plus haut) ; sinon, les coller dans « Ajouter manuellement ».
   - `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
   - `https://www.googleapis.com/auth/calendar.events`
   - `https://www.googleapis.com/auth/calendar.readonly`
   - `https://www.googleapis.com/auth/tasks`
3. **Audience** : type **Externe**, puis **Publier l'application**. Le statut doit être **« En production »**. L'application reste non vérifiée : c'est voulu (usage personnel). En mode « Test », les refresh tokens expireraient au bout de 7 jours.
4. **Clients** : créer un client de type **Application de bureau** (`Quartz desktop`). Garder son ID et son **code secret** pour `.env.local` : Google l'exige à l'échange du code. La console ne l'affiche qu'à la création (ou via le JSON téléchargé) ; s'il est perdu, ajouter un nouveau code secret sur la page du client.

## 2. Firebase

Dans la [console Firebase](https://console.firebase.google.com/project/quartz-9fbf7) :

1. **Authentication > Sign-in method** : activer **Adresse e-mail/Mot de passe** et **Google**. Dans le fournisseur Google, ne pas modifier l'« ID client Web » rempli automatiquement. L'ID du client de bureau peut être ajouté sous « Ajoutez à la liste d'autorisation les ID client de projets externes » ; comme il est du même projet, ce n'est normalement pas nécessaire.
2. **Paramètres du projet > Vos applications** : enregistrer une application **Web** (`</>`, surnom `Quartz`, sans Hosting). Le bloc `firebaseConfig` affiché donne les valeurs `VITE_FIREBASE_*`.
3. **Firestore Database > Règles** : coller le contenu de [`firestore.rules`](../firestore.rules) et publier. Chaque utilisateur n'accède qu'à `users/{son uid}/**`.

## 2 bis. GitHub (étape 6)

Sur github.com : **Settings > Developer settings > OAuth Apps > New OAuth App**.

1. Nom : `Quartz` ; *Homepage URL* et *Redirect URI* : `http://127.0.0.1` (inutilisées par la connexion par code, mais obligatoires).
2. Cocher **Enable Device Flow** ; laisser **Expire user access tokens** décoché (Quartz ne gère pas le renouvellement du jeton GitHub).
3. Copier le **Client ID** dans `.env.local` (`QUARTZ_GITHUB_CLIENT_ID`). Aucun secret n'est nécessaire.

## 3. `.env.local`

À la racine du dépôt, copier `.env.example` en `.env.local` (ignoré par git) et le remplir :

| Clé | Source |
|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | `firebaseConfig` de l'application Web |
| `QUARTZ_GOOGLE_CLIENT_ID`, `QUARTZ_GOOGLE_CLIENT_SECRET` | client OAuth « Application de bureau » |
| `QUARTZ_GITHUB_CLIENT_ID` | OAuth App GitHub (§2 bis) |

Les clés `QUARTZ_*` ne sont lues que par la partie Rust, **à la compilation** (`src-tauri/build.rs`) : après une modification, recompiler. Elles ne sont jamais exposées à l'interface.

## Fonctionnement

- **Connexion Google** : Quartz ouvre le navigateur système sur la page de consentement, attend le retour sur `http://127.0.0.1:<port>/` (PKCE, 5 minutes au plus, annulable), puis réaffiche l'overlay. Le jeton d'identité est passé à Firebase. Le **refresh token** reste côté Rust, dans le trousseau du système (service `dev.flowz5.quartz`, entrée `google-refresh-token`).
- **Connexion GitHub** (Paramètres > Comptes) : Quartz demande un code à GitHub, l'affiche (et le copie), ouvre `https://github.com/login/device`, puis attend la validation. Le jeton (scope `repo`) va dans le trousseau, entrée `github-token`. « Déconnecter » l'efface de cette machine sans le révoquer.
- **Compte email** : il peut lier un compte Google ensuite (Paramètres > Comptes > « Lier un compte Google »), nécessaire pour l'Agenda.
- **Réglages synchronisés** : document Firestore `users/{uid}/settings/account` (couleur d'accent pour l'instant), avec cache local : ils s'appliquent aussi hors ligne.

## Dépannage

- **« Google n'a pas validé cette application »** à la connexion : normal. Cliquer sur « Paramètres avancés », puis « Accéder à Quartz (non sécurisé) ».
- **« Trousseau système indisponible »** : aucun service Secret Service ne tourne. Lancer `gnome-keyring-daemon` ou KWallet (vérifier avec `busctl --user list | grep secrets`).
- **« Reconnecter Google »** affiché : l'accès a été révoqué depuis le compte Google, ou le trousseau de cette machine ne contient pas de jeton. Cliquer sur le bouton.
- **« Comptes non configurés sur cette installation »** : une des clés `VITE_FIREBASE_*` manque dans `.env.local`.
- **« Connexion GitHub non configurée »** ou **« mal configurée »** : `QUARTZ_GITHUB_CLIENT_ID` manque, ou *Enable Device Flow* n'est pas coché sur l'OAuth App.
- **« Connexion Google non configurée »** : une des clés `QUARTZ_*` manque ; la remplir puis recompiler.
