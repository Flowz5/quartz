# Étape 6a — Projets (connexion GitHub, ajout, liste) : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** une section Projets qui liste les projets de l'utilisateur (synchronisés par Firestore, chemin local par machine), permet d'en ajouter depuis la liste de ses dépôts GitHub (clone retrouvé ou cloné) ou depuis un dossier, et une connexion GitHub par code dans Paramètres > Comptes.

**Architecture :** Rust pour le système : connexion GitHub par code (device flow) et jeton dans le trousseau (`src-tauri/src/github/`), parcours de dossiers, `git`, clonage (`src-tauri/src/projects.rs`), chemins locaux dans `MachineSettings`. Front dans `src/projects/` : fonctions pures (URL `origin`, correspondances), client GitHub par `fetch` avec le jeton, documents Firestore, store Zustand, vues. Même schéma que Google : Rust garde le secret, l'interface appelle l'API.

**Stack :** existante (Tauri 2, React 19, Zustand, Tailwind 4, Vitest, `ureq`, `keyring-core`, Firestore). Aucune dépendance nouvelle.

**Spec :** [`docs/projets.md`](projets.md) (design de l'étape 6a), [`docs/plan.md`](plan.md) §5.7.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français. Couleur Projets : quartz rose `#E8A3B8`.
- GitHub : scope `repo` ; `client_id` lu à la compilation par `option_env!("QUARTZ_GITHUB_CLIENT_ID")` ; pas de secret ; entrée de trousseau `github-token`, service `dev.flowz5.quartz`.
- CSP `connect-src` : ajouter `https://api.github.com`. Les adresses `github.com/login/...` ne sont appelées que par Rust.
- Firestore : `users/{uid}/projects/{id}` = `{ name: string, repo: string | null, notesDir: string, createdAt }` ; `repo` = `owner/nom` en **minuscules**.
- Machine : `MachineSettings.projectPaths: Record<id, cheminAbsolu>` (Rust `HashMap<String, String>`, `#[serde(default)]`).
- Dossier de notes par défaut : `Projets/<nom>` ; **jamais créé en 6a**.
- Parcours : **deux niveaux**, sans liens symboliques, sans dossiers cachés ni `node_modules` ; un dossier qui contient `.git` n'est pas exploré plus bas.
- Clonage : `git clone <clone_url> <projectsDir>/<nom>` avec `GIT_TERMINAL_PROMPT=0` ; refus si la destination existe.
- **Retirer un projet ne touche à aucun fichier.**
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/etape-6a-projets`.

## Points de vigilance (revue)

1. **Mauvais dossier rattaché** : `https://github.com/Flowz5/Quartz.git`, `git@github.com:flowz5/quartz` et `ssh://git@github.com/Flowz5/quartz/` donnent tous `flowz5/quartz` ; `https://gitlab.com/flowz5/quartz` ne donne rien ; deux clones du même dépôt → aucune attribution automatique. Testé en tâches 4 et 6.
2. **Clonage sur un dossier existant ou qui échoue** : un dossier existant n'est jamais touché ; un échec supprime seulement le dossier créé par ce clonage. Testé en tâche 3.
3. **Retirer un projet** : le document Firestore et l'entrée `projectPaths` disparaissent, aucun appel de suppression de fichiers. Testé en tâche 6.
4. **Jeton GitHub refusé (401)** : la ligne GitHub passe à « Reconnecter GitHub », le panneau Ajouter propose de se connecter, la liste des projets reste affichée. Testé en tâches 5 et 8.
5. **Échap dans le panneau Ajouter ou la vue projet** : revient à la liste, ne masque pas Quartz. Testé en tâches 7 et 8.

---

### Task 1 : Trousseau partagé

Extraire la mécanique du trousseau de `google/secrets.rs` pour qu'elle serve aussi à GitHub.

**Files :**
- Create : `src-tauri/src/keyring.rs`
- Modify : `src-tauri/src/google/secrets.rs`, `src-tauri/src/lib.rs` (`mod keyring;`)

**Interfaces :**
- Produit (`crate::keyring`), toutes avec le service `dev.flowz5.quartz`, erreur = message `"Trousseau système indisponible : …"` :
  - `pub fn store(entry: &str, secret: &str) -> Result<(), String>`
  - `pub fn load(entry: &str) -> Result<Option<String>, String>` (`NoEntry` → `Ok(None)`)
  - `pub fn delete(entry: &str) -> Result<(), String>` (`NoEntry` → `Ok(())`)
- `google/secrets.rs` garde ses fonctions publiques actuelles et convertit l'erreur en `GoogleError { code: Keyring }`.

- [ ] **Step 1 :** déplacer `ensure_store`, `failed` et l'ouverture de l'entrée dans `keyring.rs` sans changer le comportement (magasin refermé après une erreur).
- [ ] **Step 2 :** `cd src-tauri && cargo test && cargo clippy -- -D warnings` → tout passe (97 tests Rust).
- [ ] **Step 3 :** commit `refactor: Trousseau partagé entre Google et GitHub`.

---

### Task 2 : Connexion GitHub côté Rust

**Files :**
- Create : `src-tauri/src/github/mod.rs`, `src-tauri/src/github/device.rs` (logique pure), `src-tauri/src/github/commands.rs`
- Modify : `src-tauri/src/lib.rs` (`mod github;`, `.manage(GithubState::default())`, commandes), `src-tauri/tauri.conf.json` (CSP), `docs/comptes.md`

**Interfaces :**
- Produit (`device.rs`) :
  - `GithubErrorCode` (sérialisé camelCase) : `Cancelled`, `Denied`, `Expired`, `NotConfigured`, `Keyring`, `Network`, `Reconnect`, `Other` ; `GithubError { code, message }`, même forme que `GoogleError`.
  - `pub struct DeviceCode { device_code: String, user_code: String, verification_uri: String, expires_in: u64, interval: u64 }`
  - `pub fn parse_device_code(status: u16, body: &str) -> Result<DeviceCode, GithubError>`
  - `pub enum Poll { Token(String), Pending, SlowDown, }` et `pub fn parse_poll(status: u16, body: &str) -> Result<Poll, GithubError>`
- Produit (commandes Tauri) :
  - `github_device_code() -> Result<DeviceCodeView, GithubError>` : `POST https://github.com/login/device/code` (`Accept: application/json`, form `client_id`, `scope=repo`), garde `device_code` dans `GithubState`, ouvre `verification_uri` dans le navigateur système, renvoie `{ userCode, verificationUri, expiresIn }` (camelCase).
  - `github_wait() -> Result<(), GithubError>` : interroge `POST https://github.com/login/oauth/access_token` (form `client_id`, `device_code`, `grant_type=urn:ietf:params:oauth:grant-type:device_code`) toutes les `interval` secondes, `+5 s` à chaque `slow_down`, jusqu'au jeton (rangé par `keyring::store("github-token", …)`), une erreur, l'expiration ou l'annulation. Une seule attente à la fois (même mécanique `Arc<AtomicBool>` que `google_sign_in`).
  - `github_cancel()`, `github_token() -> Result<String, GithubError>` (absent → `Reconnect`, `"GitHub n'est pas connecté sur cette machine"`), `github_status() -> Result<bool, GithubError>`, `github_sign_out() -> Result<(), GithubError>`.
  - `client_id` absent ou vide → `NotConfigured`, `"Connexion GitHub non configurée (voir docs/comptes.md)"`.

- [ ] **Step 1 : tests de `device.rs`**

```rust
#[test] fn code_lu() {
    let d = parse_device_code(200, r#"{"device_code":"dc","user_code":"WDJB-MJHT","verification_uri":"https://github.com/login/device","expires_in":899,"interval":5}"#).unwrap();
    assert_eq!((d.user_code.as_str(), d.interval), ("WDJB-MJHT", 5));
}
#[test] fn flux_desactive() {
    assert_eq!(parse_device_code(200, r#"{"error":"device_flow_disabled"}"#).unwrap_err().code, GithubErrorCode::NotConfigured);
}
#[test] fn attente() {
    assert_eq!(parse_poll(200, r#"{"error":"authorization_pending"}"#).unwrap(), Poll::Pending);
    assert_eq!(parse_poll(200, r#"{"error":"slow_down","interval":10}"#).unwrap(), Poll::SlowDown);
}
#[test] fn jeton() {
    assert_eq!(parse_poll(200, r#"{"access_token":"gho_x","token_type":"bearer","scope":"repo"}"#).unwrap(), Poll::Token("gho_x".into()));
}
#[test] fn fins() {
    assert_eq!(parse_poll(200, r#"{"error":"expired_token"}"#).unwrap_err().code, GithubErrorCode::Expired);
    assert_eq!(parse_poll(200, r#"{"error":"access_denied"}"#).unwrap_err().code, GithubErrorCode::Denied);
    assert_eq!(parse_poll(502, "<html>").unwrap_err().code, GithubErrorCode::Other);
}
```

- [ ] **Step 2 :** `cargo test github` → échec (module absent).
- [ ] **Step 3 :** écrire `device.rs` puis `commands.rs` (agent `ureq` avec `http_status_as_error(false)`, délai 20 s ; erreur de transport → `Network`, `"GitHub injoignable, vérifiez la connexion"`).
- [ ] **Step 4 :** CSP : `connect-src ipc: http://ipc.localhost https://*.googleapis.com https://api.github.com`.
- [ ] **Step 5 :** `docs/comptes.md` : section « GitHub » — github.com > Settings > Developer settings > OAuth Apps > New OAuth App (nom Quartz, URL de page d'accueil et de callback `http://127.0.0.1`, inutilisée), cocher **Enable Device Flow**, copier le Client ID dans `.env.local` en `QUARTZ_GITHUB_CLIENT_ID=…`.
- [ ] **Step 6 :** `cargo test && cargo clippy -- -D warnings` → tout passe.
- [ ] **Step 7 :** commit `feat: Connexion GitHub par code et jeton dans le trousseau`.

---

### Task 3 : Dossiers de projets côté Rust

**Files :**
- Create : `src-tauri/src/projects.rs`
- Modify : `src-tauri/src/settings.rs` (champ `project_paths`, commande), `src-tauri/src/lib.rs`

**Interfaces :**
- Produit (commandes Tauri, erreurs en `String` française) :
  - `projects_scan(dir: String) -> Result<Vec<ScannedRepo>, String>` avec `ScannedRepo { path: String, remote: Option<String> }` (camelCase) ; `remote` = sortie de `git -C <path> remote get-url origin`, `None` si la commande échoue. Asynchrone (`spawn_blocking`).
  - `projects_remote(path: String) -> Result<Option<String>, String>` (même lecture pour un seul dossier ; erreur `"Dossier introuvable"` s'il n'existe pas).
  - `projects_check(paths: Vec<String>) -> Vec<bool>` (vrai si c'est un dossier existant).
  - `projects_clone(url: String, dest: String) -> Result<(), String>` (asynchrone).
  - `projects_open_dir(path: String) -> Result<(), String>` (gestionnaire de fichiers via `app.opener().open_path`).
  - `set_project_path(id: String, path: Option<String>) -> Result<MachineSettings, String>` dans `settings.rs` (`None` efface l'entrée).
- Fonctions pures testées : `pub fn find_repos(dir: &Path) -> Vec<PathBuf>` (parcours seul) ; `pub fn clone_into(url: &str, dest: &Path) -> Result<(), String>`.

- [ ] **Step 1 : tests sur une arborescence temporaire** (`std::env::temp_dir()` + nom aléatoire, nettoyée en fin de test)

```rust
#[test] fn deux_niveaux_seulement() { /* a/.git, b/c/.git, d/e/f/.git → a et b/c, pas d/e/f */ }
#[test] fn ignore_caches_et_node_modules() { /* .cache/x/.git, node_modules/y/.git → rien */ }
#[test] fn pas_de_descente_dans_un_depot() { /* a/.git et a/sous/.git → a seulement */ }
#[cfg(unix)] #[test] fn liens_symboliques_ignores() { /* lien → dossier contenant .git → rien */ }
#[test] fn clone_refuse_destination_existante() { /* dest existe avec un fichier → Err, fichier toujours là */ }
#[test] fn clone_rate_nettoie() { /* url = chemin local inexistant → Err non vide, dest absente */ }
#[test] fn clone_local_reussi() { /* `git init` d'une source temporaire avec un commit, clone → dest/.git existe */ }
```

Ajouter dans `settings.rs` : `#[test] fn chemins_de_projets_par_defaut_vides()` (`parse_settings(Some(json!({})))` → `project_paths` vide) et lecture d'un objet `{"projectPaths": {"p1": "/x"}}`.

- [ ] **Step 2 :** `cargo test projects` → échec.
- [ ] **Step 3 :** écrire `projects.rs` ; `clone_into` : refuse si `dest` existe (`"Le dossier … existe déjà"`), lance `git clone` avec `GIT_TERMINAL_PROMPT=0`, en cas d'échec renvoie la dernière ligne non vide de stderr (ou `"git introuvable"` si la commande ne se lance pas) et supprime `dest` s'il a été créé.
- [ ] **Step 4 :** `cargo test && cargo clippy -- -D warnings` → tout passe.
- [ ] **Step 5 :** commit `feat: Parcours, lecture d'origin et clonage des projets`.

---

### Task 4 : Logique pure des projets

**Files :**
- Create : `src/projects/model.ts`
- Test : `src/projects/model.test.ts`
- Modify : `src/settings/api.ts` (`projectPaths: Record<string, string>` dans `MachineSettings`, `setProjectPath`)

**Interfaces :**
- Produit :
  - `interface Project { id: string; name: string; repo: string | null; notesDir: string }`
  - `interface Repo { fullName: string /* minuscules */; displayName: string /* casse GitHub */; name: string; private: boolean; archived: boolean; cloneUrl: string; htmlUrl: string }`
  - `interface ScannedRepo { path: string; remote: string | null }`
  - `repoFromRemote(url: string | null): string | null`
  - `parseProject(id: string, data: unknown): Project | null` (sans `name` texte non vide → `null` ; `repo` normalisé en minuscules ; `notesDir` absent → `Projets/<name>`)
  - `parseRepos(json: unknown): Repo[]` (réponse de `GET /user/repos`)
  - `clonesByRepo(scanned: ScannedRepo[]): Map<string, string[]>` (dépôt → chemins)
  - `type RepoStatus = { kind: "added" } | { kind: "cloned"; path: string } | { kind: "several"; paths: string[] } | { kind: "missing" }`
  - `repoStatus(repo: Repo, projects: Project[], clones: Map<string, string[]>): RepoStatus`
  - `assignMissing(projects: Project[], paths: Record<string, string>, existing: Set<string>, clones: Map<string, string[]>): Record<string, string>` (pour chaque projet avec dépôt, sans chemin existant sur la machine et avec **un seul** clone : id → chemin)
  - `notesDirFor(name: string): string` → `` `Projets/${name}` ``
  - `shortPath(path: string, home: string | null): string` (`/home/x/dev/q` → `~/dev/q`)
  - `api.setProjectPath(id: string, path: string | null): Promise<MachineSettings>`

- [ ] **Step 1 : tests**

```ts
test.each([
  ["https://github.com/Flowz5/Quartz.git", "flowz5/quartz"],
  ["https://github.com/flowz5/quartz", "flowz5/quartz"],
  ["git@github.com:Flowz5/quartz.git", "flowz5/quartz"],
  ["ssh://git@github.com/Flowz5/quartz/", "flowz5/quartz"],
  ["https://gitlab.com/flowz5/quartz", null],
  ["https://github.com/flowz5", null],
  [null, null],
])("repoFromRemote(%s)", (url, repo) => expect(repoFromRemote(url)).toBe(repo));

test("deux clones du même dépôt : aucune attribution", () => {
  const clones = clonesByRepo([{ path: "/a/q", remote: "https://github.com/f/q" }, { path: "/b/q", remote: "git@github.com:f/q.git" }]);
  expect(assignMissing([{ id: "p", name: "q", repo: "f/q", notesDir: "Projets/q" }], {}, new Set(), clones)).toEqual({});
  expect(repoStatus(repo("f/q"), [], clones)).toEqual({ kind: "several", paths: ["/a/q", "/b/q"] });
});

test("chemin existant gardé, chemin disparu remplacé par le clone unique", () => {
  const clones = clonesByRepo([{ path: "/home/u/q", remote: "https://github.com/f/q" }]);
  const p = { id: "p", name: "q", repo: "f/q", notesDir: "Projets/q" };
  expect(assignMissing([p], { p: "/old/q" }, new Set(["/old/q"]), clones)).toEqual({});
  expect(assignMissing([p], { p: "/old/q" }, new Set(), clones)).toEqual({ p: "/home/u/q" });
});

test("dépôt déjà dans la liste", () => {
  expect(repoStatus(repo("f/q"), [{ id: "p", name: "q", repo: "f/q", notesDir: "" }], new Map()).kind).toBe("added");
});

test("parseProject : notesDir par défaut, repo en minuscules, nom requis", () => {
  expect(parseProject("p", { name: "Quartz", repo: "Flowz5/Quartz" })).toEqual({ id: "p", name: "Quartz", repo: "flowz5/quartz", notesDir: "Projets/Quartz" });
  expect(parseProject("p", { repo: "f/q" })).toBeNull();
});
```

(`repo(fullName)` : petite fabrique de `Repo` dans le fichier de test.) Ajouter des cas pour `parseRepos` (champs `full_name`, `name`, `private`, `archived`, `clone_url`, `html_url` ; entrée non tableau → `[]`) et `shortPath`.

- [ ] **Step 2 :** `npx vitest run src/projects/model.test.ts` → échec.
- [ ] **Step 3 :** écrire `model.ts` et compléter `settings/api.ts`.
- [ ] **Step 4 :** test → PASS ; `npx tsc --noEmit` → propre.
- [ ] **Step 5 :** commit `feat: Correspondance des dépôts GitHub et des clones locaux`.

---

### Task 5 : Client et connexion GitHub côté interface

**Files :**
- Create : `src/projects/github.ts`, `src/projects/github-store.ts`, `src/account/GitHubRow.tsx`
- Test : `src/projects/github-store.test.ts`, `src/account/GitHubRow.test.tsx`
- Modify : `src/account/AccountGroup.tsx` (ligne GitHub sous Google, si connecté à Quartz)

**Interfaces :**
- Produit (`github.ts`) : `deviceCode(): Promise<{ userCode: string; verificationUri: string; expiresIn: number }>`, `waitForToken(): Promise<void>`, `cancel()`, `status(): Promise<boolean>`, `signOut()`, `getToken(): Promise<string>`, `fetchUser(token): Promise<{ login: string }>`, `fetchRepos(token): Promise<Repo[]>` (`GET https://api.github.com/user/repos?per_page=100&sort=pushed`, pages suivies par l'en-tête `Link: rel="next"`, en-têtes `Authorization: Bearer`, `Accept: application/vnd.github+json`). Une réponse `401` rejette avec `{ code: "reconnect" }`.
- Produit (`github-store.ts`, Zustand) :
  - état `{ connected: boolean; login: string | null; pending: { userCode: string; verificationUri: string } | "starting" | null; error: string | null }`
  - `refresh(): Promise<void>` (statut du trousseau, puis `login` par `fetchUser`)
  - `signIn(): Promise<void>` (code → `pending`, copie dans le presse-papiers, `waitForToken`, puis `refresh`) ; `cancel()` ; `signOut()`
  - `githubToken(): Promise<string>` (fonction exportée ; `reconnect` → `connected: false`)
  - messages d'erreur : `Expired` → `"Code expiré, recommencez"`, `Denied` → `"Connexion refusée sur GitHub"`, `Cancelled` → aucun message, autres → `message` de Rust.
- `initGithub()` exportée par `github-store.ts` : `refresh()` quand un utilisateur Quartz se connecte (abonnement à `useAuth`).

- [ ] **Step 1 : tests du store** (`invoke` et `fetch` simulés) : `signIn` passe par `pending` avec le code puis `connected: true, login: "Flowz5"` ; `expired` → `error: "Code expiré, recommencez"`, `pending: null` ; `githubToken` sur `reconnect` → `connected: false`.
- [ ] **Step 2 : tests de `GitHubRow`** : non connecté → bouton « Connecter GitHub » ; en attente → code affiché, « Copier », « Annuler » ; connecté → « Connecté en tant que Flowz5 » et « Déconnecter » ; perdu → « Reconnecter GitHub ».
- [ ] **Step 3 :** `npx vitest run src/projects src/account` → échec.
- [ ] **Step 4 :** écrire les fichiers ; `initGithub()` appelée dans `src/main.tsx`. Ligne : libellé « GitHub », indication « Projets et dépôts », mêmes classes que `GoogleRow`.
- [ ] **Step 5 :** tests → PASS ; `npx tsc --noEmit && npm run lint` → propre.
- [ ] **Step 6 :** commit `feat: Ligne GitHub dans Paramètres > Comptes`.

---

### Task 6 : Store des projets

**Files :**
- Create : `src/projects/firestore.ts`, `src/projects/projects-store.ts`, `src/projects/init.ts`
- Test : `src/projects/projects-store.test.ts`
- Modify : `src/main.tsx` (`initProjects()`)

**Interfaces :**
- Produit (`firestore.ts`) : `subscribeProjects(uid, cb: (p: Project[]) => void): () => void` (via `parseProject`, documents invalides ignorés), `createProject(uid, data: Omit<Project, "id">): Promise<string>` (avec `createdAt: serverTimestamp()`), `renameProject(uid, id, name)`, `deleteProject(uid, id)`.
- Produit (`projects-store.ts`, non persistant) :
  - état : `uid: string | null`, `projects: Project[]`, `loaded: boolean`, `existing: Set<string>` (chemins vérifiés), `view: { kind: "list" } | { kind: "add" } | { kind: "project"; id: string }`, `repos: Repo[] | null`, `reposError: string | null`, `clones: Map<string, string[]> | null`, `busy: Record<string, "clone">` (clé : id de projet ou `fullName`), `error: string | null`
  - `resetFor(uid: string | null)` (s'abonne aux projets de cet uid)
  - `resolve(): Promise<void>` : `projects_check` sur les chemins connus ; s'il manque des chemins, `projects_scan(projectsDir)` puis `assignMissing` et `setProjectPath` pour chaque attribution
  - `openAdd(): Promise<void>` (vue `add`, puis en parallèle `fetchRepos` et le parcours) ; `back()` ; `open(id)`
  - `addFromRepo(repo: Repo, path: string, name: string, notesDir: string): Promise<void>`
  - `cloneAndAdd(repo: Repo, name: string, notesDir: string): Promise<void>` (dossier de projets manquant → `pickFolder` puis `setPaths`, abandon si annulé)
  - `addFromFolder(): Promise<{ path: string; repo: string | null; name: string } | null>` (sélecteur, `projects_remote` ; déjà dans la liste → `error: "Ce projet est déjà dans la liste"`, renvoie `null`)
  - `confirmAdd(draft: { path: string; repo: string | null; name: string; notesDir: string }): Promise<void>`
  - `cloneProject(id: string): Promise<void>` (projet listé sans clone sur cette machine) ; `choosePath(id: string): Promise<void>`
  - `rename(id, name)`, `remove(id)` (document Firestore + `setProjectPath(id, null)`, rien d'autre)
- `init.ts` : `initProjects()` suit `useAuth` (`resetFor`), lance `resolve()` quand les projets arrivent ou que l'overlay s'affiche (`onOverlayShown`).

- [ ] **Step 1 : tests du store** (`firestore.ts`, `invoke`, `github.ts` simulés) :
  - `resolve` attribue le clone unique et appelle `setProjectPath("p", "/home/u/q")` ; avec deux clones, n'appelle pas `setProjectPath` ;
  - `remove("p")` appelle `deleteProject` et `setProjectPath("p", null)`, et aucune commande `projects_clone` ni autre commande de fichiers ;
  - `cloneAndAdd` appelle `projects_clone(cloneUrl, "<projectsDir>/q")` puis `createProject` ; si le clonage échoue, `createProject` n'est pas appelé et `error` reprend le message ;
  - `addFromFolder` sur un dossier dont le dépôt est déjà listé → `null` et l'erreur prévue ;
  - `openAdd` avec un jeton refusé → `reposError: "reconnect"`, liste des projets intacte.
- [ ] **Step 2 :** tests → échec ; écrire les fichiers ; tests → PASS.
- [ ] **Step 3 :** `npx tsc --noEmit && npm run lint` → propre.
- [ ] **Step 4 :** commit `feat: Store des projets synchronisé avec Firestore`.

---

### Task 7 : Section Projets — liste et vue projet

**Files :**
- Create : `src/projects/ProjectsView.tsx`, `src/projects/ProjectList.tsx`, `src/projects/ProjectPage.tsx`
- Test : `src/projects/ProjectsView.test.tsx`
- Modify : `src/app/SectionView.tsx` ; déplacer `src/agenda/use-card-keys.ts` vers `src/app/use-card-keys.ts` (mettre à jour les imports de l'agenda)

**Interfaces :**
- Consomme : `useProjects` (tâche 6), `useMachineSettings`, `useAuth`, `shortPath` (tâche 4, avec `homeDir()` de `@tauri-apps/api/path`), `projects_open_dir` (tâche 3, bouton « Ouvrir le dossier » de la vue projet), `openUrl` de `@tauri-apps/plugin-opener` (lien du dépôt).

Textes exacts (spec §5.2 et §5.4) : « Aucun projet. », « introuvable ici », « pas de dépôt GitHub », « Connecte-toi à Quartz pour retrouver tes projets sur toutes tes machines. », « L'explorateur et l'éditeur arrivent à l'étape suivante. » ; menu : « Ouvrir », « Ouvrir le dépôt sur GitHub », « Renommer », « Retirer de la liste ».

- [ ] **Step 1 : tests**
  - liste triée par nom, chemin raccourci en `~`, « introuvable ici » avec « Cloner » et « Choisir… » (sans « Cloner » si pas de dépôt) ;
  - `↓` puis `Entrée` ouvre le projet ; `a` ouvre le panneau Ajouter (focus dans la section, hors champ de saisie) ;
  - « Retirer de la liste » demande une confirmation puis appelle `remove` ;
  - vue projet : `Échap` revient à la liste et Quartz n'est pas masqué (`hideOverlay` non appelé) ;
  - non connecté à Quartz : le message prévu et un lien vers Paramètres > Comptes (`openSettings("comptes")`).
- [ ] **Step 2 :** tests → échec ; écrire les vues (rose `#E8A3B8` pour l'accent de la section, icônes `lucide-react`) ; tests → PASS.
- [ ] **Step 3 :** `npm test && npx tsc --noEmit && npm run lint` → tout passe.
- [ ] **Step 4 :** commit `feat: Section Projets avec la liste et la vue projet`.

---

### Task 8 : Panneau Ajouter un projet

**Files :**
- Create : `src/projects/AddProject.tsx`
- Test : `src/projects/AddProject.test.tsx`

**Interfaces :**
- Consomme : `useProjects.openAdd/back/addFromRepo/cloneAndAdd/addFromFolder/confirmAdd`, `repoStatus` (tâche 4), `useGithub` (tâche 5).

Comportement (spec §5.3) : champ « filtrer… » focalisé à l'ouverture ; dépôts dans l'ordre de GitHub, archivés atténués, « privé » si privé ; actions par statut : `cloned` → « Ajouter », `missing` → « Cloner et ajouter » (« Clonage… » pendant `busy`), `added` → « déjà dans la liste », `several` → « plusieurs clones trouvés » et un choix du dossier ; en bas « Choisir un dossier… ». Avant toute création, bandeau de confirmation : nom et dossier de notes modifiables (par défaut `notesDirFor(nom)`), bouton « Ajouter ». GitHub non connecté ou `reposError === "reconnect"` : « Connecte GitHub pour voir tes dépôts » et un bouton vers Paramètres > Comptes.

- [ ] **Step 1 : tests** : filtre par sous-chaîne sans casse ; les quatre statuts avec leur action ; confirmation avec `Projets/onyx-hub` prérempli puis `addFromRepo` ; GitHub non connecté → seul « Choisir un dossier… » ; `Échap` dans le champ de filtre → retour à la liste sans masquer Quartz.
- [ ] **Step 2 :** tests → échec ; écrire le composant ; tests → PASS.
- [ ] **Step 3 :** `npm test && npx tsc --noEmit && npm run lint` → tout passe.
- [ ] **Step 4 :** commit `feat: Ajout d'un projet depuis GitHub ou un dossier`.

---

### Task 9 : Palette

**Files :**
- Create : `src/palette/providers/projects.ts`
- Test : `src/palette/providers/projects.test.ts`
- Modify : `src/palette/providers/index.ts`

**Interfaces :**
- Produit : `projectsProvider: Provider` (groupe « Projets ») : un item par projet, `id: "project:<id>"`, titre = nom, sous-titre = dépôt, icône `Folder`, couleur `#E8A3B8`, action « Ouvrir » → `setSection("projects")` puis `useProjects.getState().open(id)`. Plus un item `action:project-add` « Ajouter un projet » (mots-clés `projet`, `github`, `dépôt`) → section Projets puis `openAdd()`.

- [ ] **Step 1 : tests** : un item par projet avec le bon `id` ; « Ouvrir » change la section et la vue ; l'action d'ajout ouvre le panneau.
- [ ] **Step 2 :** tests → échec ; écrire le fournisseur, l'ajouter au registre ; tests → PASS.
- [ ] **Step 3 :** commit `feat: Projets dans la palette`.

---

### Task 10 : Vérifications finales

- [ ] **Step 1 :** `npm test && npx tsc --noEmit && npm run lint` et `cd src-tauri && cargo test && cargo clippy -- -D warnings` → tout passe.
- [ ] **Step 2 :** `docs/plan.md` §8 : ajouter « Étape 6a : [`etape-6a-projets.md`](etape-6a-projets.md) (design : [`projets.md`](projets.md)) » et la ligne de découpage 6a à 6d sous le point 6.
- [ ] **Step 3 :** avec l'utilisateur : créer l'OAuth App GitHub (`docs/comptes.md`), renseigner `.env.local`, `npm run tauri build -- --debug --no-bundle`, puis à la main : connexion GitHub, ajout d'un dépôt cloné, clonage d'un dépôt non cloné, ajout d'un dossier sans GitHub, retrait (dossier intact), effacement de `projectPaths` dans `settings.json` puis relance (chemins retrouvés).
- [ ] **Step 4 :** commit `docs: Étape 6a dans le plan`.
