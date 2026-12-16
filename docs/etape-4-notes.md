# Étape 4 — Notes : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** une section Notes branchée sur la vault Obsidian (arborescence, éditeur CodeMirror en source mise en forme, liens `[[...]]`, enregistrement automatique sûr, surveillance et conflits, création et corbeille), plus les commandes `n` et `n+` de la palette.

**Architecture :**
- **Rust** possède la vault (`src-tauri/src/vault/`) : validation des chemins, lecture avec empreinte SHA-256, écriture atomique conditionnée à l'empreinte, création, corbeille, ajout à `Inbox.md`, surveillance des fichiers. Le front ne manipule que des chemins **relatifs** à la vault.
- **Le front** (`src/notes/`) : fonctions pures (arbre, noms, liens), un store Zustand qui tient la note ouverte, l'enregistrement différé et les conflits, puis l'interface (arborescence, éditeur, bandeaux) et deux fournisseurs de palette.

**Stack :** existante, plus :
- npm : `@codemirror/state`, `@codemirror/view`, `@codemirror/commands`, `@codemirror/language`, `@codemirror/lang-markdown`, `@codemirror/search`, `@lezer/highlight` ;
- Rust : `notify-debouncer-full` 0.8, `trash` 5 ; en test : `tempfile` 3.

**Spec :** [`docs/notes.md`](notes.md) (design de l'étape 4), [`docs/plan.md`](plan.md) §5.5.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français. Couleur Notes : citrine `#E8B75A`, par petites touches (fond sélectionné environ 12 %).
- **Aucune écriture hors de la vault** ; **la racine doit contenir `.obsidian`** sinon erreur `vault-missing` ; aucune commande ne crée la racine.
- Chemins relatifs avec `/` ; refusés : vide, absolu, `\`, composant `..` ou `.`, composant commençant par `.`.
- Écriture : fichier temporaire caché **dans le même dossier**, `sync_all`, `rename` ; temporaire supprimé en cas d'échec.
- Fins de ligne (CRLF/LF) et BOM UTF-8 conservés ; fichier non UTF-8 → lecture seule.
- Enregistrement différé : **500 ms** après la dernière frappe ; immédiat au changement de note, à la sortie de la section, à la perte du focus de la fenêtre et avant de quitter.
- Pas de renommage, pas de recherche dans le contenu (non-objectifs).
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/notes`.

## Points de vigilance (revue)

1. **Frappe pendant un enregistrement en cours** : la frappe ne doit pas être perdue ni marquée « Enregistré » à tort ; un nouvel enregistrement part après. Testé en tâche 5.
2. **Note ouverte supprimée puis recréée par Obsidian** (certains outils écrivent par suppression + création) : traitée comme une modification, pas comme une suppression définitive, si le fichier existe à la relecture. Testé en tâche 5.
3. **Lien `[[...]]` ambigu** (deux notes du même nom dans des dossiers différents) : même dossier d'abord, sinon chemin le plus court, sinon ordre alphabétique — jamais aléatoire. Testé en tâche 4.
4. **Nom de note avec caractères spéciaux ou espaces en bord** (`  Idée  `, `a:b`, `Note.md`) : espaces retirés, caractères interdits refusés, extension `.md` ajoutée une seule fois. Testé en tâche 4.
5. **Clé débranchée pendant que la note est ouverte avec des modifications** : l'enregistrement échoue avec un message, le texte reste dans l'éditeur et marqué « Modifié », rien n'est écrit ailleurs. Testé en tâches 2 et 5.

---

### Task 1 : Vault côté Rust — erreurs et chemins

**Fichiers :**
- Modifier : `src-tauri/Cargo.toml` (`[dev-dependencies] tempfile = "3"`)
- Créer : `src-tauri/src/vault/mod.rs`, `src-tauri/src/vault/error.rs`, `src-tauri/src/vault/paths.rs`
- Modifier : `src-tauri/src/lib.rs` (`mod vault;`)

**Interfaces :**
- Produit (`error.rs`) :

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum VaultErrorCode { VaultMissing, InvalidPath, NotFound, AlreadyExists, Conflict, NotUtf8, Trash, Io }

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VaultError { pub code: VaultErrorCode, pub message: String }
// VaultError::new(code, message) ; impl From<std::io::Error> → Io (NotFound → NotFound)
```

- Produit (`paths.rs`) :
  - `vault_root(setting: Option<&str>) -> Result<PathBuf, VaultError>` — `None`, dossier absent, pas un dossier, ou sans sous-dossier `.obsidian` → `VaultMissing` (message : « Vault introuvable : <chemin> »).
  - `resolve(root: &Path, rel: &str) -> Result<PathBuf, VaultError>` — règles de chemin des contraintes globales → `InvalidPath` ; puis le plus proche ancêtre existant, canonicalisé, doit rester sous la racine canonicalisée (liens symboliques) → `InvalidPath`.

- [ ] **Étape 1 : écrire les tests** (dans `paths.rs`, `#[cfg(test)]`, avec `tempfile::tempdir()` ; une fonction `vault()` crée un dossier avec `.obsidian/`)

```rust
#[test] fn racine_absente_ou_sans_obsidian() {
    assert_eq!(vault_root(None).unwrap_err().code, VaultErrorCode::VaultMissing);
    assert_eq!(vault_root(Some("/nexiste/pas")).unwrap_err().code, VaultErrorCode::VaultMissing);
    let d = tempfile::tempdir().unwrap();                     // dossier vide : point de montage vide
    assert_eq!(vault_root(Some(d.path().to_str().unwrap())).unwrap_err().code, VaultErrorCode::VaultMissing);
}
#[test] fn racine_valide() { let v = vault(); assert!(vault_root(Some(v.path().to_str().unwrap())).is_ok()); }
#[test] fn chemins_refuses() {
    let v = vault();
    for rel in ["", "/etc/passwd", "a/../../x.md", "./a.md", "a\\b.md", ".obsidian/app.json", "a/.cache/x.md", "a//b.md"] {
        assert_eq!(resolve(v.path(), rel).unwrap_err().code, VaultErrorCode::InvalidPath, "{rel}");
    }
}
#[test] fn chemins_acceptes() {
    let v = vault();
    assert_eq!(resolve(v.path(), "Cours/Maths/Intégrales.md").unwrap(), v.path().join("Cours/Maths/Intégrales.md"));
}
#[cfg(unix)] #[test] fn lien_symbolique_sortant_refuse() {
    let v = vault(); let dehors = tempfile::tempdir().unwrap();
    std::os::unix::fs::symlink(dehors.path(), v.path().join("fuite")).unwrap();
    assert_eq!(resolve(v.path(), "fuite/x.md").unwrap_err().code, VaultErrorCode::InvalidPath);
}
#[test] fn erreur_serialisee_en_kebab() {
    let e = VaultError::new(VaultErrorCode::VaultMissing, "x");
    assert_eq!(serde_json::to_value(e).unwrap()["code"], "vault-missing");
}
```

- [ ] **Étape 2 : `cargo test vault::` dans `src-tauri`** — attendu : échec de compilation (module absent).
- [ ] **Étape 3 : implémenter `error.rs` et `paths.rs`.**
- [ ] **Étape 4 : relancer** — attendu : verts.
- [ ] **Étape 5 : commit** — `feat: Vault côté Rust, erreurs et validation des chemins`

---

### Task 2 : Vault côté Rust — lecture, écriture sûre, création, corbeille, Inbox

**Fichiers :**
- Modifier : `src-tauri/Cargo.toml` (`trash = "5"`)
- Créer : `src-tauri/src/vault/files.rs`

**Interfaces :**
- Consomme : `resolve`, `VaultError` (tâche 1).
- Produit :

```rust
#[derive(Debug, Clone, PartialEq, Serialize)] #[serde(rename_all = "camelCase")]
pub struct VaultEntry { pub path: String, pub dir: bool }

#[derive(Debug, Clone, PartialEq, Serialize)] #[serde(rename_all = "camelCase")]
pub struct NoteContent { pub text: String, pub hash: String, pub crlf: bool, pub bom: bool }
// text : sans BOM, fins de ligne ramenées à \n ; hash : SHA-256 hexadécimal des octets bruts ;
// crlf : le fichier contient au moins un \r\n ; bom : il commence par EF BB BF.

pub fn list(root: &Path) -> Result<Vec<VaultEntry>, VaultError>;          // dossiers + *.md (extension insensible à la casse), entrées cachées et liens symboliques ignorés, ordre quelconque
pub fn read(root: &Path, rel: &str) -> Result<NoteContent, VaultError>;   // NotFound, NotUtf8
pub fn write(root: &Path, rel: &str, text: &str, expected_hash: &str, crlf: bool, bom: bool) -> Result<String, VaultError>; // nouvelle empreinte ; NotFound si absent ; Conflict si l'empreinte du disque diffère
pub fn create_note(root: &Path, rel: &str, text: &str) -> Result<NoteContent, VaultError>; // AlreadyExists ; crée les dossiers parents ; rel doit finir par .md sinon InvalidPath
pub fn create_dir(root: &Path, rel: &str) -> Result<(), VaultError>;     // AlreadyExists
pub fn trash(root: &Path, rel: &str) -> Result<(), VaultError>;           // NotFound ; échec de la corbeille → Trash, jamais de suppression définitive
pub fn append_inbox(root: &Path, line: &str) -> Result<(), VaultError>;   // ajoute "- {line}" à Inbox.md (créé si absent), \n ajouté avant si besoin, CRLF/BOM conservés
```

Écriture atomique dans une fonction privée `atomic_write(path, bytes)` : temporaire `.{nom}.quartz-tmp` dans le même dossier, `sync_all`, `rename` ; supprimé si une étape échoue.

- [ ] **Étape 1 : écrire les tests** (dans `files.rs`)

```rust
#[test] fn liste_dossiers_et_notes_sans_caches() {
    // vault avec Cours/Maths/A.md, Cours/img.png, B.MD, .obsidian/app.json, .trash/x.md, Cours/.cache/y.md
    let mut paths: Vec<_> = list(v.path()).unwrap().into_iter().map(|e| (e.path, e.dir)).collect(); paths.sort();
    assert_eq!(paths, vec![("B.MD".into(), false), ("Cours".into(), true), ("Cours/Maths".into(), true), ("Cours/Maths/A.md".into(), false)]);
}
#[test] fn lecture_normalise_et_garde_les_indices() {
    std::fs::write(v.path().join("n.md"), b"\xEF\xBB\xBFa\r\nb\r\n").unwrap();
    let n = read(v.path(), "n.md").unwrap();
    assert_eq!((n.text.as_str(), n.crlf, n.bom), ("a\nb\n", true, true));
    assert_eq!(n.hash.len(), 64);
}
#[test] fn lecture_non_utf8() { /* octets 0xFF 0xFE → NotUtf8 */ }
#[test] fn ecriture_rend_crlf_et_bom() {
    // fichier lu comme ci-dessus ; write(…, "a\nc\n", &n.hash, true, true) → octets "\xEF\xBB\xBFa\r\nc\r\n"
}
#[test] fn ecriture_refusee_si_modifie_ailleurs() {
    // read, puis std::fs::write(autre contenu), puis write(… ancien hash) → Conflict, contenu disque inchangé
}
#[test] fn ecriture_note_supprimee() { /* read, remove_file, write → NotFound, aucun fichier recréé */ }
#[test] fn aucune_trace_du_temporaire() {
    // après un write réussi, et après un write en échec (dossier parent passé en lecture seule, #[cfg(unix)]),
    // aucun fichier se terminant par ".quartz-tmp" dans le dossier
}
#[test] fn nouvelle_empreinte_renvoyee() { /* write renvoie h2 ; read().hash == h2 */ }
#[test] fn creation_note_et_dossiers() {
    let n = create_note(v.path(), "Projets/Quartz/Idées.md", "").unwrap();
    assert!(v.path().join("Projets/Quartz/Idées.md").is_file());
    assert_eq!(n.text, "");
    assert_eq!(create_note(v.path(), "Projets/Quartz/Idées.md", "").unwrap_err().code, VaultErrorCode::AlreadyExists);
    assert_eq!(create_note(v.path(), "Sans extension", "").unwrap_err().code, VaultErrorCode::InvalidPath);
}
#[test] fn creation_dossier() { /* create_dir ok puis AlreadyExists */ }
#[test] fn inbox_creee_puis_completee() {
    append_inbox(v.path(), "penser à X").unwrap();
    assert_eq!(std::fs::read_to_string(v.path().join("Inbox.md")).unwrap(), "- penser à X\n");
    std::fs::write(v.path().join("Inbox.md"), "# Inbox\r\n- a").unwrap();       // pas de saut final, CRLF
    append_inbox(v.path(), "b").unwrap();
    assert_eq!(std::fs::read_to_string(v.path().join("Inbox.md")).unwrap(), "# Inbox\r\n- a\r\n- b\r\n");
}
#[test] fn corbeille_absente() { assert_eq!(trash(v.path(), "rien.md").unwrap_err().code, VaultErrorCode::NotFound); }
#[test] fn vault_debranchee_en_cours() {
    // read ok, puis suppression de toute la racine (simule la clé retirée), write → erreur (NotFound ou Io), rien créé
    assert!(!v_path.exists());
}
```

Le test de corbeille réelle n'est pas automatisé (il toucherait la corbeille de l'utilisateur) : vérification à la main en tâche 9.

- [ ] **Étape 2 : `cargo test vault::`** — attendu : échec (fonctions absentes).
- [ ] **Étape 3 : implémenter `files.rs`** (`sha2` déjà présent pour l'empreinte).
- [ ] **Étape 4 : relancer** — attendu : verts ; `cargo clippy -- -D warnings` propre.
- [ ] **Étape 5 : commit** — `feat: Lecture, écriture sûre, création et corbeille de la vault`

---

### Task 3 : Commandes Tauri, surveillance et sortie propre

**Fichiers :**
- Modifier : `src-tauri/Cargo.toml` (`notify-debouncer-full = "0.8"`)
- Créer : `src-tauri/src/vault/commands.rs`, `src-tauri/src/vault/watch.rs`
- Modifier : `src-tauri/src/lib.rs` (état, commandes), `src-tauri/src/tray.rs` (Quitter), `src-tauri/src/overlay.rs` (`quit_app` inchangé)

**Interfaces :**
- Consomme : tâches 1 et 2 ; `settings::current(&app).vault_path`.
- Produit (commandes, toutes `Result<_, VaultError>`, racine obtenue par `vault_root(settings::current(&app).vault_path.as_deref())`) :
  `vault_list() -> Vec<VaultEntry>` (démarre ou redémarre la surveillance si la racine a changé), `vault_read(path)`, `vault_write(path, text, expected_hash, crlf, bom) -> String`, `vault_create_note(path, text) -> NoteContent`, `vault_create_dir(path)`, `vault_trash(path)`, `vault_append_inbox(line)`, `vault_open(path)` (ouvre une pièce jointe avec l'application du système via `tauri_plugin_opener`, après `resolve`).
- Produit (`watch.rs`) : `pub struct VaultWatch(Mutex<Option<(PathBuf, Debouncer<…>)>>)` géré par `app.manage` ; `ensure(app: &AppHandle, root: &Path)` ; événement **`vault-changed`** avec la charge `{ "paths": string[] }` (relatifs, sans entrées cachées ; liste vide si la surveillance signale une erreur, par exemple la clé retirée), regroupement 200 ms.
- Produit (fonction pure testée) : `relative_changes(root: &Path, abs: &[PathBuf]) -> Vec<String>` — chemins sous la racine, relatifs avec `/`, dédupliqués, sans composant caché (ce qui écarte aussi les temporaires `.x.quartz-tmp`).
- **Quitter depuis l'icône système** : émet **`quit-requested`** puis lance un fil qui appelle `app.exit(0)` au bout de **2 s** ; le front enregistre et appelle `quit_app` avant (tâche 8).

- [ ] **Étape 1 : écrire les tests** (`watch.rs`)

```rust
#[test] fn changements_relatifs_filtres_et_dedupliques() {
    let root = Path::new("/v");
    let abs = [ "/v/Cours/A.md", "/v/Cours/A.md", "/v/.obsidian/workspace.json", "/v/Cours/.A.md.quartz-tmp", "/ailleurs/x.md", "/v/B.md" ]
        .map(PathBuf::from);
    assert_eq!(relative_changes(root, &abs), vec!["Cours/A.md".to_string(), "B.md".to_string()]);
}
```

- [ ] **Étape 2 : `cargo test vault::`** — attendu : échec.
- [ ] **Étape 3 : implémenter** commandes, surveillance (`new_debouncer(Duration::from_millis(200), None, …)`, mode récursif), enregistrement dans `invoke_handler` et `app.manage(VaultWatch::default())`, et le nouveau Quitter du menu.
- [ ] **Étape 4 : vérifier** — `cargo test`, `cargo clippy -- -D warnings` : verts et propres.
- [ ] **Étape 5 : commit** — `feat: Commandes de la vault, surveillance et sortie après enregistrement`

---

### Task 4 : Fonctions pures du front (API, arbre, noms, liens)

**Fichiers :**
- Créer : `src/notes/api.ts`, `src/notes/tree.ts`, `src/notes/names.ts`, `src/notes/links.ts`
- Test : `src/notes/tree.test.ts`, `src/notes/names.test.ts`, `src/notes/links.test.ts`, `src/notes/api.test.ts`

**Interfaces :**
- Produit (`api.ts`) : types `VaultEntry { path: string; dir: boolean }`, `NoteContent { text; hash; crlf; bom }`, `VaultErrorCode` (union des codes en kebab-case), `VaultError { code; message }` ; `vaultErrorCode(e: unknown): VaultErrorCode | null` ; enveloppes `invoke` : `listVault()`, `readNote(path)`, `writeNote(path, text, expectedHash, crlf, bom): Promise<string>`, `createNote(path, text)`, `createDir(path)`, `trashPath(path)`, `appendInbox(line)`, `openAttachment(path)` ; `onVaultChanged(cb: (paths: string[]) => void): Promise<() => void>` ; `onQuitRequested(cb: () => void): Promise<() => void>`.
- Produit (`tree.ts`) : `interface TreeNode { name: string; path: string; dir: boolean; children: TreeNode[] }` ; `buildTree(entries: VaultEntry[]): TreeNode[]` — dossiers puis notes, tri naturel insensible à la casse et aux accents (`Intl.Collator("fr", { numeric: true, sensitivity: "base" })`), `name` sans `.md` pour les notes.
- Produit (`names.ts`) : `noteFileName(input: string): string` (espaces de bord retirés, `.md` ajouté une seule fois) ; `validateName(input: string, siblings: string[]): string | null` — message d'erreur ou `null` ; refuse vide, `/ \ : * ? " < > |`, un nom commençant par `.`, et un nom déjà pris (comparaison insensible à la casse).
- Produit (`links.ts`) : `interface WikiLink { from: number; to: number; target: string; embed: boolean }` (`target` sans `|alias` ni `#titre`) ; `findLinks(text: string): WikiLink[]` ; `resolveLink(target: string, fromPath: string, notePaths: string[]): string | null`.

- [ ] **Étape 1 : écrire les tests**

```ts
// tree.test.ts
test("dossiers d'abord, tri naturel, sans .md", () => {
  const t = buildTree([
    { path: "b.md", dir: false }, { path: "Cours", dir: true }, { path: "Cours/Chap 10.md", dir: false },
    { path: "Cours/Chap 2.md", dir: false }, { path: "Écrits", dir: true }, { path: "a.md", dir: false },
  ]);
  expect(t.map((n) => n.name)).toEqual(["Cours", "Écrits", "a", "b"]);
  expect(t[0].children.map((n) => n.name)).toEqual(["Chap 2", "Chap 10"]);
  expect(t[0].children[0].path).toBe("Cours/Chap 2.md");
});

// names.test.ts
test("nom de fichier", () => {
  expect(noteFileName("  Idée  ")).toBe("Idée.md");
  expect(noteFileName("Note.md")).toBe("Note.md");
});
test("noms refusés", () => {
  for (const n of ["", "   ", "a/b", "a\\b", "a:b", "x?", ".cache"]) expect(validateName(n, [])).not.toBeNull();
  expect(validateName("Idée", ["idée.md"])).toBe("Ce nom existe déjà");
  expect(validateName("Idée", ["Autre.md"])).toBeNull();
});

// links.test.ts
test("trouve les liens, alias, titres et intégrations", () => {
  expect(findLinks("voir [[Primitives]] et [[Cours/IPP|l'IPP]], ![[img.png]], [[Plan#Étapes]]")).toEqual([
    { from: 5, to: 19, target: "Primitives", embed: false },
    { from: 23, to: 42, target: "Cours/IPP", embed: false },
    { from: 44, to: 56, target: "img.png", embed: true },   // le « ! » fait partie du lien
    { from: 58, to: 73, target: "Plan", embed: false },
  ]);
  expect(findLinks("[[]] et [[ouvert")).toEqual([]);
});
const NOTES = ["Cours/Maths/Primitives.md", "Primitives.md", "Archives/Vieux/Primitives.md", "Plan.md", "Cours/IPP.md"];
test("résolution comme Obsidian", () => {
  expect(resolveLink("primitives", "Cours/Maths/Intégrales.md", NOTES)).toBe("Cours/Maths/Primitives.md"); // même dossier, casse ignorée
  expect(resolveLink("Primitives", "Ailleurs/x.md", NOTES)).toBe("Primitives.md");                         // chemin le plus court
  expect(resolveLink("Cours/IPP", "x.md", NOTES)).toBe("Cours/IPP.md");                                    // chemin explicite
  expect(resolveLink("Inconnue", "x.md", NOTES)).toBeNull();
});
test("ambiguïté à profondeur égale : ordre alphabétique", () => {
  expect(resolveLink("N", "z.md", ["B/N.md", "A/N.md"])).toBe("A/N.md");
});

// api.test.ts
test("vaultErrorCode lit le code d'une erreur Rust", () => {
  expect(vaultErrorCode({ code: "conflict", message: "x" })).toBe("conflict");
  expect(vaultErrorCode("texte")).toBeNull();
});
```

- [ ] **Étape 2 : `npx vitest run src/notes`** — attendu : échec.
- [ ] **Étape 3 : implémenter les quatre fichiers.**
- [ ] **Étape 4 : relancer** — attendu : verts.
- [ ] **Étape 5 : commit** — `feat: Arbre, noms et liens des notes`

---

### Task 5 : Store des notes (ouverture, enregistrement, conflits)

**Fichiers :**
- Créer : `src/notes/notes-store.ts`
- Test : `src/notes/notes-store.test.ts`

**Interfaces :**
- Consomme : `api.ts` (tâche 4, simulé avec `vi.mock("./api")` dans les tests).
- Produit :

```ts
export type VaultStatus = "unset" | "loading" | "missing" | "ready";
export interface OpenNote {
  path: string; text: string; savedText: string; hash: string; crlf: boolean; bom: boolean;
  readOnly: boolean;          // fichier non UTF-8
  conflict: boolean;          // modifié ailleurs pendant qu'on avait des changements
  deleted: boolean;           // supprimé ailleurs
  saving: boolean;
  error: string | null;       // dernière erreur d'enregistrement
}
interface NotesState {
  status: VaultStatus; entries: VaultEntry[]; note: OpenNote | null;
  lastPath: string | null;    // persisté (clé "quartz.notes"), seul champ persisté
  refresh(): Promise<void>;                 // listVault : ready / missing (code vault-missing) / unset si pas de chemin
  open(path: string): Promise<void>;        // flush de la note courante, puis readNote ; NotFound → lastPath effacé, note null
  edit(text: string): void;                 // ignoré si readOnly ; programme flush à 500 ms (sauf conflict/deleted)
  flush(): Promise<void>;                   // si text !== savedText et ni conflict ni deleted ni saving
  diskChanged(paths: string[]): Promise<void>; // refresh, puis traite la note ouverte si paths la contient ou est vide
  keepDisk(): Promise<void>;                // relit et remplace le texte
  keepMine(): Promise<void>;                // relit l'empreinte du disque et réécrit le texte courant
  recreate(): Promise<void>;                // createNote(path, text) après une suppression
  close(): void;
  createNote(path: string): Promise<void>;  // createNote(path, "") puis open
  createDir(path: string): Promise<void>;
  trash(path: string): Promise<void>;       // ferme la note si elle est path ou dedans
  creating: { parent: string; kind: "note" | "dir" } | null; // champ de création en place affiché
  startCreate(parent: string, kind: "note" | "dir"): void;
  cancelCreate(): void;
}
export const useNotes: UseBoundStore<…>;
export const isDirty = (n: OpenNote) => n.text !== n.savedText;
```

Comportements à respecter :
- `flush` : `writeNote(path, text, hash, crlf, bom)` ; succès → `savedText` = texte **envoyé** (pas le texte courant), `hash` = nouvelle empreinte, `error` = null ; si le texte a changé pendant l'envoi, nouveau flush programmé. Erreur `conflict` → `conflict: true` ; `not-found` → `deleted: true` ; autre → `error` = message, texte conservé.
- `diskChanged` pour la note ouverte : `readNote` ; `not-found` → `deleted: true` ; même empreinte que `hash` → rien ; sinon, pas de modification en attente → rechargement (`text = savedText =` disque) ; sinon `conflict: true`. Une note marquée `deleted` qui réapparaît à la relecture redevient normale (rechargée si rien en attente, conflit sinon).

- [ ] **Étape 1 : écrire les tests** (temps simulé : `vi.useFakeTimers()`, `await vi.advanceTimersByTimeAsync(…)`)

```ts
test("refresh : ready, missing, unset", async () => { /* listVault résolu → ready + entries ; rejet {code:"vault-missing"} → missing ; useMachineSettings vaultPath null → unset sans appel */ });
test("ouvrir lit la note et mémorise lastPath", async () => { /* readNote → note.text, lastPath persisté dans localStorage "quartz.notes" */ });
test("enregistrement 500 ms après la dernière frappe", async () => {
  edit("a"); await advance(300); edit("ab"); await advance(300);
  expect(writeNote).not.toHaveBeenCalled();
  await advance(200);
  expect(writeNote).toHaveBeenCalledWith("n.md", "ab", "h1", false, false);
});
test("changer de note enregistre tout de suite", async () => { /* edit puis open("autre.md") → writeNote appelé avant readNote("autre.md") */ });
test("frappe pendant l'enregistrement : rien de perdu", async () => {
  // writeNote en attente (promesse contrôlée) ; edit("abc") pendant l'envoi de "ab" ; résolution "h2"
  expect(state().note).toMatchObject({ savedText: "ab", text: "abc", hash: "h2" });
  await advance(500);
  expect(writeNote).toHaveBeenLastCalledWith("n.md", "abc", "h2", false, false);
});
test("conflit à l'enregistrement", async () => { /* writeNote rejette {code:"conflict"} → note.conflict, plus aucun enregistrement automatique */ });
test("échec d'écriture : texte gardé, erreur affichée", async () => { /* rejet {code:"io", message:"Disque retiré"} → error "Disque retiré", text intact, isDirty */ });
test("changement disque sans modification en attente : rechargement", async () => { /* diskChanged(["n.md"]) ; readNote hash h9 texte "x" → text/savedText "x" */ });
test("changement disque avec modification en attente : conflit", async () => { /* edit puis diskChanged avant 500 ms → conflict, writeNote non appelé */ });
test("nos propres écritures sont ignorées", async () => { /* diskChanged après un flush, readNote renvoie le même hash → note inchangée, pas de conflit */ });
test("keepMine réécrit avec l'empreinte du disque", async () => { /* conflict ; readNote hash h5 ; keepMine → writeNote(..., texte courant, "h5", ...) ; conflict false */ });
test("keepDisk remplace par la version du disque", async () => { /* … */ });
test("supprimée ailleurs puis recréée", async () => {
  // diskChanged : readNote rejette not-found → deleted
  // diskChanged : readNote résout (nouvelle empreinte) → deleted false, texte rechargé
});
test("supprimer la note ouverte la ferme", async () => { /* trash("Cours") avec note "Cours/a.md" → note null, trashPath("Cours") */ });
test("fichier non UTF-8 : lecture seule", async () => { /* readNote rejette not-utf8 → note.readOnly, text "", edit ignoré */ });
```

Pour le cas non UTF-8, `open` crée une note `readOnly` avec `error` = message de Rust et aucun texte.

- [ ] **Étape 2 : `npx vitest run src/notes/notes-store.test.ts`** — attendu : échec.
- [ ] **Étape 3 : implémenter le store.**
- [ ] **Étape 4 : relancer** — attendu : verts.
- [ ] **Étape 5 : commit** — `feat: Store des notes (enregistrement différé et conflits)`

---

### Task 6 : Éditeur CodeMirror (source mise en forme et liens)

**Fichiers :**
- Modifier : `package.json` (dépendances CodeMirror listées dans la stack)
- Créer : `src/notes/editor/markdown-style.ts`, `src/notes/editor/NoteEditor.tsx`
- Test : `src/notes/editor/NoteEditor.test.tsx`

**Interfaces :**
- Consomme : `findLinks` (tâche 4).
- Produit : `NoteEditor({ path, text, readOnly, onChange, onOpenLink }: { path: string; text: string; readOnly: boolean; onChange(text: string): void; onOpenLink(link: WikiLink): void })` — une instance `EditorView` par montage ; un changement de `path` remplace tout l'état (historique d'annulation propre à la note) ; un changement de `text` venu de l'extérieur (rechargement) remplace le document **sans** appeler `onChange`, en gardant la position du curseur bornée à la nouvelle longueur.
- Produit (`markdown-style.ts`) : `markdownStyle(): Extension[]` — `markdown()`, coloration (titres 1,5/1,3/1,15 em en gras, gras, italique, code en chasse fixe, citations), **marques atténuées** (`HeaderMark`, `EmphasisMark`, `CodeMark`, `QuoteMark`, `ListMark` en `var(--q-text-2)`), décoration des liens `[[...]]` (classe `cm-q-link`, citrine) calculée avec `findLinks` sur les lignes visibles, `EditorView.lineWrapping`, `history()`, raccourcis par défaut et recherche (`Ctrl+F`).
- Ouverture de lien : `Ctrl+clic` sur un `cm-q-link`, ou `Ctrl+Entrée` avec le curseur dans un lien → `onOpenLink(link)`. `Ctrl+S` → `onSave()` (prop optionnelle `onSave`).

- [ ] **Étape 1 : écrire les tests** (CodeMirror tourne dans jsdom)

```ts
test("affiche le texte et remonte les frappes", async () => {
  const onChange = vi.fn();
  render(<NoteEditor path="a.md" text="Bonjour" readOnly={false} onChange={onChange} onOpenLink={vi.fn()} />);
  const content = document.querySelector(".cm-content")!;
  expect(content).toHaveTextContent("Bonjour");
  const view = EditorView.findFromDOM(content as HTMLElement)!;
  act(() => view.dispatch({ changes: { from: 7, insert: " !" } }));
  expect(onChange).toHaveBeenLastCalledWith("Bonjour !");
});
test("un texte venu de l'extérieur ne remonte pas en onChange", () => { /* rerender text="Autre" → contenu "Autre", onChange non appelé */ });
test("changer de note repart d'un historique vierge", () => { /* frappe, rerender path="b.md", undo → aucun effet */ });
test("lecture seule", () => { /* readOnly → .cm-content contenteditable="false" */ });
test("les liens sont décorés", () => { /* text "voir [[Plan]]" → un élément .cm-q-link contenant "[[Plan]]" */ });
test("Ctrl+Entrée dans un lien l'ouvre", () => {
  // curseur placé en 7 ; keydown Ctrl+Enter sur .cm-content → onOpenLink({ target: "Plan", … })
});
```

- [ ] **Étape 2 : `npx vitest run src/notes/editor`** — attendu : échec.
- [ ] **Étape 3 : implémenter.**
- [ ] **Étape 4 : relancer** — attendu : verts.
- [ ] **Étape 5 : commit** — `feat: Éditeur Markdown en source mise en forme`

---

### Task 7 : Section Notes (arborescence, en-tête, bandeaux)

**Fichiers :**
- Créer : `src/notes/NotesView.tsx`, `src/notes/NoteTree.tsx`, `src/notes/init.ts`
- Modifier : `src/app/SectionView.tsx` (`notes` → `NotesView`), `src/main.tsx` (`initNotes()`)
- Test : `src/notes/NotesView.test.tsx`

**Interfaces :**
- Consomme : `useNotes`, `isDirty` (tâche 5), `NoteEditor` (tâche 6), `buildTree`, `validateName`, `noteFileName`, `resolveLink` (tâche 4), `openAttachment` (tâche 4), `useMachineSettings` (étape 3), `useShell`.
- Produit (`init.ts`) : `initNotes(): void` — `refresh()` au démarrage et quand `vaultPath` de `useMachineSettings` change ; `onVaultChanged(paths => diskChanged(paths))` ; `onOverlayShown` → `refresh()` si `status === "missing"` ; `window` `blur` → `flush()` ; changement de section (abonnement à `useShell`) en quittant `notes` → `flush()` ; au premier passage `ready`, ouvre `lastPath` s'il existe dans `entries`.
- Interface (voir `docs/notes.md` §5.1) :
  - `unset` : « Aucune vault choisie » + bouton **Choisir la vault** (`pickFolder` + `setPaths`, comme l'action de la palette) ;
  - `missing` : « Vault introuvable » + chemin + **Réessayer** ;
  - `ready` : arborescence (dossiers repliables, note ouverte surlignée, boutons **Nouvelle note** / **Nouveau dossier** avec champ en place piloté par `creating` / `startCreate` / `cancelCreate`, suppression au survol avec confirmation en place « Supprimer X ? » / « Supprimer X et ses N notes ? ») et zone d'édition (chemin + état « Modifié » / « Enregistré » / erreur ; bandeau de conflit avec **Garder la version du disque** / **Garder la mienne** ; bandeau de suppression avec **Recréer** / **Fermer** ; « Lecture seule » pour un fichier non UTF-8 ; état vide sans note).
  - Lien ouvert : `resolveLink` → `open` ; introuvable et non intégré → confirmation en place « Créer *cible* ? » → `createNote` (cible + `.md`, dossiers compris) ; intégration (`embed` ou extension autre que `.md`) → `openAttachment`.

- [ ] **Étape 1 : écrire les tests** (`useNotes.setState` pour préparer l'état ; `api` simulé)

```ts
test("vault introuvable : message, chemin, Réessayer relance refresh", async () => { … });
test("aucune vault : bouton Choisir la vault", () => { … });
test("arborescence : dossiers repliables, clic sur une note l'ouvre", async () => { … });
test("état d'enregistrement : Modifié puis Enregistré", async () => { … });
test("bandeau de conflit et ses deux choix", async () => { /* clic → keepDisk / keepMine appelés */ });
test("bandeau de suppression : Recréer et Fermer", async () => { … });
test("nouvelle note : champ en place, nom refusé puis accepté", async () => {
  // clic Nouvelle note, saisie "a:b" → message, saisie "Idée" + Entrée → createNote("Idée.md") (ou "<dossier>/Idée.md")
});
test("Échap dans le champ en place annule sans masquer Quartz", async () => { /* hideOverlay non appelé */ });
test("suppression d'un dossier : confirmation avec le nombre de notes", async () => { /* « Supprimer Cours et ses 3 notes ? » → trash("Cours") */ });
test("lien vers une note absente : proposition de la créer", async () => { … });
```

- [ ] **Étape 2 : `npx vitest run src/notes src/app`** — attendu : échec des nouveaux tests.
- [ ] **Étape 3 : implémenter.** Le champ en place arrête la propagation d'`Échap` comme `keepEscape` dans `src/account/AccountGroup.tsx`.
- [ ] **Étape 4 : relancer `npm test`, `npx tsc --noEmit`, `npm run lint`** — attendu : verts et propres.
- [ ] **Étape 5 : commit** — `feat: Section Notes`

---

### Task 8 : Palette (`n`, `n+`, Nouvelle note) et sortie après enregistrement

**Fichiers :**
- Créer : `src/palette/providers/notes.ts`
- Modifier : `src/palette/providers/index.ts`, `src/palette/providers/actions.ts`, `src/palette/types.ts` (`PaletteContext.notes`), `src/palette/use-palette.ts`, `src/palette/PaletteResults.tsx` et `src/app/Shell.tsx` (indication globale), `src/notes/init.ts` (`onQuitRequested`)
- Test : `src/palette/providers/notes.test.ts`, `src/palette/providers/actions.test.ts`, `src/app/Shell.test.tsx`

**Interfaces :**
- Consomme : `useNotes` (status, entries, open), `appendInbox`, `openNote` ; `quitApp`.
- Produit : `PaletteContext.notes: { status: VaultStatus; paths: string[] }` (chemins des `.md`), rempli par `usePaletteContext`.
- Produit : `notesProvider` (`id: "notes"`, `group: "Notes"`, `prefix: "n"`) — une ligne par note : `id: "note:<chemin>"`, titre = nom sans `.md`, sous-titre = dossier, mots-clés = segments du dossier, icône `FileText`, couleur `#E8B75A` ; primaire **Ouvrir** → `setSection("notes")` puis `useNotes.getState().open(path)` ; secondaire **Copier le chemin** (absolu : `vaultPath + "/" + path`, `keepQuery`, `feedback: "Copié"`). Aucun élément si `status !== "ready"`.
- Produit : `inboxProvider` (`id: "inbox"`, `group: "Note rapide"`, `prefix: "n+"`, `pinned: true`, `search` seulement) — saisie vide → `[]` ; vault prête → une ligne `volatile` « Ajouter à Inbox : *texte* » (icône `Inbox`, citrine), primaire **Ajouter** → `appendInbox(text)` puis `showFlash("Ajouté à Inbox")` ; vault non prête → une ligne « Vault introuvable » dont l'action ne fait rien.
- Produit : action **Nouvelle note** (`action:new-note`, icône `FilePlus`) dans `actionsProvider`, visible si `ctx.notes.status === "ready"` → `setSection("notes")` et demande la création en place à la racine (`useNotes.getState().startCreate("", "note")`, défini en tâche 5).
- **Indication globale** : l'affichage de `flash` passe de `PaletteResults` au `Shell` (coin bas droit de la zone de contenu), pour rester visible après un `n+` qui vide la saisie.
- **Quitter** : l'action « Quitter Quartz » fait `await useNotes.getState().flush()` puis `quitApp()` ; `initNotes` s'abonne à `quit-requested` pour faire de même.

- [ ] **Étape 1 : écrire les tests**

```ts
// notes.test.ts
test("une ligne par note, dossier en sous-titre", () => { /* paths ["Cours/Maths/Intégrales.md","Inbox.md"] → titres ["Intégrales","Inbox"], sous-titre "Cours/Maths" */ });
test("rien si la vault n'est pas prête", () => { … });
test("n intégr : seul le groupe Notes répond", () => {
  expect(search("n intégr", PROVIDERS, ctx, {}, 0).groups.map((g) => g.providerId)).toEqual(["notes"]);
});
test("Ouvrir ouvre la section et la note", async () => { … });
test("n+ texte : une ligne, Entrée ajoute à Inbox et confirme", async () => {
  const [item] = (await inboxProvider.search!("penser à X", ctx, true)) as ScoredItem[];
  expect(item.title).toBe("Ajouter à Inbox : penser à X");
  await item.primary.run();
  expect(appendInbox).toHaveBeenCalledWith("penser à X");
});
test("n+ sans vault : Vault introuvable, sans effet", async () => { … });
test("« n+ x » ne déclenche pas le préfixe n", () => {
  expect(search("n+ x", PROVIDERS, ctxReady, {}, 0).groups.map((g) => g.providerId)).toEqual(["inbox"]);
});

// actions.test.ts (ajouts)
test("Nouvelle note seulement si la vault est prête", () => { … });
test("Quitter enregistre la note avant de quitter", async () => { /* ordre des appels : flush puis quitApp */ });

// Shell.test.tsx (ajout)
test("la confirmation reste visible après avoir vidé la saisie", async () => { /* n+ x, Entrée → status « Ajouté à Inbox » visible, saisie vide */ });
```

- [ ] **Étape 2 : `npx vitest run src/palette src/app src/notes`** — attendu : échec des nouveaux tests.
- [ ] **Étape 3 : implémenter.** `parseQuery` essaie les préfixes dans l'ordre du registre : déclarer `inboxProvider` **avant** `notesProvider` dans `PROVIDERS` pour que `n+` gagne sur `n` (règle déjà correcte : `n` exige `"n "`, mais l'ordre protège aussi un futur préfixe symbolique).
- [ ] **Étape 4 : relancer `npm test`, `npx tsc --noEmit`, `npm run lint`** — attendu : verts et propres.
- [ ] **Étape 5 : commit** — `feat: Notes et note rapide dans la palette`

---

### Task 9 : Vérifications finales

- [ ] **Étape 1 : suite complète** — `npm test`, `npx tsc --noEmit`, `npm run lint`, puis dans `src-tauri` : `cargo clippy -- -D warnings` et `cargo test`. Attendu : tout vert, sans avertissement.
- [ ] **Étape 2 : build de test** — `npm run tauri build -- --debug --no-bundle`. Attendu : « Built application ».
- [ ] **Étape 3 : vérification à la main** (clé de la vault branchée) :
  - ouvrir une note, la modifier : « Modifié » puis « Enregistré » ; la note est à jour dans Obsidian ;
  - modifier la même note dans Obsidian pendant que Quartz n'a rien en attente : Quartz recharge ; avec des modifications en attente : bandeau de conflit, les deux choix marchent ;
  - une note CRLF ou avec BOM (s'il y en a) : `git diff`/`cmp` avant/après une modification ne montre que la modification ;
  - créer une note et un dossier ; supprimer une note : elle est dans la corbeille ;
  - `Ctrl+clic` sur un `[[lien]]` existant et absent ; une pièce jointe s'ouvre avec l'application du système ;
  - `n intégr` puis Entrée ; `n+ penser à X` puis Entrée : la ligne est dans `Inbox.md` ;
  - débrancher la clé : « Vault introuvable », rien n'est écrit ailleurs (aucun dossier recréé sous `/run/media`) ; la rebrancher, « Réessayer » ;
  - taper vite dans une longue note : aucun retard ; Quitter depuis l'icône juste après une frappe : la frappe est enregistrée.
- [ ] **Étape 4 : commit** des éventuelles corrections — `fix: …`.
