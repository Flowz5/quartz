# Étape 6c — Projets (aperçu Git/GitHub, notes liées) : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** l'Aperçu d'un projet montre l'état Git (branche, avance/retard, fichiers modifiés, branches, derniers commits) et les pull requests ouvertes avec leurs vérifications ; un onglet « Notes » liste les notes du projet et les ouvre dans la section Notes ; l'explorateur marque les fichiers modifiés.

**Architecture :** Rust : module `project_git.rs` qui lance le `git` du système en lecture (`status --porcelain=v2`, `for-each-ref`, `log`) et un `fetch` borné à 20 s, racine trouvée par l'id du projet comme en 6b. Front : `git-api.ts` (types + invoke), `pulls.ts` (GraphQL GitHub), un store `useGit` (état par projet, `fetch` espacé de 5 min), puis l'Aperçu, l'onglet Notes et les couleurs de l'explorateur.

**Stack :** existante, aucune dépendance nouvelle.

**Spec :** [`docs/projets-git.md`](projets-git.md) (design de l'étape 6c), [`docs/projets-editeur.md`](projets-editeur.md) (6b), [`docs/plan.md`](plan.md) §5.7.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français, couleur Projets quartz rose `#E8A3B8`.
- **Aucune commande Git qui modifie le dossier de travail, l'index ou HEAD.** Lecture avec `GIT_OPTIONAL_LOCKS=0` ; `git fetch --prune --quiet` est la seule écriture (références distantes).
- `fetch` : `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS=` (vide) et `SSH_ASKPASS=` (vide), `stdin` nul, **20 s** au plus (processus tué, « Délai dépassé »), au plus une fois toutes les **5 minutes** (300 000 ms) par projet sauf « Actualiser ».
- **15** derniers commits, **20** pull requests ouvertes (triées par mise à jour, plus récente d'abord).
- Couleurs d'état : modifié / renommé `#E8B75A`, nouveau / non suivi `#8FCBA6`, supprimé / conflit `#E8A3B8`. Vérifications : succès `Check` `#8FCBA6`, échec `X` `#E8A3B8`, en cours `Circle` plein `#E8B75A`, aucune : rien.
- Textes : « Récupération… », « Récupération impossible : <message> », « Récupéré <il y a …> », « Jamais récupéré », « Actualiser », « Ce dossier n'est pas un dépôt Git. », « 1 fichier modifié » / « N fichiers modifiés », « Aucune modification », « Pull requests », « Aucune pull request ouverte », « Connecter GitHub pour voir les pull requests », « Dépôt GitHub inaccessible », « Branches », « Derniers commits », « sans suivi », « Notes », « Aucune note pour ce projet. », « Nouvelle note », « Vault non configurée », « Ce nom est déjà pris ».
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/etape-6c-projets`.

## Points de vigilance (revue)

1. **Remote injoignable ou qui demande un mot de passe** : `fetch` échoue en moins de 20 s sans invite, l'Aperçu garde l'état local et dit « Récupération impossible ». Testé en tâche 1 (remote inexistant) et 3.
2. **Dépôt sans commit, HEAD détaché, branche sans suivi** : l'Aperçu s'affiche sans erreur (pas d'avance/retard, « sans suivi », hash court). Testé en tâche 1.
3. **Noms de fichiers avec espaces, accents ou renommés** : `porcelain=v2 -z` lu correctement, renommage marqué sur le nouveau chemin. Testé en tâche 1.
4. **Projet changé pendant un `fetch` ou une requête GitHub** : le résultat ne s'affiche pas sur l'autre projet. Testé en tâche 3.
5. **Dossier de notes avec des sous-dossiers ou absent ; note de même nom** : liste récursive, « Aucune note », création refusée si le nom existe. Testé en tâche 5.

---

### Task 1 : État Git d'un projet (Rust)

**Files :**
- Create : `src-tauri/src/project_git.rs`
- Modify : `src-tauri/src/projects.rs` (`git()` devient `pub(crate)`), `src-tauri/src/project_files.rs` (`root()` devient `pub(crate)`), `src-tauri/src/lib.rs` (`mod project_git;`, commandes)

**Interfaces :**
- Produces (sérialisé en camelCase) :
  - `GitInfo { branch: Option<String>, head: Option<String> /* hash court, None si aucun commit */, upstream: Option<String>, ahead: u32, behind: u32, changes: BTreeMap<String, Change>, branches: Vec<Branch>, commits: Vec<Commit> }`
  - `Change` (kebab-case) : `modified | added | deleted | renamed | untracked | conflict`
  - `Branch { name, current: bool, upstream: Option<String>, ahead: u32, behind: u32 }`, `Commit { hash, short, subject, author, date /* ISO 8601 */ }`
  - `pub fn parse_status(raw: &[u8]) -> (StatusHead, BTreeMap<String, Change>)` avec `StatusHead { branch, oid, upstream, ahead, behind }`
  - `pub fn git_info(root: &Path) -> Result<Option<GitInfo>, String>` (`None` : pas un dépôt Git)
  - `pub fn fetch(root: &Path, timeout: Duration) -> Result<(), String>`
  - commandes `project_git(id) -> Result<Option<GitInfo>, VaultError>` et `project_fetch(id) -> Result<(), VaultError>` (erreur `Io` avec le message), toutes deux en `spawn_blocking`.

- [ ] **Step 1 : tests** (dans le module, dépôts temporaires créés avec `git init -b main` et l'identité fixée par variables d'environnement comme dans les tests de `projects.rs`) :
  - `status_porcelain_v2` : sur une sortie écrite à la main (`# branch.oid …`, `# branch.head develop`, `# branch.upstream origin/develop`, `# branch.ab +2 -1`, une entrée `1 .M …` « a b.txt », une `1 A. …`, une `1 .D …`, une `2 R. …` « nouveau.rs » ← « ancien.rs », une `u UU …`, une `? é.md`, séparées par NUL) → branche `develop`, upstream, `ahead 2`, `behind 1`, et `changes` = `{"a b.txt": modified, …, "nouveau.rs": renamed, …: conflict, "é.md": untracked}` (`ancien.rs` absent).
  - `head_detache` : `# branch.head (detached)` → `branch: None`.
  - `depot_sans_commit` : `git init` seul + un fichier → `head: None`, `commits: []`, le fichier `untracked`.
  - `pas_un_depot` : dossier vide → `Ok(None)`.
  - `branches_et_commits` : trois commits sur `main`, branche `feature/x` → `commits.len() == 3`, le plus récent d'abord avec son sujet ; `branches` = `main` (courante, en premier) puis `feature/x` ; `upstream: None`.
  - `avance_et_retard` : un dépôt nu `origin`, clone, un commit local et un commit poussé depuis un autre clone, puis `fetch` → `ahead 1`, `behind 1` sur la branche courante et dans `branches`.
  - `fetch_remote_injoignable` : `origin` = chemin inexistant → `Err` non vide, en moins de 20 s.
  - `limite_de_commits` : 20 commits → 15.
- [ ] **Step 2 :** `cd src-tauri && cargo test -q project_git` → échec (fonctions absentes).
- [ ] **Step 3 :** implémenter. `git_info` : `git rev-parse --is-inside-work-tree` (échec → `None`), `git status --porcelain=v2 --branch -z --untracked-files=all`, `git for-each-ref --sort=-committerdate --format=%(refname:short)%00%(upstream:short)%00%(upstream:track,nobracket)%00%(HEAD) refs/heads`, `git log -n 15 --format=%H%x00%h%x00%s%x00%an%x00%aI%x1e` (pas de `log` si `head` est `None`). `fetch` : `spawn` puis attente par `try_wait` toutes les 100 ms, `kill` au-delà du délai.
- [ ] **Step 4 :** `cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check` → tout passe.
- [ ] **Step 5 :** commit `feat: État Git d'un projet`.

---

### Task 2 : API Git, pull requests et dates (TS)

**Files :**
- Create : `src/projects/git-api.ts`, `src/projects/pulls.ts`, `src/projects/time.ts`
- Test : `src/projects/pulls.test.ts`, `src/projects/time.test.ts`

**Interfaces :**
- `git-api.ts` : types `Change`, `GitBranch`, `GitCommit`, `GitInfo` (miroir de la tâche 1) ; `gitInfo(id): Promise<GitInfo | null>` (`project_git`), `gitFetch(id): Promise<void>` (`project_fetch`).
- `pulls.ts` : `type Checks = "success" | "failure" | "pending" | null` ; `interface Pull { number, title, url, draft: boolean, head, base, updatedAt, author: string | null, checks: Checks }` ; `parsePulls(json: unknown): Pull[]` ; `fetchPulls(token: string, repo: string): Promise<Pull[]>` (`POST https://api.github.com/graphql`, `pullRequests(states: OPEN, first: 20, orderBy: {field: UPDATED_AT, direction: DESC})`, `commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`). Erreurs au format `GithubError` de `github.ts` : réseau → `network`, 401 → `reconnect`, dépôt `null` ou erreur GraphQL `NOT_FOUND` → `{ code: "other", message: "Dépôt GitHub inaccessible" }`.
- `time.ts` : `relativeTime(iso: string, now: Date): string`.

- [ ] **Step 1 : tests** :
  - `parsePulls` : `SUCCESS` → `success` ; `FAILURE` et `ERROR` → `failure` ; `PENDING` et `EXPECTED` → `pending` ; pas de `statusCheckRollup` → `null` ; auteur supprimé (`author: null`) → `author: null` ; entrée invalide ignorée ; `isDraft` → `draft`.
  - `fetchPulls` (fetch simulé) : corps envoyé contient `owner`/`name` tirés de `"flowz5/quartz"` et l'en-tête `Authorization: Bearer t` ; 401 → rejet `{ code: "reconnect" }` ; `{ data: { repository: null } }` → rejet message « Dépôt GitHub inaccessible ».
  - `relativeTime` (now = `2026-12-15T12:00:00Z`) : 30 s → « à l'instant », 5 min → « il y a 5 min », 3 h → « il y a 3 h », la veille → « hier », 4 jours → « il y a 4 jours », plus de 7 jours → date courte « 2 déc. » (même année) ou « 2 déc. 2025 ».
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter (`Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" })`).
- [ ] **Step 4 :** tests → PASS ; `npx tsc --noEmit`.
- [ ] **Step 5 :** commit `feat: Pull requests et état Git côté interface`.

---

### Task 3 : Store `useGit`

**Files :**
- Create : `src/projects/git-store.ts`
- Test : `src/projects/git-store.test.ts`

**Interfaces :**
- Consumes : `gitInfo`, `gitFetch` (tâche 2), `fetchPulls` (tâche 2), `githubToken()`, `githubLost()` (`github-store.ts`), `useGithub.connected`.
- Produces : `useGit` avec l'état du projet suivi :
  `{ projectId: string | null, info: GitInfo | null | undefined /* undefined = pas encore lu */, error: string | null, fetching: boolean, fetchedAt: number | null, fetchError: string | null, pulls: Pull[] | null, pullsError: string | null }` et les actions
  `load(id: string, repo: string | null): Promise<void>` (remet à zéro si autre projet, puis `refresh` + `fetchRemote(false)` + `loadPulls`), `refresh(): Promise<void>` (relit `gitInfo`), `fetchRemote(force: boolean): Promise<void>` (ignoré si `fetching`, ou si `!force` et dernier essai < 300 000 ms ; puis `refresh`), `loadPulls(): Promise<void>`, `reset(): void`.
  Les instants de dernier `fetch` sont gardés **par projet** en mémoire (module), pour l'espacement de 5 min entre deux ouvertures.

- [ ] **Step 1 : tests** (API simulées, `Date.now` contrôlé) :
  - `load` : `info` lu, puis `gitFetch` appelé, `fetchedAt` posé, `gitInfo` relu après le `fetch`.
  - deuxième `load` du même projet < 5 min → pas de `gitFetch` ; `fetchRemote(true)` → `gitFetch`.
  - `gitFetch` rejeté `{ message: "Délai dépassé" }` → `fetchError: "Délai dépassé"`, `fetchedAt` inchangé, `info` gardé.
  - pas un dépôt (`gitInfo` → `null`) → `info: null`, aucun `gitFetch`.
  - projet changé pendant un `gitFetch` ou un `fetchPulls` en cours → l'état du nouveau projet n'est pas écrasé.
  - `loadPulls` : pas de `repo` ou GitHub non connecté → `pulls: null`, pas d'appel ; rejet `reconnect` → `githubLost()` appelé, `pullsError` posé ; rejet « Dépôt GitHub inaccessible » → `pullsError` = ce message.
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** tests → PASS.
- [ ] **Step 5 :** commit `feat: État Git et pull requests du projet ouvert`.

---

### Task 4 : Aperçu Git/GitHub

**Files :**
- Create : `src/projects/workspace/GitOverview.tsx`
- Modify : `src/projects/workspace/Overview.tsx` (sections Git au-dessus des champs de 6a, `useGit().load` à l'affichage quand le dossier est trouvé)
- Test : `src/projects/workspace/GitOverview.test.tsx`

**Interfaces :**
- Consumes : `useGit` (tâche 3), `relativeTime` (tâche 2), `openUrl`, `useShell.getState().openSettings("account")` (vérifier le nom exact du groupe Comptes dans `src/settings`).
- Produces : `<GitOverview project={Project} />`.

- [ ] **Step 1 : tests** (store simulé) :
  - en-tête : `develop`, « ↑2 », « ↓1 », `origin/develop`, « 3 fichiers modifiés » ; 1 → « 1 fichier modifié » ; 0 → « Aucune modification » ; sans suivi → « sans suivi » et pas de flèches ; HEAD détaché → hash court.
  - « Récupéré il y a 2 min » ; `fetching` → « Récupération… » ; `fetchError` → « Récupération impossible : Délai dépassé » ; jamais → « Jamais récupéré » ; clic « Actualiser » → `fetchRemote(true)`.
  - PR : numéro, titre, `head → base`, icône de vérification par son `aria-label` (« Vérifications réussies », « Vérifications en échec », « Vérifications en cours ») ; brouillon marqué « Brouillon » ; clic → `openUrl(url)` ; liste vide → « Aucune pull request ouverte » ; GitHub non connecté et dépôt présent → bouton « Connecter GitHub pour voir les pull requests » qui ouvre les réglages ; `pullsError` affiché ; pas de dépôt GitHub → pas de section.
  - branches : courante en premier, « sans suivi » pour une branche sans upstream.
  - commits : `short`, sujet, auteur, date relative ; clic → `https://github.com/flowz5/quartz/commit/<hash>` ; sans dépôt GitHub : pas de lien.
  - `info: null` → « Ce dossier n'est pas un dépôt Git. ».
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter (titres de section en petites capitales comme les réglages, listes compactes).
- [ ] **Step 4 :** tests → PASS ; tests de `ProjectWorkspace` et `ProjectsView` toujours verts (adapter leurs simulations à `useGit`).
- [ ] **Step 5 :** commit `feat: Aperçu Git et GitHub d'un projet`.

---

### Task 5 : Onglet Notes

**Files :**
- Create : `src/projects/workspace/ProjectNotes.tsx`
- Modify : `src/projects/workspace/model.ts` (`notesOf`), `src/projects/workspace/workspace-store.ts` (onglet fixe), `src/projects/workspace/TabBar.tsx`, `src/projects/ProjectPage.tsx`
- Test : `src/projects/workspace/model.test.ts`, `src/projects/workspace/ProjectNotes.test.tsx`, `src/projects/workspace/ProjectWorkspace.test.tsx`

**Interfaces :**
- `notesOf(entries: VaultEntry[], notesDir: string): string[]` : chemins des `.md` (sans casse) sous `notesDir/` (récursif, pas `notesDir` lui-même ni un dossier voisin au préfixe commun), triés.
- `useWorkspace` : champ `fixed: "overview" | "notes"` (défaut `overview`, non persisté) ; `activate(null)` → `fixed: "overview"` ; nouvelle action `showNotes()` → `active: null, fixed: "notes"`. `activate(path)` laisse `fixed` tel quel.
- `TabBar` : onglet « Notes » juste après « Aperçu » (sélectionné si `active === null && fixed === "notes"`).
- `ProjectNotes({ project })` : lit `useNotes.entries`/`status` ; clic → `await useNotes.getState().open(path)` puis `useShell.getState().setSection("notes")` ; « Nouvelle note » → champ en place, `Entrée` → `createNote(`${notesDir}/${nom}.md`)` puis section Notes ; `Échap` dans le champ ferme le champ seulement.
- L'onglet Notes est présent même si le dossier du projet est introuvable sur la machine.

- [ ] **Step 1 : tests** :
  - `notesOf` : `Projets/quartz/a.md`, `Projets/quartz/sous/b.MD`, `Projets/quartz/img.png`, `Projets/quartz-bis/c.md`, `Projets/quartz` (dossier) → `["Projets/quartz/a.md", "Projets/quartz/sous/b.MD"]`.
  - liste affichée relative au dossier (`a.md`, `sous/b.MD`) ; clic → `open("Projets/quartz/a.md")` puis section `notes`.
  - aucune note → « Aucune note pour ce projet. » ; vault `unset` ou `missing` → « Vault non configurée ».
  - « Nouvelle note », saisie « idées », `Entrée` → `createNote("Projets/quartz/idées.md")` puis section `notes` ; nom vide → rien ; nom existant (sans casse) → « Ce nom est déjà pris », pas d'appel ; `.md` déjà tapé non doublé.
  - `Échap` dans le champ : champ fermé, vue projet gardée.
  - `ProjectWorkspace` : onglets `["Aperçu", "Notes", …fichiers]` ; clic « Notes » → `showNotes`.
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter (le champ en place reçoit la classe `[role=combobox]` ou est exclu explicitement de la capture d'Échap de `ProjectPage`).
- [ ] **Step 4 :** tests → PASS.
- [ ] **Step 5 :** commit `feat: Notes liées d'un projet`.

---

### Task 6 : État Git dans l'explorateur

**Files :**
- Modify : `src/projects/workspace/model.ts` (`dirsWithChanges`), `src/projects/workspace/FileTree.tsx`, `src/projects/workspace/workspace-store.ts` (après un enregistrement réussi : `useGit.getState().refresh()` si `useGit.projectId` est ce projet)
- Test : `src/projects/workspace/model.test.ts`, `src/projects/workspace/ProjectWorkspace.test.tsx`, `src/projects/workspace/workspace-store.test.ts`

**Interfaces :**
- `dirsWithChanges(changes: Record<string, Change>): Set<string>` : tous les dossiers ancêtres de chaque chemin (`"src/a/b.ts"` → `src`, `src/a`), sans `""`.
- `FileTree` : nom d'un fichier coloré selon `changes[path]`, lettre à droite (`M` modifié, `R` renommé, `A` ajouté, `U` non suivi, `D` supprimé, `C` conflit) avec `aria-label` du fichier suffixé (« App.tsx, modifié », « …, nouveau », « …, non suivi », « …, supprimé », « …, renommé », « …, en conflit ») ; dossier contenant un changement : point `#E8B75A` et `aria-label` « src, contient des modifications ».

- [ ] **Step 1 : tests** : `dirsWithChanges` ; explorateur avec `changes = {"src/App.tsx": "modified", "b.ts": "untracked"}` → labels attendus et point sur `src` ; sans état Git (`info` `null` ou `undefined`) → labels inchangés de la 6b ; `save` réussi → `refresh` du store Git appelé.
- [ ] **Step 2 :** tests → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** tests → PASS.
- [ ] **Step 5 :** commit `feat: État Git des fichiers dans l'explorateur`.

---

### Task 7 : Branchements

**Files :**
- Modify : `src/projects/init.ts`, `src/projects/projects-store.ts` (`remove` → `useGit.getState().reset()` si c'est le projet suivi)
- Test : `src/projects/init.test.ts`, `src/projects/projects-store.test.ts`

- [ ] **Step 1 : tests** : overlay affiché sur un projet ouvert dont l'état Git est suivi → `useGit.refresh()`, `fetchRemote(false)` et `loadPulls()` ; vue liste → aucun ; `remove` du projet suivi → `reset()`.
- [ ] **Step 2 :** tests → échec ; brancher ; tests → PASS.
- [ ] **Step 3 :** commit `feat: Actualisation de l'état Git à l'affichage`.

---

### Task 8 : Vérifications finales

- [ ] **Step 1 :** `npm test` (trois passages), `npx tsc --noEmit`, `npm run lint`, `npm run build` ; `cd src-tauri && cargo test && cargo clippy -- -D warnings && cargo fmt --check` → tout passe.
- [ ] **Step 2 :** `docs/plan.md` §8 : lien vers ce plan et le design sous 6c.
- [ ] **Step 3 :** build de test (`npm run tauri build -- --debug --no-bundle`) et test à la main avec l'utilisateur : Aperçu de `quartz` (branche, avance/retard après un commit non poussé, PR ouverte avec vérifications, commits), « Actualiser » hors ligne, projet sans dépôt GitHub, explorateur après une retouche, onglet Notes (ouvrir, créer).
- [ ] **Step 4 :** commit `docs: Étape 6c dans le plan` ; pousser la branche et ouvrir la PR vers `develop`.
