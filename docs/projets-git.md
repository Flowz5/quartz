# Étape 6c — Projets (aperçu Git/GitHub et notes liées) : design

> Date : 2026-12-15 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.7. Suite de [`projets.md`](projets.md) (6a) et [`projets-editeur.md`](projets-editeur.md) (6b). Ce document la précise pour l'étape 6c.

## 1. Intention

**Voir d'un coup d'œil où en est un projet** sans ouvrir de terminal ni GitHub : sur quelle branche on est, si on est en avance ou en retard, quels fichiers sont modifiés, quelles pull requests attendent (et si leurs vérifications passent), ce qui a été fait récemment. Et **retrouver les notes du projet** rangées dans la vault (`Projets/<nom>`). L'usage principal reste la consultation des dépôts GitHub déjà clonés (6a).

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- **Aperçu** enrichi : branche courante et avance/retard sur sa branche suivie, nombre de fichiers modifiés, pull requests ouvertes avec l'état de leurs vérifications, branches locales, derniers commits ; les informations de 6a restent (dépôt, dossier local, dossier de notes).
- **Onglet « Notes »**, fixe, juste après « Aperçu » : les notes du dossier de notes du projet ; un clic ouvre la note **dans la section Notes**. *Choix de l'utilisateur.* « Nouvelle note » la crée dans ce dossier.
- **État Git dans l'explorateur** (reporté par 6b) : fichiers modifiés, nouveaux, supprimés ou en conflit marqués ; un dossier qui en contient porte un point.
- **`git fetch` discret** pour que l'avance et le retard soient à jour. *Proposition retenue (réglée par moi, non contestée).*

### Non-objectifs (6c)
- Toute action Git en écriture sur le dossier de travail : commit, checkout, pull, merge, stash (plan §5.7). `git fetch` ne touche qu'aux références distantes.
- Diff d'un fichier, historique d'un fichier, blame.
- Créer, commenter ou merger une pull request ; issues ; Actions au-delà de l'état des vérifications.
- Ouvrir les notes dans la vue projet (option écartée par l'utilisateur).
- Création de projet de zéro : **6d**.

### Anti-objectifs
- **Un dossier de travail modifié par Quartz** : fichier, index ou branche courante changés.
- **Une invite d'identifiants** qui bloque (terminal, fenêtre `askpass`) ou un `fetch` qui gèle l'overlay.
- **Un aperçu qui ment** : avance/retard affichés comme à jour alors que le `fetch` a échoué, sans le dire.
- Un overlay ralenti : l'Aperçu s'affiche tout de suite avec l'état local, le réseau vient après.

## 3. Contraintes

- Git : **la commande `git` du système** (plan §5.7), déjà utilisée en 6a (`projects.rs`, fonction `git()` sans fenêtre sous Windows, `GIT_TERMINAL_PROMPT=0` pour le clone). Les dépôts de l'utilisateur sont clonés en HTTPS avec `credential.helper = store` : `fetch` fonctionne sans invite.
- GitHub : jeton de 6a (`githubToken()`, scope `repo`), appels depuis TS vers `api.github.com` (CSP déjà ouverte). Jeton refusé → `githubLost()` (« Reconnecter GitHub »), comme en 6a.
- Racine du projet : `project_paths[id]` côté Rust ; l'interface ne passe que l'id (comme 6b).
- Notes : `useNotes` (une note ouverte à la fois, `open(path)`, `createNote(path)` qui crée les dossiers parents, `entries` = toute la vault) ; section changée par `useShell.setSection("notes")`.
- Pas d'emoji, icônes Lucide, interface en français, quartz rose `#E8A3B8` par petites touches.

## 4. Approches

- **A. `git` du système appelé depuis Rust, une commande qui rassemble l'état local ; GitHub en GraphQL depuis TS** — *retenue (choix technique laissé par l'utilisateur)*. Fidèle au plan, réutilise les identifiants déjà configurés pour `fetch`, une seule requête GitHub pour les PR et leurs vérifications.
- **B. Bibliothèque Git embarquée (`git2`/`gix`)** — écartée : dépendance lourde, n'utilise pas les identifiants du système pour `fetch`, contraire au plan.
- **C. GitHub en REST** — écartée pour les PR : l'état des vérifications demande un appel par PR (`/commits/{sha}/check-runs`) ; GraphQL donne `statusCheckRollup` dans la même requête.

## 5. Design

### 5.1 Données Git (Rust)

Commande `project_git(id)` → `GitInfo | null` (`null` : le dossier n'est pas un dépôt Git) :
- `branch` (nom, ou `null` si HEAD détaché, avec alors `head` = hash court), `upstream` (`origin/develop` ou `null`), `ahead`, `behind` ;
- `changes` : `Record<chemin relatif, "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflict">` (index et dossier de travail confondus : l'état le plus visible l'emporte, `conflict` d'abord) ;
- `branches` : branches locales `{ name, current, upstream, ahead, behind }`, triées branche courante d'abord puis par date du dernier commit ;
- `commits` : les 15 derniers de HEAD `{ hash, short, subject, author, date (ISO) }`.

Sources : `git status --porcelain=v2 --branch -z` (branche, suivi, avance/retard, fichiers), `git for-each-ref refs/heads` (branches et leur suivi), `git log -n 15` (format délimité). Tous en lecture, `GIT_OPTIONAL_LOCKS=0` pour ne pas prendre le verrou de l'index.

Commande `project_fetch(id)` : `git fetch --prune --quiet` avec `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS` neutralisé, sans entrée standard, **délai maximal 20 s** (processus tué au-delà). Échec → message court (dernière ligne de stderr, ou « Délai dépassé »).

### 5.2 Pull requests (TS)

Une requête GraphQL `POST https://api.github.com/graphql` : les 20 PR ouvertes du dépôt, les plus récemment mises à jour d'abord, avec `number, title, url, isDraft, headRefName, baseRefName, updatedAt, author.login` et l'état des vérifications du dernier commit (`statusCheckRollup.state` : `SUCCESS`, `FAILURE`/`ERROR`, `PENDING`/`EXPECTED`, ou aucune). Seulement si le projet a un dépôt GitHub et que GitHub est connecté. 401 → `githubLost()`. Dépôt introuvable (404, dépôt supprimé ou sans accès) → « Dépôt GitHub inaccessible ».

### 5.3 Aperçu

```
┌ Aperçu │ Notes │ App.tsx │ ───────────────────────────────────────────────┐
│ develop  ↑2 ↓1  origin/develop · 3 fichiers modifiés                       │
│ Récupéré il y a 2 min  [Actualiser]                                        │
│                                                                           │
│ PULL REQUESTS                                                             │
│  ✓ #9  feat: Étape 6b - projets     feature/etape-6b → develop   il y a 3 h │
│  ● #8  Brouillon : …                 …                                     │
│                                                                           │
│ BRANCHES                                                                  │
│  develop ↑2 ↓1 · main · feature/x (sans suivi)                             │
│                                                                           │
│ DERNIERS COMMITS                                                          │
│  7aa4c63  merge: Étape 6b - projets              auteur · il y a 1 h        │
│                                                                           │
│ Dépôt GitHub · Dossier local · Dossier de notes      (informations de 6a) │
└───────────────────────────────────────────────────────────────────────────┘
```

- L'état local s'affiche dès l'ouverture ; `fetch` puis relecture ensuite ; les PR en parallèle.
- **`fetch` automatique** à l'ouverture de l'Aperçu, puis au plus une fois toutes les **5 minutes** par projet (à l'affichage de l'overlay ou en revenant sur l'Aperçu) ; « Actualiser » le force. Pendant le `fetch` : « Récupération… ». Échec : « Récupération impossible : <message> » et l'heure du dernier `fetch` réussi reste affichée (sinon « jamais récupéré »).
- Icônes Lucide pour les vérifications (coche verte, croix rose, point ambré, rien si aucune).
- Clic sur une PR → page GitHub ; clic sur un commit → `https://github.com/<repo>/commit/<hash>` (sans dépôt GitHub : pas de lien).
- Pas de dépôt Git : section Git remplacée par « Ce dossier n'est pas un dépôt Git. ». Pas de dépôt GitHub ou GitHub non connecté : section PR absente (non connecté : ligne « Connecter GitHub pour voir les pull requests » qui ouvre les réglages Comptes).
- Dates relatives en français (« il y a 3 h », « hier », puis date courte).

### 5.4 Onglet Notes

- Liste des notes `.md` sous le dossier de notes du projet (récursif), chemin affiché relatif à ce dossier, triées par chemin. Lues dans `useNotes.entries`.
- Clic → `useNotes.open(chemin)` puis section Notes.
- « Nouvelle note » : champ de nom en place, `Entrée` crée `<dossier>/<nom>.md` (dossier créé au besoin) puis bascule sur la section Notes. Nom vide ou déjà pris : refusé avec un message.
- Dossier absent : « Aucune note pour ce projet. » + « Nouvelle note ». Vault non réglée ou introuvable : « Vault non configurée » avec lien vers les réglages.

### 5.5 Explorateur

- Couleur du nom selon `changes` : modifié = ambre, nouveau/non suivi = vert, supprimé = rose barré (le fichier n'est plus listé s'il n'existe plus), conflit = rose. Lettre discrète à droite (`M`, `A`, `U`, `D`, `C`).
- Un dossier qui contient un changement porte un point.
- `changes` relu avec l'état Git : ouverture du projet, affichage de l'overlay, après chaque `Ctrl+S`.

### 5.6 Rafraîchissement

- `project_git` : à l'ouverture du projet, à l'affichage de l'overlay (projet ouvert), après un `Ctrl+S`, après un `fetch`.
- Pas de surveillance des fichiers (comme 6b).
- Un projet introuvable sur la machine : rien de Git, Aperçu comme en 6a, onglet Notes disponible quand même.

## 6. Ce qui reste au constructeur

- Découpage exact des structures Rust et du parseur `porcelain=v2` (tests sur des dépôts temporaires créés par `git init`).
- Où vivent l'état Git et les PR (store dédié `useGit` ou extension de `useWorkspace`).
- Teintes exactes (reprendre celles de la coloration 6b).
