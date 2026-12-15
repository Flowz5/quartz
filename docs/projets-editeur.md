# Étape 6b — Projets (explorateur et éditeur de code) : design

> Date : 2026-12-15 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.7 et §6 (recherche de fichiers). Suite de [`projets.md`](projets.md) (étape 6a). Ce document la précise pour l'étape 6b.

## 1. Intention

**Consulter le code de ses projets sans quitter l'overlay** : parcourir les dossiers, ouvrir un fichier par son nom, le lire avec la coloration syntaxique, et faire **de temps en temps une petite retouche** enregistrée par `Ctrl+S`. *Choix de l'utilisateur : lecture d'abord, `Ctrl+S` pour les petites retouches.* Quartz n'est pas un IDE : l'éditeur reste « vraiment léger » (plan §5.7).

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- **Explorateur** à gauche de la vue projet : dossiers dépliés à la demande, `.gitignore` respecté, `.git` et `node_modules` toujours masqués.
- **Sous-onglets** : « Aperçu » (les informations de 6a, que 6c complètera) puis **un onglet par fichier ouvert**.
- **Éditeur CodeMirror** : coloration (TS/JS, Python, Rust, JSON, HTML, CSS, Markdown, plus TOML, YAML et shell), numéros de ligne, indentation automatique, fermeture de `" ' ( [ {`, recherche `Ctrl+F`, `Ctrl+S`.
- **`Ctrl+P`** dans la vue projet : ouvrir un fichier par son nom (recherche floue sur les chemins). *Choix de l'utilisateur.*
- **Enregistrement sûr** : jamais d'écrasement d'un fichier modifié ailleurs, fins de ligne et BOM conservés, jamais de fichier à moitié écrit.
- **Rien de perdu** : des modifications non enregistrées survivent au masquage de l'overlay et à un redémarrage de Quartz.

### Non-objectifs (6b)
- Créer, renommer, déplacer ou supprimer des fichiers et dossiers depuis Quartz.
- Autocomplétion, diagnostics, LSP, formatage, terminal, debugger (plan §2).
- Recherche dans le contenu de tout le projet (seulement `Ctrl+F` dans le fichier ouvert).
- État Git des fichiers dans l'explorateur, aperçu Git/GitHub, notes liées : **6c**.
- Aperçu des images, PDF, Markdown rendu.
- Surveillance continue de tout le projet.

### Anti-objectifs (échec même si « ça marche »)
- **Un fichier de projet abîmé** : écrasement d'une modification faite dans l'IDE ou par `git checkout`, fichier tronqué, fins de ligne ou encodage changés sans retouche.
- **Une lecture ou une écriture hors du dossier du projet** (chemin forgé, lien symbolique).
- **Des modifications perdues** sans que l'utilisateur l'ait choisi.
- Un overlay qui ralentit : ouverture d'un projet ou d'un fichier qui se voit, démarrage alourdi par les langages.

## 3. Contraintes

- Stack existante : Tauri 2, React 19, Zustand, Tailwind 4 (`--q-*`), Vitest ; CodeMirror 6 déjà présent (`@codemirror/state`, `view`, `commands`, `language`, `search`, `lang-markdown`). Icônes `lucide-react`, **aucun emoji**, interface en français.
- **Fichiers de la vault** (`src-tauri/src/vault/`) : lecture avec empreinte SHA-256, écriture atomique par fichier temporaire caché, refus si l'empreinte a changé (`Conflict`), CRLF et BOM conservés, `resolve` qui refuse tout chemin sortant de la racine (liens symboliques compris). À réutiliser, mais `resolve` refuse aussi les fichiers cachés : un projet doit pouvoir ouvrir `.gitignore` ou `.github/workflows/ci.yml`.
- **Racine d'un projet** : `MachineSettings.project_paths[id]` (étape 6a), connu de Rust. L'interface ne passe que l'id du projet et un chemin relatif.
- **Section Projets** (6a) : `useProjects.view = { kind: "project", id }` affiche `ProjectPage`. Couleur quartz rose `#E8A3B8`.
- `Échap` dans un éditeur ou une fenêtre de Quartz ne doit pas masquer l'overlay quand il sert à fermer quelque chose (`useCardKeys`, `src/app/use-card-keys.ts`).
- Les systèmes limitent le nombre de dossiers surveillés (inotify) : pas de surveillance récursive d'un projet.

## 4. Approches retenues

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Usage | Lecture d'abord · retouche courante | **Lecture d'abord, `Ctrl+S` pour les petites retouches** | *Choix de l'utilisateur.* Pas d'enregistrement automatique, pas de gestion d'onglets lourde. |
| Explorateur | Tout lister à l'ouverture · **un dossier à la fois, au dépliage** | **Au dépliage** | Ouverture instantanée quelle que soit la taille du projet. Crate `ignore` côté Rust pour `.gitignore` (y compris ceux des dossiers parents). |
| Lecture et écriture | Nouveau code · **code de la vault généralisé** | **Généralisé** | Même garanties (atomicité, conflit, CRLF/BOM) sans les réécrire. Rust résout la racine à partir de l'id du projet. |
| Fichier modifié ailleurs | Surveillance récursive · **revérification ciblée** | **Revérification** des fichiers ouverts à l'affichage de l'overlay et au changement d'onglet | Coût nul sur un gros dépôt ; `Ctrl+S` protège de toute façon par l'empreinte. |
| Langages | Tous chargés au démarrage · **chargés à la demande** | **À la demande** | Pas de poids en plus au démarrage (anti-objectif de lenteur). |
| `Ctrl+P` | Index surveillé · **liste complète à la demande** | **À la demande**, mise en cache pour la séance | Seule fois où le projet est parcouru en entier ; relancé en arrière-plan à chaque ouverture de `Ctrl+P`. |

## 5. Design

### 5.1 Vue projet

```
┌─ ‹ Projets   quartz ───────────────────────────────────────────────────────────┐
│ EXPLORATEUR        │ Aperçu │ App.tsx ● │ lib.rs │                              │
│ ▸ docs             ├──────────────────────────────────────────────────────────── │
│ ▾ src              │  1  import React from "react";                             │
│   ▸ account        │  2  import ReactDOM from "react-dom/client";               │
│     App.tsx        │  …                                                         │
│     main.tsx       │                                                            │
│ ▸ src-tauri        │                                                            │
│   .gitignore       │                                                            │
│   package.json     │                                  src/App.tsx · TypeScript  │
└────────────────────┴────────────────────────────────────────────────────────────┘
```

- **En-tête** inchangé (6a) : « Projets » pour revenir, nom du projet.
- **Explorateur** (≈ 240 px, redimensionnement non prévu) : dossiers d'abord, puis fichiers, ordre alphabétique sans casse ; chevron pour les dossiers, icône de fichier sinon. Clic sur un dossier : déplie/replie. Clic sur un fichier : l'ouvre (ou active son onglet).
- **Onglets** : « Aperçu » toujours en premier (contenu actuel de `ProjectPage` : dépôt, dossier local, dossier de notes), puis les fichiers ouverts dans l'ordre d'ouverture. Nom du fichier, chemin complet en infobulle ; **point** `●` si modifications non enregistrées ; croix pour fermer (visible au survol et sur l'onglet actif). Deux fichiers de même nom : le nom du dossier parent est ajouté (`src/index.ts`, `lib/index.ts`).
- **Pied de l'éditeur** : chemin relatif, langage, et l'état (« Enregistré », « Modifié », « Lecture seule », message d'erreur).
- Dossier du projet **introuvable** sur la machine : la vue garde le comportement de 6a (Aperçu seul, pas d'explorateur).

### 5.2 Explorateur

- Commande Rust `project_list_dir(id, dir)` (`dir` relatif, `""` pour la racine) → `[{ name, path, dir }]`, déjà triés. Construite avec `ignore::WalkBuilder` limité à une profondeur : `.gitignore` du projet et des dossiers parents (jusqu'à la racine du dépôt), `.git/info/exclude`, et le `.gitignore` global ; fichiers cachés **affichés** (`.github`, `.gitignore`, `.env.example`) ; `.git` et `node_modules` toujours masqués ; liens symboliques affichés mais pas suivis (un lien vers un dossier apparaît comme un fichier non ouvrable).
- **Dossiers dépliés retenus** par projet (`localStorage`), relus au retour sur le projet. Les dossiers dépliés sont relistés à l'affichage de l'overlay (fichiers créés ou supprimés ailleurs).
- Dossier illisible : la ligne affiche « illisible » en atténué, le reste de l'arbre fonctionne.

### 5.3 Ouvrir un fichier par son nom (`Ctrl+P`)

- `Ctrl+P` dans la vue projet (focus n'importe où dans la section, éditeur compris) ouvre un champ au-dessus de l'éditeur : « Ouvrir un fichier… ».
- Résultats : les **50 meilleurs** chemins par recherche floue (`fuzzyMatch` de la palette), lettres trouvées surlignées ; à saisie vide, les fichiers **ouverts récemment** dans ce projet (10 au plus, mémorisés). `↑` `↓` pour choisir, `Entrée` ouvre, `Échap` ferme (sans masquer Quartz).
- Commande Rust `project_files(id)` → tous les chemins relatifs des fichiers, mêmes règles d'exclusion que l'explorateur, **au plus 50 000** (au-delà : liste tronquée et mention « Projet trop gros : liste partielle »). Résultat gardé en mémoire pour la séance, relancé en arrière-plan à chaque ouverture de `Ctrl+P` ; pendant le premier chargement : « Indexation… ».

### 5.4 Éditeur

- CodeMirror 6, **une instance par onglet actif** (état conservé par onglet : texte, historique d'annulation, sélection, défilement).
- Extensions : numéros de ligne, surlignage de la ligne active, `history`, `indentOnInput`, `closeBrackets`, `bracketMatching`, `highlightSelectionMatches`, recherche (`Ctrl+F`), `indentWithTab`, keymap par défaut, coloration au style Quartz (variables `--q-*`, mêmes teintes que les notes).
- **Langage selon l'extension**, chargé à la demande :

| Extensions | Paquet |
|---|---|
| `.ts .tsx .js .jsx .mjs .cjs` | `@codemirror/lang-javascript` (TSX/JSX selon le cas) |
| `.py` | `@codemirror/lang-python` |
| `.rs` | `@codemirror/lang-rust` |
| `.json` | `@codemirror/lang-json` |
| `.html .htm` | `@codemirror/lang-html` |
| `.css` | `@codemirror/lang-css` |
| `.md` | `@codemirror/lang-markdown` (déjà présent) |
| `.toml`, `.yml .yaml`, `.sh .bash .zsh` | `@codemirror/legacy-modes` (toml, yaml, shell) |
| autres | texte brut |

  *TOML, YAML et shell : mon choix* (fichiers courants dans les dépôts de l'utilisateur : `Cargo.toml`, workflows GitHub, scripts).
- **Ouverture** : commande Rust `project_read(id, path)`, même lecture que la vault (texte normalisé en `\n`, empreinte, CRLF, BOM). Fichier **non UTF-8** (binaire, image) ou **> 2 Mo** : pas d'éditeur, message « Fichier binaire ou trop gros pour l'éditeur » et bouton « Ouvrir avec l'application du système ».
- **`Ctrl+S`** : commande Rust `project_write(id, path, text, expectedHash, crlf, bom)`, même écriture que la vault ; succès → « Enregistré », le point disparaît. Rien à enregistrer → rien ne se passe.
- **Pas d'enregistrement automatique.**
- **`Échap`** : ferme d'abord ce qui est ouvert dans l'éditeur (panneau de recherche `Ctrl+F`, fenêtre `Ctrl+P`, bandeau de confirmation) ; sinon il garde le comportement de 6a (retour à la liste des projets, les onglets restent ouverts). Il ne masque jamais Quartz directement depuis la vue projet.

### 5.5 Modifications non enregistrées et fichiers modifiés ailleurs

- Le texte modifié d'un onglet (`draft`) est gardé **dans le store** et **dans `localStorage`** (par projet, avec l'empreinte du fichier lu) : il survit au masquage de l'overlay, au changement de section et au redémarrage. Au-delà de **1 Mo** de texte modifié pour un onglet, il n'est gardé qu'en mémoire.
- **Fermer un onglet modifié** : confirmation en ligne « Fermer sans enregistrer ? » avec « Fermer » et « Annuler ».
- **Revérification** des onglets ouverts du projet affiché (`project_stat(id, paths)` → empreinte de chaque fichier, ou absent) à l'**affichage de l'overlay** et à l'**activation d'un onglet** :
  - fichier inchangé : rien ;
  - fichier changé et onglet **sans modification** : rechargé sans rien demander (position de lecture conservée autant que possible) ;
  - fichier changé et onglet **modifié** : bandeau « Ce fichier a été modifié ailleurs. » avec « Garder la version du disque » (recharge, perd les modifications) et « Garder la mienne » (écrit la version de Quartz sur le disque) — mêmes mots que pour les notes ;
  - fichier **supprimé** : bandeau « Ce fichier a été supprimé ailleurs. » avec « Recréer » (si modifié) et « Fermer ».
- `Ctrl+S` sur un fichier changé ailleurs (refus `Conflict`) : même bandeau.

### 5.6 Données locales

`localStorage`, clé `quartz.project.<id>` :
```
{ tabs: [{ path, draft?: { text, baseHash, crlf, bom } }], active: path | null, expanded: string[], recent: string[] }
```
Lu à l'ouverture du projet ; une clé dont le projet n'existe plus est supprimée au retrait du projet (6a `remove`) ; un onglet dont le fichier n'existe plus s'ouvre sur le bandeau « supprimé ailleurs ».

### 5.7 Côté Rust

- Module `src-tauri/src/project_files.rs` (ou `projects/files.rs`) :
  - racine = `project_paths[id]` (erreur « Projet introuvable sur cette machine » sinon) ;
  - `resolve_in(root, rel, allow_hidden)` : la `resolve` de la vault, avec un paramètre qui autorise les éléments commençant par `.` **sauf** `.git` (toujours refusé) ;
  - lecture et écriture : les fonctions `read`/`write` de la vault, déplacées dans un module commun (`src-tauri/src/textfile.rs`) et appelées avec la bonne racine. Le fichier temporaire d'écriture garde son nom caché (`.<nom>.quartz-tmp`) et disparaît en cas d'échec ;
  - commandes : `project_list_dir`, `project_files`, `project_read`, `project_write`, `project_stat`, `project_open_file` (application du système) ; lectures lourdes hors du fil principal.
- Nouvelle dépendance : `ignore`.

## 6. Tests

- Rust : `resolve_in` (fichiers cachés autorisés, `.git` refusé, `..` et liens symboliques sortants refusés) ; `list_dir` (tri, `.gitignore` d'un dossier parent, `node_modules`, `.git`, fichiers cachés affichés) ; `files` (limite, exclusions) ; lecture/écriture (non-régression de la vault, conflit, CRLF/BOM conservés, fichier > 2 Mo refusé à la lecture).
- TS : choix du langage par extension ; noms d'onglets ambigus ; store des onglets (ouvrir, activer, fermer avec ou sans modifications, brouillon persistant et relu, revérification : rechargement silencieux, bandeau de conflit, fichier supprimé) ; `Ctrl+P` (filtre, récents, Entrée, Échap sans masquer Quartz) ; explorateur (dépliage, dossiers retenus).
- À la main : parcours d'un gros dépôt, ouverture de fichiers de chaque langage, retouche + `Ctrl+S`, modification du même fichier dans un autre éditeur pendant qu'il est ouvert (avec et sans retouche), redémarrage avec une modification non enregistrée.

## 7. Laissé à l'implémenteur

- Découpage exact des composants et du store (un store par projet ou un store unique indexé par id).
- Teintes exactes de la coloration, dans l'esprit des notes.
- Icônes de fichiers (une icône générique suffit ; variante par type facultative).
- Libellés exacts des messages d'erreur.
