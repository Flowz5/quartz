# Étape 6d — Projets (création de zéro) : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** « Créer un projet » : un formulaire (nom, description, visibilité, modèle de `.gitignore`, dossier de notes) puis six étapes affichées une à une (dossier, Git local, dépôt GitHub, branches poussées, notes, liste), arrêt sur l'étape fautive et « Réessayer » qui reprend là.

**Architecture :** Rust : module `project_create.rs` avec une commande par étape locale (dossier, Git initial, `origin`, branches), toutes idempotentes à la reprise. TS : fonctions pures (`create/model.ts` : nom, modèles, README), appels GitHub (`createRepo`, `getRepo`) dans `github.ts`, un store `useCreate` qui enchaîne les étapes, puis l'écran `CreateProject` (nouvelle vue `{ kind: "create" }` de `useProjects`).

**Stack :** existante, aucune dépendance nouvelle.

**Spec :** [`docs/projets-creation.md`](projets-creation.md) (design de l'étape 6d), [`docs/projets.md`](projets.md) (6a), [`docs/plan.md`](plan.md) §5.7.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français, quartz rose `#E8A3B8`.
- Nom : `^[A-Za-z0-9_.-]+$`, pas de `.` au début, 100 caractères au plus ; sinon « Lettres, chiffres, - _ . seulement ».
- Messages : « Ce dossier existe déjà », « Ce dépôt existe déjà sur GitHub », « Ce projet est déjà dans la liste », « Choisir le dossier de projets », « Connecter GitHub », « Projet créé », « Ouvrir le projet », « Réessayer », « Fermer », « ignorée : vault non configurée ».
- Libellés des étapes : « Dossier », « Dépôt Git local », « Dépôt GitHub », « Branches main et develop », « Dossier de notes », « Ajout à la liste ».
- Premier commit : `chore: Initialisation du projet`. `README.md` = `# <nom>\n` + (`\n<description>\n` si non vide).
- Git : `git()` de `projects.rs` (sans invite : `GIT_TERMINAL_PROMPT=0`). Rien n'est supprimé automatiquement après un échec.
- Dépôt GitHub : `POST /user/repos` `{ name, description, private, auto_init: false }` ; dépôt enregistré `owner/nom` en minuscules.
- Modèles de `.gitignore` : texte exact du design §5.3 (partie commune en tête de chaque modèle).
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/etape-6d-projets`.

## Points de vigilance (revue)

1. **Dossier ou dépôt déjà existant** : refus avant toute étape, aucun fichier ni dépôt créé. Testé en tâches 1 et 3.
2. **Reprise après échec de l'envoi** (identifiants, réseau) : « Réessayer » relance l'étape 4 sans recommit ni recréer le dépôt ; `develop` déjà créée ne fait pas échouer. Testé en tâches 1 et 3.
3. **Reprise après échec de l'étape GitHub alors que le dépôt a été créé** : le dépôt existant est réutilisé, `origin` est posé ou corrigé. Testé en tâches 1 et 3.
4. **Vault non configurée** : étape 5 « ignorée », la création se termine. Testé en tâche 3.
5. **Quitter l'écran pendant la création** : elle continue ; rouvrir « Ajouter un projet » remontre les étapes. Testé en tâches 3 et 4.

---

### Task 1 : Étapes locales (Rust)

**Files :**
- Create : `src-tauri/src/project_create.rs`
- Modify : `src-tauri/src/lib.rs` (`mod project_create;`, commandes)

**Interfaces :**
- `pub fn make_dir(path: &Path) -> Result<(), String>` : parent doit exister ; `fs::create_dir` (refuse si le dossier existe : « Ce dossier existe déjà »).
- `pub fn init_repo(path: &Path, readme: &str, gitignore: &str) -> Result<(), String>` : si `HEAD` a déjà un commit, ne fait rien ; sinon `git init -b main`, écrit `README.md` et `.gitignore`, `git add -A`, `git commit -m "chore: Initialisation du projet"`.
- `pub fn set_origin(path: &Path, url: &str) -> Result<(), String>` : `git remote add origin <url>`, ou `git remote set-url origin <url>` si `origin` existe.
- `pub fn push_branches(path: &Path) -> Result<(), String>` : `git push -u origin main` ; `develop` : `git switch develop` si elle existe, sinon `git switch -c develop` ; `git push -u origin develop`.
- Commandes (spawn_blocking, erreurs `String` = dernière ligne de stderr) : `create_dir(path)`, `create_init(path, readme, gitignore)`, `create_origin(path, url)`, `create_push(path)`.

- [ ] **Step 1 : tests** (identité Git par variables d'environnement, `GIT_CONFIG_GLOBAL=/dev/null` dans les helpers de test ; les fonctions testées héritent de l'environnement du test — fixer l'identité avec `std::env::set_var` une fois dans un `Once` ou passer par `-c user.name=… ` seulement dans les tests : **règle : les fonctions ne fixent aucune identité, les tests posent `GIT_AUTHOR_*`/`GIT_COMMITTER_*` dans l'environnement du processus de test**) :
  - `dossier_existant_refuse` : `make_dir` sur un dossier existant → `Err("Ce dossier existe déjà")` ; parent absent → `Err`.
  - `init_complet` : `init_repo` → branche `main`, un commit `chore: Initialisation du projet`, fichiers `README.md` et `.gitignore` avec le contenu donné, arbre propre.
  - `init_relance_sans_effet` : deuxième `init_repo` → toujours un seul commit.
  - `origin_pose_puis_corrige` : `set_origin(a)` puis `set_origin(b)` → `git remote get-url origin` = `b`.
  - `branches_poussees_et_develop_courante` : dépôt nu local comme `origin` → après `push_branches`, le nu a `main` et `develop`, branche courante `develop`, `develop` suit `origin/develop`.
  - `reprise_de_l_envoi` : `push_branches` deux fois → deuxième `Ok`.
  - `envoi_impossible` : `origin` = chemin inexistant → `Err` non vide.
- [ ] **Step 2 :** `cd src-tauri && cargo test -q project_create` → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** `cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check` → tout passe.
- [ ] **Step 5 :** commit `feat: Étapes locales de la création d'un projet`.

---

### Task 2 : Nom, modèles et appels GitHub (TS)

**Files :**
- Create : `src/projects/create/model.ts`, `src/projects/create/model.test.ts`
- Modify : `src/projects/github.ts` (+ tests dans `src/projects/github.test.ts`)

**Interfaces :**
- `type Template = "node" | "rust" | "python" | "tauri" | "none"` ; `TEMPLATES: { id: Template; label: string }[]` dans l'ordre Node/TypeScript, Rust, Python, Tauri, Aucun.
- `nameError(name: string): string | null` ; `gitignoreFor(t: Template): string` (lignes du design §5.3, terminé par `\n`) ; `readmeFor(name: string, description: string): string`.
- `type StepId = "dir" | "git" | "github" | "push" | "notes" | "list"` ; `STEPS: { id: StepId; label: string }[]` (libellés des contraintes).
- `github.ts` : `getRepo(token, fullName): Promise<{ fullName: string; cloneUrl: string } | null>` (404 → `null`) ; `createRepo(token, { name, description, private }): Promise<{ fullName: string; cloneUrl: string }>` (422 → `{ code: "other", message: "Ce dépôt existe déjà sur GitHub" }`, 401 → `reconnect`).

- [ ] **Step 1 : tests** :
  - `nameError` : `"mon-outil"`, `"a.b_c"` → `null` ; `""`, `"mon outil"`, `"é"`, `".cache"`, 101 caractères → message.
  - `gitignoreFor("tauri")` contient `node_modules/`, `src-tauri/target/`, `.env` et `!.env.example` ; `gitignoreFor("none")` contient `.env` mais pas `node_modules/` ; `gitignoreFor("rust")` contient `target/`.
  - `readmeFor("x", "")` = `"# x\n"` ; `readmeFor("x", " Outil ")` = `"# x\n\nOutil\n"`.
  - `getRepo` : 404 → `null` ; 200 → `{ fullName, cloneUrl }`. `createRepo` : corps envoyé `{ name, description, private, auto_init: false }` en `POST` ; 422 → message « Ce dépôt existe déjà sur GitHub » ; 401 → `reconnect`.
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter (`get` existant étendu à la méthode et au corps, 404 traité par l'appelant).
- [ ] **Step 4 :** tests → PASS.
- [ ] **Step 5 :** commit `feat: Nom, modèles de .gitignore et création du dépôt GitHub`.

---

### Task 3 : Store de création `useCreate`

**Files :**
- Create : `src/projects/create/create-store.ts`, `src/projects/create/create-store.test.ts`
- Modify : `src/projects/projects-store.ts` (vue `{ kind: "create" }`, `openCreate()`, `openAdd()` → vue `create` si une création est affichée ; `register(draft)` = l'enregistrement de `confirmAdd` sans changement de vue, renvoie l'id)

**Interfaces :**
- `interface CreateForm { name: string; description: string; private: boolean; template: Template; notesDir: string }`
- `type StepState = "pending" | "running" | "done" | "failed" | "skipped"`
- `useCreate` : `{ form: CreateForm | null; steps: Record<StepId, StepState>; error: string | null /* étape échouée */; formError: string | null /* vérifications */; checking: boolean; projectId: string | null; repo: { fullName; cloneUrl } | null; path: string | null }` et
  `start(form): Promise<void>` (vérifications puis étapes), `retry(): Promise<void>` (reprend à la première étape non faite), `close(): void` (efface tout ; refusé pendant une étape `running`).
- Vérifications de `start` (dans cet ordre, `formError` sinon) : `nameError` ; GitHub connecté et `login` connu (« Connecter GitHub ») ; `projectsDir` réglé (« Choisir le dossier de projets ») ; `projects_check([path])` → absent (« Ce dossier existe déjà ») ; `getRepo(login/nom)` → `null` (« Ce dépôt existe déjà sur GitHub ») ; aucun projet de la liste avec ce dépôt (« Ce projet est déjà dans la liste »).
- Étapes : `dir` → `create_dir` ; `git` → `create_init(path, readmeFor, gitignoreFor)` ; `github` → `getRepo` puis `createRepo` s'il n'existe pas, puis `create_origin(path, cloneUrl)` ; `push` → `create_push` ; `notes` → `skipped` si `vaultPath` absent, sinon `createDir(notesDir)` de `notes/api` (déjà existant : pas une erreur) ; `list` → `useProjects.register({ path, repo: fullName.toLowerCase(), name, notesDir })`. 401 → `githubLost()`.

- [ ] **Step 1 : tests** (invoke, GitHub, notes et `useProjects.register` simulés) :
  - chemin heureux : six étapes `done` dans l'ordre ; `create_init` reçu avec le README et le `.gitignore` du modèle ; `register` reçoit `repo: "flowz5/mon-outil"` ; `projectId` posé.
  - vérifications : chaque message de refus, et **aucune commande** `create_*` ni `createRepo` appelée.
  - échec à `push` : `steps.push = "failed"`, `error` = message, étapes suivantes `pending` ; `retry()` → `create_dir`, `create_init` et `createRepo` **non rappelés**, `create_push` rappelé, fin `done`.
  - reprise à `github` après un `createRepo` réussi mais `create_origin` en échec : au `retry`, `getRepo` renvoie le dépôt, `createRepo` non rappelé, `create_origin` rappelé avec son `cloneUrl`.
  - vault non réglée : `notes` = `skipped`, `list` `done`.
  - `close()` pendant une étape en cours : sans effet ; après la fin : tout effacé.
  - `useProjects.openAdd()` alors qu'une création est affichée → vue `create`.
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** tests → PASS (suite `src/projects` verte).
- [ ] **Step 5 :** commit `feat: Enchaînement des étapes de création d'un projet`.

---

### Task 4 : Écran « Créer un projet »

**Files :**
- Create : `src/projects/create/CreateProject.tsx`, `src/projects/create/CreateProject.test.tsx`
- Modify : `src/projects/ProjectsView.tsx` (vue `create`), `src/projects/AddProject.tsx` (bouton « Créer un projet » à côté de « Choisir un dossier… »), `src/palette/providers/projects.ts` (résultat « Créer un projet »)

**Interfaces :**
- Formulaire : champs étiquetés « Nom », « Description », « Visibilité » (radios « Privé » coché par défaut, « Public »), « .gitignore » (`select`, Node/TypeScript par défaut), « Dossier de notes » (`Projets/<nom>` qui suit le nom tant qu'il n'a pas été modifié à la main) ; aperçu `<projectsDir court>/<nom> · github.com/<login>/<nom>` ; erreur de nom en direct ; « Créer » désactivé si nom invalide ou `checking` ; `formError` affiché sous le formulaire ; `Échap` (via `useCardKeys`) → retour, `Ctrl+Entrée` → créer.
- Étapes : liste `aria-label="Étapes"`, un `listitem` par étape avec le libellé et un état accessible (`aria-label` « <libellé> : en attente | en cours | faite | échouée | ignorée »). Échec : message + « Réessayer » + « Fermer ». Fin : « Projet créé » + « Ouvrir le projet » (→ `close()` puis `useProjects.open(projectId)`) + « Fermer ».
- GitHub non connecté : à la place du formulaire, bouton « Connecter GitHub » (réglages Comptes).

- [ ] **Step 1 : tests** : rendu du formulaire et valeurs par défaut ; nom « mon outil » → message, « Créer » désactivé ; dossier de notes qui suit le nom, puis plus après modification manuelle ; « Créer » → `start` avec le formulaire complet ; affichage des états d'étapes, de l'erreur, « Réessayer » → `retry` ; fin → « Ouvrir le projet » ; bouton « Créer un projet » de `AddProject` → `openCreate` ; palette : « Créer un projet » présent.
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** tests → PASS ; `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 5 :** commit `feat: Écran de création d'un projet`.

---

### Task 5 : Vérifications finales

- [ ] **Step 1 :** `npm test` (trois passages), `npx tsc --noEmit`, `npm run lint`, `npm run build` ; `cd src-tauri && cargo test && cargo clippy -- -D warnings && cargo fmt --check` → tout passe.
- [ ] **Step 2 :** `docs/plan.md` §8 : lien vers ce plan et le design sous 6d.
- [ ] **Step 3 :** build de test (`npm run tauri build -- --debug --no-bundle`) et test à la main avec l'utilisateur : création d'un projet privé de test (vérifier sur GitHub `main` et `develop`, branche locale `develop`, notes, liste), nom déjà pris, dossier existant, envoi coupé (réseau) puis « Réessayer ».
- [ ] **Step 4 :** commit `docs: Étape 6d dans le plan` ; pousser la branche et ouvrir la PR vers `develop`.
