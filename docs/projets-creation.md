# Étape 6d — Projets (création de zéro) : design

> Date : 2026-12-15 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.7 (« Créer de zéro »). Suite de [`projets.md`](projets.md) (6a), [`projets-editeur.md`](projets-editeur.md) (6b) et [`projets-git.md`](projets-git.md) (6c).

## 1. Intention

**Démarrer un nouveau projet en une fois depuis Quartz** : dossier local, dépôt Git initialisé, dépôt GitHub créé et poussé avec `main` et `develop` (le flux de travail habituel de l'utilisateur : branches `feature/*` depuis `develop`), dossier de notes dans la vault, projet ajouté à la liste. Sans terminal ni passage par github.com.

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- Entrée **« Créer un projet »** sur l'écran « Ajouter un projet » (à côté de « Choisir un dossier… ») et dans la palette.
- **Formulaire** : nom, description (facultative), **public ou privé** (privé par défaut), **modèle de `.gitignore`** : Node/TypeScript, Rust, Python, Tauri (Node + Rust), Aucun. *Choix de l'utilisateur pour les modèles.* Le dossier de notes (`Projets/<nom>`, modifiable) et le dossier de destination (`<dossier de projets>/<nom>`) sont affichés.
- **Étapes affichées une à une** (en attente, en cours, faite, échouée), dans l'ordre du plan :
  1. Dossier créé ;
  2. `git init -b main`, `README.md`, `.gitignore`, premier commit ;
  3. Dépôt GitHub créé, `origin` ajouté ;
  4. `main` poussée, `develop` créée et poussée, bascule sur `develop` ;
  5. Dossier de notes créé dans la vault ;
  6. Projet ajouté à la liste (Firestore + chemin de la machine).
- **En cas d'échec**, Quartz s'arrête sur l'étape fautive et affiche son message ; **« Réessayer »** reprend à cette étape (les étapes faites ne sont pas refaites). *Ma proposition.* Quand c'est fini : « Ouvrir le projet ».

### Non-objectifs
- Modèles de code (`package.json`, `Cargo.toml`, squelette d'appli), licence, CI.
- Création dans une organisation GitHub (toujours le compte connecté).
- Création sans GitHub (un dossier local seul) : non demandé ; « Choisir un dossier… » couvre déjà un dossier existant.
- Annuler ou défaire une création partielle (rien n'est supprimé automatiquement, ni le dossier ni le dépôt GitHub).

### Anti-objectifs
- **Écraser ou remplir un dossier existant** : refus avant de commencer.
- **Un dépôt GitHub créé puis orphelin** parce qu'une vérification évidente aurait échoué : le nom est vérifié sur GitHub avant la première étape.
- Un échec silencieux ou un état inconnu : chaque étape dit ce qu'elle a fait ou pourquoi elle a échoué.
- Une invite d'identifiants qui bloque (`GIT_TERMINAL_PROMPT=0`, comme le clone de 6a).

## 3. Contraintes

- GitHub connecté (6a, scope `repo`) : sans connexion, « Créer un projet » renvoie vers « Connecter GitHub ». Création par l'API REST `POST /user/repos` (`name`, `description`, `private`, `auto_init: false`) depuis TS, comme les autres appels GitHub.
- Git : commande du système (`git()` de `projects.rs`), identité Git de l'utilisateur pour le commit (si elle manque, l'étape 2 échoue avec le message de git). Le push passe par les identifiants déjà configurés (`credential.helper`) sur l'URL HTTPS `clone_url` renvoyée par GitHub.
- Dossier de projets : `MachineSettings.projectsDir` (réglable, `~` chez l'utilisateur) ; non réglé → l'écran le demande (lien vers les réglages Chemins).
- Enregistrement du projet : chemin de 6a (`fs.createProject` + `savePath`), dépôt `owner/nom` en minuscules.
- Messages de commit au format de l'utilisateur : premier commit **`chore: Initialisation du projet`**. *Ma proposition.*
- Pas d'emoji, icônes Lucide, interface en français, quartz rose `#E8A3B8`.

## 4. Approches

- **A. Une commande Rust par étape locale, enchaînées par un store TS** — *retenue (choix technique laissé par l'utilisateur)*. Chaque étape se montre et se relance seule (« Réessayer » à l'étape fautive), l'appel GitHub reste en TS avec le jeton comme partout ailleurs.
- **B. Une seule commande Rust qui fait tout et émet des événements de progression** — écartée : reprise après échec plus difficile, le jeton GitHub devrait passer côté Rust pour l'appel API.

## 5. Design

### 5.1 Formulaire

```
Créer un projet
  Nom            [ mon-outil            ]   → ~/mon-outil · github.com/flowz5/mon-outil
  Description    [ ...                  ]
  Visibilité     (•) Privé  ( ) Public
  .gitignore     [ Node/TypeScript ▾ ]   (Node/TypeScript, Rust, Python, Tauri, Aucun)
  Notes          [ Projets/mon-outil    ]
                                   [Annuler]  [Créer]
```

- **Nom** : lettres, chiffres, `-`, `_`, `.` ; pas de `.` au début ; 100 caractères au plus (règles de GitHub). Sinon : « Lettres, chiffres, - _ . seulement ». Le dossier et le dépôt portent ce nom tel quel.
- **Vérifications avant de commencer** (bouton « Créer » occupé pendant ce temps) : le dossier `<dossier de projets>/<nom>` n'existe pas (« Ce dossier existe déjà ») ; aucun dépôt `<login>/<nom>` sur GitHub (`GET /repos/{login}/{nom}` → 404 attendu ; sinon « Ce dépôt existe déjà sur GitHub ») ; aucun projet de la liste n'a ce dépôt.
- `Échap` ferme le formulaire ; `Ctrl+Entrée` crée.

### 5.2 Étapes

Liste des 6 étapes avec une icône d'état (cercle vide, chargement, coche, croix rose). Sous l'étape échouée : le message, puis « Réessayer » et « Fermer ».

| Étape | Fait | Échec typique |
|---|---|---|
| 1. Dossier | `create_dir` (pas `create_dir_all` du dernier niveau : refuse s'il existe) | dossier apparu entre-temps, droits |
| 2. Git local | `git init -b main`, écrit `README.md` (`# <nom>` + description) et `.gitignore` (modèle), `git add -A`, `git commit -m "chore: Initialisation du projet"` | identité Git absente |
| 3. GitHub | `POST /user/repos` puis `git remote add origin <clone_url>` | nom pris entre-temps (422), réseau, jeton refusé (→ « Reconnecter GitHub ») |
| 4. Branches | `git push -u origin main`, `git switch -c develop`, `git push -u origin develop` | identifiants (« Authentication failed »), réseau |
| 5. Notes | `vault_create_dir(Projets/<nom>)` | vault non réglée : étape **ignorée** (pas un échec), affichée « ignorée : vault non configurée » |
| 6. Liste | `fs.createProject` + `savePath` | hors ligne Firestore |

- « Réessayer » reprend à l'étape échouée avec les mêmes valeurs. Les commandes de l'étape 4 sont idempotentes à la reprise (push d'une branche déjà poussée : sans effet ; `develop` existe déjà : `git switch develop`). Étape 3 à la reprise : si le dépôt a été créé mais pas `origin`, le dépôt existant (au compte connecté, vide) est réutilisé.
- Fin : « Projet créé » + « Ouvrir le projet » (vue projet de 6b/6c) ; `Échap` revient à la liste.
- Quitter l'écran pendant une création : la création continue en arrière-plan jusqu'à la fin ou au premier échec ; revenir sur « Ajouter un projet » remontre l'écran des étapes tant qu'il n'est pas fermé.

### 5.3 Modèles de `.gitignore` (intégrés à Quartz)

Toujours en tête : `.env`, `.env.*` (sauf `!.env.example`), `.DS_Store`, `Thumbs.db`, `.idea/`, `.vscode/` (sauf `!.vscode/extensions.json`), `*.log`.
- **Node/TypeScript** : `node_modules/`, `dist/`, `build/`, `coverage/`, `*.tsbuildinfo`, `.vite/`.
- **Rust** : `target/`.
- **Python** : `__pycache__/`, `*.py[cod]`, `.venv/`, `venv/`, `.pytest_cache/`, `.mypy_cache/`, `dist/`, `build/`, `*.egg-info/`.
- **Tauri** : Node/TypeScript + `src-tauri/target/` + `src-tauri/gen/schemas/`.
- **Aucun** : seulement la partie commune.

## 6. Ce qui reste au constructeur

- Découpage des commandes Rust (une par étape locale, ou par groupe) et du store de création.
- Libellés exacts des étapes et placement du formulaire dans `AddProject`.
- Tests Rust sur un dépôt nu local en guise de « GitHub » pour l'étape 4.
