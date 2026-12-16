# Étape 6a — Projets (connexion GitHub, ajout, liste) : design

> Date : 2026-12-15 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.7 (et §5.9, §5.10 pour les réglages, GitHub et Firestore). Ce document la précise pour l'étape 6a.

## 1. Intention

Retrouver dans Quartz **ses dépôts GitHub existants, déjà clonés en local**, pour les consulter sans quitter l'overlay. C'est l'usage principal visé par l'utilisateur. L'étape 6 est découpée en quatre, *choix de l'utilisateur* :

- **6a (ce document)** : connexion GitHub, ajout d'un projet (depuis la liste des dépôts GitHub ou depuis un dossier), liste des projets synchronisée.
- **6b** : explorateur de fichiers et éditeur de code.
- **6c** : aperçu Git/GitHub et notes liées.
- **6d** : création d'un projet de zéro.

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- **Connexion GitHub** depuis Paramètres > Comptes, par la connexion par code (device flow), avec le jeton gardé dans le trousseau du système.
- **Ajouter un projet** depuis la **liste de ses dépôts GitHub**. Quartz trouve tout seul le clone dans le dossier de projets, et propose de cloner un dépôt qui ne l'est pas encore.
- **Ajouter un projet depuis un dossier** quelconque, dépôt Git ou pas, GitHub ou pas.
- **Liste des projets** synchronisée entre machines (nom, dépôt GitHub, dossier de notes) ; **chemin local propre à chaque machine**.
- Sur une machine où le dossier d'un projet manque : **le retrouver automatiquement** s'il est dans le dossier de projets, sinon proposer **Cloner** ou **Choisir…**.
- Dossier de notes proposé : **`Projets/<nom>`** dans la vault (*choix de l'utilisateur*).

### Non-objectifs (6a)
- Explorateur et éditeur : **6b**. En 6a, ouvrir un projet affiche une vue d'attente (§5.4).
- Branches, PR, commits, notes liées : **6c**.
- Création de zéro : **6d**.
- Dépôts d'organisations au-delà de ce que renvoie `GET /user/repos` ; GitHub Enterprise ; plusieurs comptes GitHub.
- Toute écriture Git (commit, pull, fetch automatique) ; le seul appel Git qui modifie le disque est `git clone`, à la demande.

### Anti-objectifs (échec même si « ça marche »)
- Un projet **rattaché au mauvais dossier** (mauvaise correspondance `origin` ↔ dépôt) sans que l'utilisateur le voie.
- Un dossier **supprimé ou modifié** quand on retire un projet de la liste.
- Le **jeton GitHub** ailleurs que dans le trousseau (Firestore, fichier, journal).
- Une section qui **attend le réseau** pour afficher la liste : elle s'affiche depuis le cache Firestore.

## 3. Contraintes

- Stack existante : Tauri 2, React 19, Zustand, Tailwind 4 (`--q-*`), Vitest ; Rust pour le système (fichiers, git, trousseau, OAuth). Icônes `lucide-react`, **aucun emoji**, interface en français.
- **Trousseau** : même mécanique que le refresh token Google (`src-tauri/src/google/secrets.rs`, service `dev.flowz5.quartz`), avec une entrée `github-token`.
- **Device flow** : les adresses `github.com/login/device/code` et `github.com/login/oauth/access_token` n'acceptent pas les appels venus d'une page (pas de CORS). Elles sont donc appelées par Rust (`ureq`, déjà présent). L'API `api.github.com` accepte les appels de page : la CSP `connect-src` reçoit `https://api.github.com`.
- **OAuth App GitHub** à créer avec l'utilisateur, avec le **device flow activé**. Son `client_id` est lu à la compilation (`QUARTZ_GITHUB_CLIENT_ID` dans `.env.local`, comme `QUARTZ_GOOGLE_CLIENT_ID`). Le device flow ne demande pas de secret. Procédure ajoutée à [`comptes.md`](comptes.md).
- **Scope** : `repo` (nécessaire pour lister et lire les dépôts privés).
- **Firestore** : `users/{uid}/projects/{id}` (règles déjà limitées à `users/{uid}/**`). La liste des projets demande donc d'être **connecté à Quartz**.
- **Réglages machine** : `MachineSettings` (`src-tauri/src/settings.rs`, `tauri-plugin-store`) ; `projectsDir` existe déjà.
- **Git** : la commande `git` du système, lancée par Rust.

## 4. Approches retenues

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Où vivent les projets | **Clones locaux** · lecture directe par l'API GitHub · les deux | **Clones locaux**, avec la liste GitHub à l'ajout | Les dépôts sont déjà clonés ; local = rapide, hors ligne, un seul code pour lire les fichiers et l'état Git. *Choix de l'utilisateur.* |
| Connexion GitHub | Tout dans l'interface · **Rust pour le device flow, interface pour l'API** | **Rust + interface** | Les adresses de connexion refusent les appels de page ; même schéma que Google (Rust garde le secret, l'interface appelle l'API avec le jeton). |
| Accès Git | Bibliothèque `git2` · **commande `git`** | **`git`** | Prévu par le plan ; utilise les identifiants déjà configurés ; rien de lourd à compiler. |
| Retrouver les clones | Demander chaque dossier · **parcourir le dossier de projets** | **Parcours** | L'utilisateur n'a rien à désigner quand ses clones sont au même endroit. |

## 5. Design

### 5.1 Connexion GitHub (Paramètres > Comptes)

Nouvelle ligne **GitHub** (« Projets et dépôts »), sous la ligne Google, visible dès que l'on est connecté à Quartz.

- **Non connecté** : bouton « Connecter GitHub ».
- **En cours** : Quartz affiche le **code** en grand (`WDJB-MJHT`) avec « Copier », ouvre `https://github.com/login/device` dans le navigateur système et attend. Bouton « Annuler ». Le code est aussi copié automatiquement.
- **Connecté** : « Connecté en tant que **login** » (avatar non affiché), bouton « Déconnecter » qui efface le jeton du trousseau de cette machine (pas de révocation côté GitHub, comme pour Google).
- **Erreurs** : code expiré, accès refusé par l'utilisateur, réseau, trousseau indisponible → message dans la ligne et retour à l'état « Non connecté ».

Côté Rust (`src-tauri/src/github/`) :
- `github_sign_in` : `POST /login/device/code` (client_id, scope `repo`), émet un événement avec `user_code`, `verification_uri`, `expires_in`, puis interroge `POST /login/oauth/access_token` à l'intervalle donné (en tenant compte de `slow_down`, `authorization_pending`, `expired_token`, `access_denied`). Le jeton obtenu va dans le trousseau. Une seule connexion à la fois ; `github_cancel` l'interrompt.
- `github_token` : renvoie le jeton du trousseau, ou une erreur `{ code: "reconnect" }` s'il n'y en a pas.
- `github_sign_out` : efface l'entrée.

Les jetons d'OAuth App n'expirent pas. Un `401` de l'API → jeton considéré comme perdu : état « Non connecté » avec « Reconnecter GitHub ».

### 5.2 Section Projets : la liste

```
Projets                                              [+ Ajouter]
  quartz        Flowz5/quartz          ~/dev/quartz
  topaze-notes  Flowz5/topaze-notes    introuvable ici   [Cloner] [Choisir…]
  memoire       (pas de dépôt GitHub)  ~/Documents/memoire
```

- Une ligne par projet, triée par nom : nom, dépôt GitHub (ou « pas de dépôt GitHub »), chemin local raccourci (`~`).
- **Chemin manquant sur cette machine** : avant d'afficher « introuvable ici », Quartz cherche le dépôt dans le dossier de projets (§5.5). S'il le trouve, il enregistre le chemin sans rien demander. Sinon : « Cloner » (si le projet a un dépôt GitHub) et « Choisir… ».
- **Chemin enregistré mais dossier disparu** : même affichage « introuvable ici ».
- Menu de la ligne : « Ouvrir », « Ouvrir le dépôt sur GitHub », « Renommer », « Retirer de la liste ». **Retirer ne touche à aucun fichier** (ni le dossier local, ni les notes) ; confirmation en une ligne.
- Liste vide : « Aucun projet. » et le bouton « Ajouter ».
- Non connecté à Quartz : « Connecte-toi à Quartz pour retrouver tes projets sur toutes tes machines. » et un lien vers Paramètres > Comptes.
- Clavier (focus dans la section) : `↑` `↓` pour se déplacer, `Entrée` pour ouvrir, `a` pour ajouter.

### 5.3 Ajouter un projet

Panneau qui remplace la liste (« Retour » ou `Échap` pour revenir).

```
Ajouter un projet
  [ filtrer…                           ]
  Flowz5/onyx-hub     privé    cloné : ~/dev/onyx-hub    [Ajouter]
  Flowz5/autre                 non cloné                 [Cloner et ajouter]
  Flowz5/quartz                déjà dans la liste
  ─ ou ─  [Choisir un dossier…]
```

- **Dépôts GitHub** : `GET /user/repos?per_page=100&sort=pushed` (toutes les pages), du plus récemment poussé au plus ancien, filtrables au clavier. Dépôts archivés affichés en atténué. Si GitHub n'est pas connecté : la liste est remplacée par « Connecte GitHub pour voir tes dépôts » et un bouton, et seul « Choisir un dossier… » reste.
- Pour chaque dépôt : **cloné** (avec le chemin trouvé, §5.5), **non cloné**, ou **déjà dans la liste**.
- **Ajouter** (dépôt cloné) → crée le projet : nom = nom du dépôt, dépôt = `owner/nom`, dossier de notes = `Projets/<nom>`, chemin local enregistré pour cette machine.
- **Cloner et ajouter** → `git clone <clone_url> <projectsDir>/<nom>` (§5.6), puis même création. Si `projectsDir` n'est pas réglé : Quartz demande de le choisir d'abord (sélecteur de dossier, enregistré dans les réglages).
- **Choisir un dossier…** → sélecteur système. Quartz lit l'`origin` du dossier : s'il pointe vers GitHub, le dépôt est renseigné ; sinon le projet n'a pas de dépôt. Si ce dépôt ou ce dossier est déjà dans la liste, Quartz le dit et n'ajoute rien. Nom = nom du dossier.
- Un **bandeau de confirmation** avant création montre le nom (modifiable) et le dossier de notes (`Projets/<nom>`, modifiable), puis « Ajouter ». Le dossier de notes n'est **pas créé** en 6a : il est seulement enregistré (6c s'en servira).

### 5.4 Ouvrir un projet (6a)

Vue projet minimale : titre (nom), dépôt GitHub avec lien, chemin local avec « Ouvrir le dossier » (gestionnaire de fichiers), dossier de notes, et la mention « L'explorateur et l'éditeur arrivent à l'étape suivante. » Retour à la liste par `Échap` ou le bouton « Projets ».

### 5.5 Retrouver un clone

Commande Rust `projects_scan(dir)` : parcourt `dir` sur **deux niveaux** (`dir/x` et `dir/x/y`), sans suivre les liens symboliques et en ignorant les dossiers cachés et `node_modules`. Un dossier qui contient `.git` est un dépôt : on n'explore pas en dessous. Pour chaque dépôt, Quartz lit l'URL de `origin` par `git -C <dossier> remote get-url origin`. La commande renvoie `[{ path, remote }]`.

Normalisation (en TS, testée) : `https://github.com/Owner/Repo(.git)`, `git@github.com:Owner/Repo(.git)`, `ssh://git@github.com/Owner/Repo(.git)` → `owner/repo` en minuscules. Une URL qui n'est pas GitHub → pas de dépôt. Si **plusieurs dossiers** ont le même dépôt, Quartz n'en choisit aucun automatiquement : il affiche « plusieurs clones trouvés » et laisse choisir.

Le dossier de projets peut être large (sur la machine de l'utilisateur, c'est `~`) : ignorer les dossiers cachés évite `.cache`, `.local`, etc. Le parcours tourne hors du fil principal et ne lit que les noms de dossiers, ce qui reste rapide sur deux niveaux.

Le parcours a lieu à l'ouverture du panneau « Ajouter » et quand un projet de la liste n'a pas de chemin valide sur la machine. Il n'y a pas de surveillance continue.

### 5.6 Clonage

Commande Rust `projects_clone(url, dest)` : refuse si `dest` existe déjà ; lance `git clone` avec `GIT_TERMINAL_PROMPT=0` (pas de question bloquante) ; en cas d'échec, renvoie la dernière ligne d'erreur de git et supprime le dossier partiellement créé. Pendant le clonage, la ligne affiche « Clonage… » sans pourcentage. URL utilisée : `clone_url` (HTTPS) fournie par GitHub, qui s'appuie sur les identifiants déjà configurés pour git. Vérifié sur la machine de l'utilisateur : clones existants en HTTPS, `credential.helper = store`.

### 5.7 Données

Firestore, `users/{uid}/projects/{id}` (id généré) :
```
{ name: string, repo: string | null /* "owner/nom" en minuscules */, notesDir: string /* relatif à la vault */, createdAt }
```
Lu champ par champ avec valeurs par défaut, comme `AccountSettings`. Suivi en temps réel (`onSnapshot`, cache local d'abord).

Réglages machine : nouveau champ `projectPaths: Record<string, string>` (id du projet → chemin absolu) dans `MachineSettings`. Retirer un projet efface aussi son entrée locale ; une entrée dont le projet n'existe plus est ignorée.

### 5.8 Palette

- Un résultat par projet (« Projet : quartz ») qui ouvre la section Projets sur ce projet.
- Action « Ajouter un projet ».

## 6. Tests

- Unitaires (TS) : normalisation des URL `origin`, correspondance dépôts ↔ clones (y compris doublons), lecture des documents Firestore, états de la liste (cloné, non cloné, déjà ajouté, introuvable), store de la section.
- Unitaires (Rust) : parcours du dossier sur une arborescence temporaire (profondeur, dossiers ignorés, liens symboliques), interprétation des réponses du device flow.
- À la main : connexion GitHub réelle, ajout depuis la liste, clonage d'un vrai dépôt, synchro sur une deuxième machine (ou après effacement des chemins locaux).

## 7. Laissé à l'implémenteur

- Découpage exact des composants et du store.
- Mise en cache de la liste des dépôts GitHub pendant la séance (rechargée à chaque ouverture du panneau « Ajouter », affichée depuis le cache en attendant).
- Libellés exacts des messages d'erreur.
