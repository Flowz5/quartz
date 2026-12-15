# Étape 6b — Projets (explorateur, éditeur, Ctrl+P) : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** dans la vue d'un projet, un explorateur (dossiers dépliés à la demande, `.gitignore` respecté), des onglets de fichiers avec un éditeur CodeMirror léger (coloration chargée à la demande, `Ctrl+S` sûr), `Ctrl+P` pour ouvrir un fichier par son nom, des modifications non enregistrées conservées et une revérification des fichiers modifiés ailleurs.

**Architecture :** Rust pour le système : la lecture/écriture sûre de la vault est déplacée dans un module commun (`textfile.rs`) et sa résolution de chemins accepte les fichiers cachés pour les projets ; un module `project_files.rs` trouve la racine par l'id du projet (`project_paths`) et liste avec la crate `ignore`. Front dans `src/projects/` : fonctions pures (langage, noms d'onglets, recherche, état local), un store `useWorkspace` pour le projet ouvert, puis l'éditeur, l'explorateur, les onglets et `Ctrl+P`.

**Stack :** existante, plus la crate `ignore` et les paquets npm `@codemirror/lang-javascript`, `@codemirror/lang-python`, `@codemirror/lang-rust`, `@codemirror/lang-json`, `@codemirror/lang-html`, `@codemirror/lang-css`, `@codemirror/legacy-modes`, `@codemirror/autocomplete` (pour `closeBrackets`).

**Spec :** [`docs/projets-editeur.md`](projets-editeur.md) (design de l'étape 6b), [`docs/projets.md`](projets.md) (6a), [`docs/plan.md`](plan.md) §5.7.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français, couleur Projets quartz rose `#E8A3B8`.
- Toujours masqués : `.git` et `node_modules`. Fichiers cachés **affichés** et ouvrables, sauf tout chemin passant par `.git` (refusé par Rust).
- Fichier **> 2 Mo** (2 097 152 octets) ou **non UTF-8** : pas d'éditeur, « Fichier binaire ou trop gros pour l'éditeur » + « Ouvrir avec l'application du système ».
- `Ctrl+P` : au plus **50 000** fichiers listés (au-delà « Projet trop gros : liste partielle »), **50** résultats, **10** récents.
- Brouillon (`draft`) gardé dans `localStorage` sauf s'il dépasse **1 Mo** de texte (1 048 576 caractères) ; écriture différée de **500 ms**.
- `localStorage` : clé `quartz.project.<id>` = `{ tabs: [{ path, draft?: { text, baseHash, crlf, bom } }], active: string | null, expanded: string[], recent: string[] }`.
- Textes des bandeaux : « Ce fichier a été modifié ailleurs. » (« Garder la version du disque », « Garder la mienne ») ; « Ce fichier a été supprimé ailleurs. » (« Recréer » si modifié, « Fermer ») ; « Fermer sans enregistrer ? » (« Fermer », « Annuler »).
- Pas d'enregistrement automatique. Pas de surveillance récursive.
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/etape-6b-projets`.

## Points de vigilance (revue)

1. **Fichier modifié par l'IDE pendant une retouche** : `Ctrl+S` est refusé (empreinte), le bandeau s'affiche, rien n'est écrasé sans « Garder la mienne ». Testé en tâches 1 et 4.
2. **Chemin hors du projet** : `../x`, chemin absolu, lien symbolique vers l'extérieur, `.git/config` → refusés par Rust, en lecture comme en écriture. Testé en tâche 1.
3. **Redémarrage avec une retouche non enregistrée** : l'onglet revient avec le point et le texte modifié ; si le fichier a changé entre-temps, bandeau de conflit au lieu d'écraser l'une ou l'autre version. Testé en tâche 4.
4. **Échap** dans le panneau de recherche de CodeMirror ferme la recherche sans quitter le projet ni masquer Quartz ; dans `Ctrl+P` ou une confirmation, ferme celle-ci seulement. Testé en tâches 6 et 7.
5. **Fins de ligne CRLF et BOM** d'un fichier Windows conservés après une retouche. Testé en tâche 1.

---

### Task 1 : Lecture, écriture et chemins communs (Rust)

**Files :**
- Create : `src-tauri/src/textfile.rs`
- Modify : `src-tauri/src/vault/files.rs` (utilise `textfile`), `src-tauri/src/vault/paths.rs` (`resolve_in`), `src-tauri/src/vault/error.rs` (code `TooLarge`), `src-tauri/src/lib.rs` (`mod textfile;`)

**Interfaces :**
- Produit (`crate::textfile`) :
  - `pub struct TextContent { text, hash, crlf, bom }` (le `NoteContent` actuel, renommé ; `vault::files::NoteContent` devient un alias `pub type NoteContent = TextContent;`)
  - `pub fn hash(bytes: &[u8]) -> String`
  - `pub fn read_path(path: &Path, max_bytes: Option<u64>) -> Result<TextContent, VaultError>` (au-delà de `max_bytes` → `TooLarge`, « Fichier binaire ou trop gros pour l'éditeur » ; non UTF-8 → `NotUtf8`)
  - `pub fn write_path(path: &Path, text: &str, expected_hash: Option<&str>, crlf: bool, bom: bool) -> Result<String, VaultError>` (`Some(h)` : le fichier doit exister avec l'empreinte `h`, sinon `Conflict` / `NotFound` ; `None` : le fichier ne doit pas exister, sinon `AlreadyExists` ; écriture atomique actuelle)
  - `pub fn stat_hash(path: &Path) -> Result<Option<String>, VaultError>` (`None` si absent)
- Produit (`vault::paths`) : `pub enum Hidden { Refuse, AllowExceptGit }` et `pub fn resolve_in(root: &Path, rel: &str, hidden: Hidden) -> Result<PathBuf, VaultError>` ; `resolve(root, rel)` = `resolve_in(root, rel, Hidden::Refuse)` (comportement de la vault inchangé). Avec `AllowExceptGit`, un élément commençant par `.` est accepté sauf `.git` (et sauf `.` / `..`).

- [ ] **Step 1 : tests** (dans `textfile.rs` et `paths.rs`, `tempfile`)

```rust
#[test] fn cachés_permis_sauf_git() {
    let d = tempfile::tempdir().unwrap();
    assert!(resolve_in(d.path(), ".github/workflows/ci.yml", Hidden::AllowExceptGit).is_ok());
    assert!(resolve_in(d.path(), ".gitignore", Hidden::AllowExceptGit).is_ok());
    for bad in [".git/config", "a/.git/HEAD", "../x", "/etc/passwd", "a/../../x", ""] {
        assert_eq!(resolve_in(d.path(), bad, Hidden::AllowExceptGit).unwrap_err().code, VaultErrorCode::InvalidPath, "{bad}");
    }
}
#[cfg(unix)] #[test] fn lien_sortant_refusé() { /* lien `out` → dossier hors racine : resolve_in(root, "out/f", AllowExceptGit) → InvalidPath */ }
#[test] fn trop_gros() { /* fichier de 2 097 153 octets, read_path(p, Some(2_097_152)) → TooLarge ; 2 097 152 octets → Ok */ }
#[test] fn conflit_si_modifié() { /* read_path, modifier le fichier, write_path(p, "x", Some(&lu.hash), …) → Conflict, contenu disque intact */ }
#[test] fn crlf_bom_conservés() { /* b"\xEF\xBB\xBFa\r\nb\r\n" → lu "a\nb\n" ; write_path("a\nc\n", Some(hash), crlf, bom) → octets b"\xEF\xBB\xBFa\r\nc\r\n" */ }
#[test] fn création_seulement_si_absent() { /* write_path(p, "x", None, …) crée ; une seconde fois → AlreadyExists */ }
#[test] fn stat() { /* absent → None ; présent → Some(hash(octets)) */ }
```

- [ ] **Step 2 :** `cd src-tauri && cargo test textfile paths` → échec (fonctions absentes).
- [ ] **Step 3 :** déplacer `decode`, `encode`, `hash`, `atomic_write` dans `textfile.rs` ; écrire `read_path`, `write_path`, `stat_hash`, `resolve_in` ; la vault appelle ces fonctions (ses tests existants doivent passer sans modification).
- [ ] **Step 4 :** `cargo test && cargo clippy -- -D warnings` → tout passe (114 + nouveaux).
- [ ] **Step 5 :** commit `refactor: Lecture et écriture sûres communes à la vault et aux projets`.

---

### Task 2 : Fichiers d'un projet (Rust)

**Files :**
- Create : `src-tauri/src/project_files.rs`
- Modify : `src-tauri/Cargo.toml` (`ignore = "0.4"`), `src-tauri/src/lib.rs` (module, commandes)

**Interfaces :**
- Produit (pur, testé) :
  - `pub struct DirEntry { name: String, path: String /* relatif, '/' */, dir: bool }` (camelCase)
  - `pub fn list_dir(root: &Path, dir: &str) -> Result<Vec<DirEntry>, VaultError>` : `WalkBuilder::new(root.join(dir))` avec `max_depth(Some(1))`, `hidden(false)`, `parents(true)`, `git_ignore(true)`, `git_global(true)`, `git_exclude(true)`, `require_git(false)`, `follow_links(false)`, filtre `.git` et `node_modules` ; dossiers d'abord puis fichiers, tri par nom sans casse ; `dir` passe par `resolve_in(…, AllowExceptGit)` (`""` = racine).
  - `pub fn list_files(root: &Path, limit: usize) -> (Vec<String>, bool)` (chemins relatifs des fichiers, mêmes règles, profondeur illimitée ; `true` si tronqué)
- Produit (commandes Tauri, `VaultError` en erreur ; racine = `settings::current(app).project_paths[id]`, absente → `VaultMissing`, « Projet introuvable sur cette machine ») :
  - `project_list_dir(id, dir) -> Vec<DirEntry>`
  - `project_files(id) -> { files: Vec<String>, truncated: bool }` (limite 50 000, `spawn_blocking`)
  - `project_read(id, path) -> TextContent` (`max_bytes` 2 097 152)
  - `project_write(id, path, text, expectedHash: Option<String>, crlf, bom) -> String`
  - `project_stat(id, paths: Vec<String>) -> Vec<Option<String>>`
  - `project_open_file(id, path)` (application du système, comme `vault_open`)

- [ ] **Step 1 : tests** (`tempfile`)

```rust
#[test] fn tri_dossiers_dabord() { /* b.txt, A/, a.txt, c/ → ["A","c","a.txt","b.txt"] (noms) */ }
#[test] fn gitignore_du_dossier_parent() { /* .gitignore "*.log\ntarget/" à la racine ; list_dir(root, "src") sans x.log ; list_dir(root, "") sans target */ }
#[test] fn caches_affiches_git_et_node_modules_masques() { /* .github/, .env.example, .git/, node_modules/ → .github et .env.example seulement */ }
#[test] fn dossier_hors_projet_refuse() { /* list_dir(root, "../") → InvalidPath */ }
#[test] fn liste_complete_et_limite() { /* 5 fichiers dont un ignoré → 4 ; limit 2 → 2 et true */ }
```

- [ ] **Step 2 :** `cargo test project_files` → échec.
- [ ] **Step 3 :** écrire le module et les commandes ; enregistrer les commandes dans `lib.rs`.
- [ ] **Step 4 :** `cargo test && cargo clippy -- -D warnings && cargo fmt --check` → tout passe.
- [ ] **Step 5 :** commit `feat: Explorateur, lecture et écriture des fichiers d'un projet`.

---

### Task 3 : Logique pure de l'espace de travail

**Files :**
- Create : `src/projects/workspace/model.ts`, `src/projects/workspace/languages.ts`, `src/projects/files-api.ts`
- Test : `src/projects/workspace/model.test.ts`, `src/projects/workspace/languages.test.ts`
- Modify : `package.json` (paquets CodeMirror de la Stack)

**Interfaces :**
- Produit (`files-api.ts`, simples `invoke`) : `interface DirEntry { name: string; path: string; dir: boolean }`, `listDir(id, dir)`, `listFiles(id): Promise<{ files: string[]; truncated: boolean }>`, `readFile(id, path): Promise<NoteContent>` (type de `src/notes/api.ts`), `writeFile(id, path, text, expectedHash: string | null, crlf, bom): Promise<string>`, `statFiles(id, paths): Promise<(string | null)[]>`, `openExternally(id, path)`.
- Produit (`languages.ts`) :
  - `type LanguageId = "javascript" | "jsx" | "typescript" | "tsx" | "python" | "rust" | "json" | "html" | "css" | "markdown" | "toml" | "yaml" | "shell" | "text"`
  - `languageFor(path: string): LanguageId` (table de la spec §5.4 ; `.js .mjs .cjs` → `javascript`, `.jsx` → `jsx`, `.ts` → `typescript`, `.tsx` → `tsx` ; extension sans casse)
  - `languageLabel(id): string` (« TypeScript », « Rust », « Texte »…)
  - `loadLanguage(id): Promise<Extension | null>` (import dynamique par langage, mis en cache ; `text` → `null`)
- Produit (`model.ts`) :
  - `tabLabels(paths: string[]): Record<string, string>` (nom du fichier ; si plusieurs ont le même nom, ajoute le dossier parent : `src/index.ts`)
  - `searchFiles(query: string, files: string[], limit = 50): { path: string; positions: number[] }[]` (`fuzzyMatch` sur le chemin, meilleur score d'abord, à égalité chemin le plus court)
  - `interface StoredTab { path: string; draft?: { text: string; baseHash: string; crlf: boolean; bom: boolean } }`
  - `interface StoredWorkspace { tabs: StoredTab[]; active: string | null; expanded: string[]; recent: string[] }`
  - `parseStoredWorkspace(json: string | null): StoredWorkspace` (illisible → vide)
  - `pushRecent(recent: string[], path: string): string[]` (en tête, sans doublon, 10 au plus)
  - `isBinaryError(e: unknown): boolean` (`code` `not-utf8` ou `too-large`)

- [ ] **Step 1 : tests**

```ts
test.each([
  ["src/App.tsx", "tsx"], ["a/b.TS", "typescript"], ["x.mjs", "javascript"], ["main.py", "python"],
  ["lib.rs", "rust"], ["package.json", "json"], ["Cargo.toml", "toml"], [".github/workflows/ci.yml", "yaml"],
  ["run.sh", "shell"], ["README.md", "markdown"], ["Makefile", "text"], ["LICENSE", "text"],
])("languageFor(%s)", (p, id) => expect(languageFor(p)).toBe(id));

test("noms d'onglets ambigus", () => {
  expect(tabLabels(["src/index.ts", "lib/index.ts", "src/App.tsx"])).toEqual({
    "src/index.ts": "src/index.ts", "lib/index.ts": "lib/index.ts", "src/App.tsx": "App.tsx",
  });
});

test("searchFiles : flou, limite, plus court à égalité", () => {
  const files = ["src/projects/model.ts", "src/notes/model.ts", "docs/plan.md"];
  expect(searchFiles("model", files).map((r) => r.path)).toEqual(["src/notes/model.ts", "src/projects/model.ts"]);
  expect(searchFiles("", files)).toEqual([]);
  expect(searchFiles("m", Array.from({ length: 80 }, (_, i) => `m${i}`))).toHaveLength(50);
});

test("pushRecent", () => {
  expect(pushRecent(["a", "b"], "b")).toEqual(["b", "a"]);
  expect(pushRecent(Array.from({ length: 10 }, (_, i) => `f${i}`), "n")).toHaveLength(10);
});

test("parseStoredWorkspace : illisible → vide", () => {
  expect(parseStoredWorkspace("{")).toEqual({ tabs: [], active: null, expanded: [], recent: [] });
});
```

Ajouter : `loadLanguage("rust")` renvoie une extension non nulle, `loadLanguage("text")` → `null`.

- [ ] **Step 2 :** `npx vitest run src/projects/workspace` → échec.
- [ ] **Step 3 :** `npm install` des paquets ; écrire les fichiers.
- [ ] **Step 4 :** tests → PASS ; `npx tsc --noEmit` → propre.
- [ ] **Step 5 :** commit `feat: Langages, onglets et recherche de fichiers des projets`.

---

### Task 4 : Store de l'espace de travail

**Files :**
- Create : `src/projects/workspace/workspace-store.ts`
- Test : `src/projects/workspace/workspace-store.test.ts`

**Interfaces :**
- Consomme : `files-api.ts`, `model.ts` (tâche 3).
- Produit (`useWorkspace`, Zustand, un projet ouvert à la fois) :
  - `interface Tab { path: string; file: { text: string; hash: string; crlf: boolean; bom: boolean } | null; draft: string | null; state: "loading" | "ready" | "binary" | "conflict" | "deleted" | "error"; message: string | null; saved: boolean }`
  - état : `projectId: string | null`, `tabs: Tab[]`, `active: string | null` (null = Aperçu), `expanded: string[]`, `dirs: Record<string, DirEntry[] | "error">`, `index: { files: string[]; truncated: boolean } | null`, `indexing: boolean`, `recent: string[]`, `closing: string | null`
  - `load(projectId): Promise<void>` (lit `localStorage`, liste la racine et les dossiers dépliés, rouvre les onglets ; brouillon dont `baseHash` ≠ empreinte du disque → `state: "conflict"` avec le brouillon gardé)
  - `toggleDir(dir)`, `openFile(path)` (active si déjà ouvert ; ajoute aux récents), `activate(path | null)` (revérifie l'onglet activé), `edit(path, text)` (texte identique au fichier → `draft: null`), `save(path)`, `requestClose(path)` (modifié → `closing = path`, sinon ferme), `close(path)`, `cancelClose()`
  - `recheck(): Promise<void>` (`statFiles` des onglets `ready`/`conflict`/`deleted` : absent → `deleted` ; empreinte changée sans brouillon → relu ; avec brouillon → `conflict`)
  - `keepDisk(path)`, `keepMine(path)` (écrit le brouillon avec l'empreinte actuelle du disque, ou `expectedHash: null` si supprimé), `refreshDirs()`, `indexFiles(): Promise<void>`
  - `forget(projectId)` (efface `quartz.project.<id>`)
- Persistance : après chaque changement d'onglets, de dossiers ou de brouillon, écriture différée de 500 ms ; brouillon de plus de 1 048 576 caractères non écrit.

- [ ] **Step 1 : tests** (`files-api` simulé, faux minuteurs pour la persistance)
  - `openFile` puis `edit` → `draft` défini ; `save` appelle `writeFile(id, path, texte, hashLu, crlf, bom)` puis `draft: null`, nouvelle empreinte ;
  - `save` refusé par `{ code: "conflict" }` → `state: "conflict"`, brouillon gardé, aucun autre appel d'écriture ;
  - `recheck` : empreinte changée sans brouillon → relu (`readFile` rappelé, `state: "ready"`) ; avec brouillon → `conflict` ; `null` → `deleted` ;
  - `keepMine` en conflit → `writeFile` avec l'empreinte renvoyée par `statFiles` ; `keepDisk` → relu, brouillon effacé ;
  - persistance : après `edit` et 500 ms, `localStorage["quartz.project.p1"]` contient le brouillon ; `load("p1")` le restitue avec `draft` et `state: "ready"` si `baseHash` = empreinte lue, `conflict` sinon ;
  - brouillon de 1 048 577 caractères : pas dans `localStorage`, présent dans le store ;
  - `requestClose` sur un onglet modifié → `closing`, pas fermé ; `close` → fermé, l'onglet précédent (ou Aperçu) devient actif ;
  - `readFile` rejeté `{ code: "too-large" }` → `state: "binary"`.
- [ ] **Step 2 :** tests → échec ; écrire le store ; tests → PASS.
- [ ] **Step 3 :** `npx tsc --noEmit && npm run lint` → propre.
- [ ] **Step 4 :** commit `feat: Onglets, brouillons et revérification des fichiers de projet`.

---

### Task 5 : Éditeur de code

**Files :**
- Create : `src/projects/workspace/CodeEditor.tsx`, `src/projects/workspace/code-style.ts`
- Test : `src/projects/workspace/CodeEditor.test.tsx`

**Interfaces :**
- Produit : `CodeEditor({ path, text, language, onChange(text), onSave() })` ; une instance `EditorView` par `path` (comme `NoteEditor`), texte remplacé de l'extérieur sans remonter `onChange` ; `language` chargé par `loadLanguage` puis posé dans un `Compartment`.
- Extensions : `lineNumbers`, `highlightActiveLine`, `highlightActiveLineGutter`, `history`, `indentOnInput`, `closeBrackets`, `bracketMatching`, `highlightSelectionMatches`, `search` + `searchKeymap`, `keymap` (`defaultKeymap`, `historyKeymap`, `closeBracketsKeymap`, `indentWithTab`), `Mod-s` → `onSave` (priorité haute, `preventDefault`), `codeStyle()` (thème et `HighlightStyle` avec les variables `--q-*`, police à chasse fixe, même esprit que `markdown-style.ts`).

- [ ] **Step 1 : tests** : le texte s'affiche (`.cm-content`) ; une frappe appelle `onChange` avec le nouveau texte ; `Ctrl+S` appelle `onSave` ; un nouveau `text` passé en prop remplace le contenu sans appeler `onChange` ; `(` tapé insère `()`.
- [ ] **Step 2 :** tests → échec ; écrire le composant ; tests → PASS.
- [ ] **Step 3 :** commit `feat: Éditeur de code léger`.

---

### Task 6 : Vue projet — explorateur, onglets, éditeur

**Files :**
- Create : `src/projects/workspace/FileTree.tsx`, `src/projects/workspace/TabBar.tsx`, `src/projects/workspace/FilePane.tsx`, `src/projects/workspace/Overview.tsx` (contenu actuel de `ProjectPage`)
- Modify : `src/projects/ProjectPage.tsx`
- Test : `src/projects/workspace/ProjectWorkspace.test.tsx`, et mise à jour de `src/projects/ProjectsView.test.tsx`

**Interfaces :**
- Consomme : `useWorkspace` (tâche 4), `CodeEditor` (tâche 5), `tabLabels`, `languageFor`, `languageLabel` (tâche 3).
- `ProjectPage` : si le dossier est introuvable, comportement 6a (Aperçu seul). Sinon `useWorkspace.load(id)` au montage (si `projectId` diffère), explorateur ≈ 240 px à gauche, barre d'onglets, contenu (Aperçu, éditeur, ou message binaire), pied (chemin, langage, état : « Enregistré », « Modifié », message).
- **Échap** : le gestionnaire en capture (`useCardKeys`) ignore les événements dont la cible est dans `.cm-editor` ; l'enveloppe de l'éditeur a un `onKeyDown` qui, pour `Escape`, appelle `stopPropagation()` puis `back()` seulement si `!e.defaultPrevented` (CodeMirror a fermé un panneau sinon).

- [ ] **Step 1 : tests**
  - explorateur : dossiers d'abord ; clic sur un dossier → `toggleDir` ; clic sur un fichier → `openFile` ; dossier en erreur → « illisible » atténué, le reste de l'arbre affiché ;
  - onglets : « Aperçu » en premier, noms ambigus désambiguïsés, point `●` sur un onglet modifié (nom accessible « App.tsx, modifié ») ; clic sur la croix d'un onglet modifié → « Fermer sans enregistrer ? » puis « Fermer » → `close` ;
  - onglet `binary` : « Fichier binaire ou trop gros pour l'éditeur » et « Ouvrir avec l'application du système » → `openExternally` ;
  - onglet `conflict` : bandeau et ses deux boutons → `keepDisk` / `keepMine` ; `deleted` : « Recréer » (si brouillon) et « Fermer » ;
  - pied : « src/App.tsx · TypeScript » ;
  - Échap : avec le panneau de recherche ouvert (`Ctrl+F` dans l'éditeur), `Escape` ferme le panneau, la vue reste sur le projet et l'événement n'atteint pas `window` ; sans panneau, `Escape` revient à la liste sans atteindre `window`.
- [ ] **Step 2 :** tests → échec ; écrire les composants ; tests → PASS.
- [ ] **Step 3 :** `npm test && npx tsc --noEmit && npm run lint` → tout passe.
- [ ] **Step 4 :** commit `feat: Explorateur et onglets de fichiers dans la vue projet`.

---

### Task 7 : Ouvrir un fichier par son nom (`Ctrl+P`)

**Files :**
- Create : `src/projects/workspace/QuickOpen.tsx`
- Modify : `src/projects/ProjectPage.tsx` (raccourci, ouverture)
- Test : `src/projects/workspace/QuickOpen.test.tsx`

**Interfaces :**
- Consomme : `useWorkspace.index/indexing/indexFiles/recent/openFile`, `searchFiles` (tâche 3).
- `Ctrl+P` (capture sur `window` pendant que la vue projet est affichée, `preventDefault`) ouvre `QuickOpen` et lance `indexFiles()` en arrière-plan. Champ « Ouvrir un fichier… » ; saisie vide → récents ; sinon `searchFiles` ; lettres trouvées en gras ; `↑` `↓`, `Entrée` → `openFile` puis fermeture ; `Échap` → fermeture seule (sans retour à la liste, sans masquer Quartz). « Indexation… » tant que `index` est nul ; « Projet trop gros : liste partielle » si `truncated`.

- [ ] **Step 1 : tests** : `Ctrl+P` ouvre le champ focalisé ; saisie vide → récents ; « mod » → chemins attendus ; `↓` `Entrée` ouvre le deuxième résultat ; `Échap` ferme sans changer `useProjects.view` et sans atteindre `window` ; « Indexation… » puis résultats ; mention de liste partielle.
- [ ] **Step 2 :** tests → échec ; écrire le composant ; tests → PASS.
- [ ] **Step 3 :** commit `feat: Ctrl+P pour ouvrir un fichier du projet`.

---

### Task 8 : Branchements

**Files :**
- Modify : `src/projects/init.ts`, `src/projects/projects-store.ts` (`remove` appelle `useWorkspace.getState().forget(id)`)
- Test : `src/projects/init.test.ts`, `src/projects/projects-store.test.ts`

- [ ] **Step 1 : tests** : overlay affiché avec la vue projet ouverte → `recheck()` et `refreshDirs()` ; vue liste → ni l'un ni l'autre ; `remove("q")` → `forget("q")`.
- [ ] **Step 2 :** tests → échec ; brancher ; tests → PASS.
- [ ] **Step 3 :** commit `feat: Revérification des fichiers ouverts à l'affichage`.

---

### Task 9 : Vérifications finales

- [ ] **Step 1 :** `npm test` (trois passages), `npx tsc --noEmit`, `npm run lint`, `npm run build` ; `cd src-tauri && cargo test && cargo clippy -- -D warnings && cargo fmt --check` → tout passe. Noter la taille du bundle principal (les langages doivent être dans des fichiers à part).
- [ ] **Step 2 :** `docs/plan.md` §8 : lien vers ce plan et le design sous 6b.
- [ ] **Step 3 :** build de test (`npm run tauri build -- --debug --no-bundle`) et test à la main avec l'utilisateur : parcours d'un gros dépôt, fichiers de chaque langage, `Ctrl+P`, retouche + `Ctrl+S`, même fichier modifié dans un autre éditeur (avec et sans retouche), redémarrage avec une retouche non enregistrée, fichier binaire.
- [ ] **Step 4 :** commit `docs: Étape 6b dans le plan` ; pousser la branche et ouvrir la PR vers `develop`.
