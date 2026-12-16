# Quartz — Design

> Date : 2026-12-11 · Statut : brouillon, en attente de validation
> Dépôt : `Flowz5/quartz`

## 1. Intention

Aujourd'hui, le travail quotidien est éclaté entre plusieurs outils : **Obsidian** (notes), **Google Agenda** (agenda et tâches), **GitHub + Obsidian** (projets), un navigateur pour la doc et l'ENT.

Quartz ne remplace aucun de ces outils. C'est **un seul endroit, toujours à un raccourci de distance**, qui s'y branche directement : on ouvre l'overlay, on retrouve ou on fait ce qu'il faut (lire une note, ajouter un événement, ouvrir un fichier de projet, chercher une doc, faire un calcul), puis on le referme.

Quartz fait partie de la série de projets « pierres » (Topaze, Onyx).

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- Overlay **instantané**, ouvert et fermé par un raccourci global.
- **Palette de commandes** au cœur de l'appli : tout se trouve et se déclenche au clavier.
- Notes : **éditeur Markdown léger** branché directement sur la vault Obsidian.
- Agenda : **vue mois et semaine Google Agenda + Google Tasks**, avec ajout et modification.
- Projets : explorateur de fichiers, **éditeur de code léger**, vue Git/GitHub, notes liées ; import d'un dossier existant ou création complète.
- Navigateur intégré léger : doc, ENT, recherches rapides, **résultats de recherche au style Quartz**.
- Onglet **Paramètres** (raccourci, chemins, comptes…).
- **Linux (toutes distros, X11 et Wayland) et Windows.**
- Application **légère, rapide et simple à coder**.

### Non-objectifs
- Remplacer Obsidian : pas de graphe, de plugins, de canvas ni d'aperçu riche des images.
- Être un IDE : pas d'autocomplétion, de diagnostics, de LSP, de terminal ni de debugger.
- Être un vrai navigateur : pas d'extensions, pas d'onglets multiples complexes.
- Importer l'emploi du temps de cours depuis l'ENT.
- macOS : pas visé pour l'instant, même si Tauri le permet.

### Anti-objectifs (ce qui serait un échec même si « ça marche »)
- Un overlay lent à apparaître ou qui rame : la vitesse prime sur les fonctionnalités.
- Quartz qui **abîme la vault** : écrasement d'une note modifiée dans Obsidian, conflit silencieux, fichiers parasites.
- Une appli qui ressemble à un assemblage d'outils hétérogènes : l'ensemble doit avoir **un seul style, celui de Quartz**.
- Des **emojis dans l'interface** : uniquement des icônes.

## 3. Contraintes

- **Stack imposée** : Tauri 2 + React + TypeScript + Vite.
- **Wayland** : une application ne peut pas capturer elle-même un raccourci global.
- **Google** : la connexion OAuth est refusée dans une webview intégrée ; l'accès Agenda et Tasks demande des scopes « sensibles ».
- **Les chemins** (vault, dossiers de projets) diffèrent d'une machine à l'autre.
- **Workflow Git** : branches `main` et `develop`, travail sur des branches `feature/*`, pas de push sur `main` ou `develop` sans validation, pas d'attribution Claude dans les commits.

## 4. Approches considérées

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Framework desktop | Tauri 2 · Electron | **Tauri 2** | Environ 10 Mo contre plus de 100 Mo, faible RAM, démarrage instantané ; l'interface reste en React/TS, connu. |
| Stockage et synchro | Local SQLite · Firebase | **Firebase**, mais rôle réduit (voir §5.10) | Synchro entre machines voulue. Les données métier vivent déjà dans la vault, Google et GitHub : Firestore ne garde que les paramètres et la liste des projets. |
| Forme de l'overlay | A. Palette compacte qui s'agrandit · B. Grand panneau + colonne d'icônes · C. Grand panneau + onglets en haut | **B** | Le plus d'espace pour l'explorateur et l'éditeur de projet ; navigation constante. |
| Raccourci sous Wayland | Workspace spécial Hyprland · commande `quartz --toggle` | **`--toggle`** | Marche sur tout compositeur, Quartz garde le contrôle (Échap, masquage au clic ailleurs). |
| Éditeur | CodeMirror 6 · Monaco | **CodeMirror 6** | Léger, couvre le besoin, sert aussi pour le Markdown. Monaco est trop lourd. |

## 5. Design

### 5.1 Fenêtre overlay

- Quartz **reste lancé en arrière-plan**, fenêtre cachée, avec une icône dans la barre système (afficher, paramètres, quitter). Démarrage automatique avec la session : option dans les paramètres, activée par défaut.
- **Une seule instance** (`tauri-plugin-single-instance`). Lancer `quartz --toggle` alors qu'une instance tourne affiche ou masque la fenêtre de cette instance.
- Fenêtre **sans décorations**, centrée, toujours au premier plan, **absente de la barre des tâches**, coins arrondis, fond quartz fumé légèrement translucide.
- Taille par défaut : **environ 70 % × 75 % de l'écran**, bornée entre 900×600 et 1400×900.
- **Masquée** par `Échap` (quand aucun champ n'a besoin de l'Échap), par le raccourci, ou par la **perte du focus**.
- À l'ouverture : **dernière section affichée**, curseur **dans la barre de palette**.
- Fond flouté : `window-vibrancy` (Acrylic/Mica) sous Windows ; sous Linux, c'est le compositeur qui gère (exemple de règles Hyprland fourni dans la doc : flottant, centré, `dimaround`, blur).

### 5.2 Raccourci global

- Par défaut : **`Ctrl + Super + Espace`** (Ctrl gauche ou droit indifféremment : les API ne distinguent pas les deux).
- **Windows et X11** : enregistré par Quartz via `tauri-plugin-global-shortcut`. Sous Windows, `Win+Ctrl+Espace` est réservé par le système : le défaut y est **`Ctrl + Alt + Espace`**.
- **Wayland** : Quartz détecte la session et affiche dans les paramètres une aide prête à copier (Hyprland : `bind = CTRL SUPER, SPACE, exec, quartz --toggle` ; instructions GNOME et KDE). Le portail XDG *GlobalShortcuts* viendra plus tard.
- **Configurable dans Paramètres** (capture de la combinaison au clavier). Réglage **par machine**.

### 5.3 Disposition et style

```
┌──────┬──────────────────────────────────────────────┐
│ [⌕]  │  ⌕ Rechercher ou taper une commande…  Ctrl K │
│ [N]  ├──────────────────────────────────────────────┤
│ [A]  │                                              │
│ [P]  │              contenu de la section           │
│ [W]  │                                              │
│      │                                              │
│ [⚙]  │                                              │
└──────┴──────────────────────────────────────────────┘
```

- **Colonne d'icônes à gauche** : Accueil/palette, Notes, Agenda, Projets, Navigateur ; Paramètres en bas.
- **Barre de palette en haut**, toujours visible (`Ctrl+K` pour y revenir).
- **Icônes Lucide (`lucide-react`) uniquement : aucun emoji nulle part.**
- Maquettes de référence : `.superpowers/brainstorm/*/content/layout-v2.html` (dossier local non versionné).

**Palette « Quartz »**, thème sombre :

| Rôle | Hex |
|---|---|
| Fond | `#16151A` |
| Surface | `#1F1D24` |
| Surface surélevée | `#2A2731` |
| Bordures | `#3A3642` |
| Texte | `#ECE9F1` |
| Texte secondaire | `#A39FAD` |
| Accent global (quartz bleu) | `#8AB8E0` |

Une **variété de quartz par section** : Notes = citrine `#E8B75A` · Agenda = améthyste `#A98BE0` · Projets = quartz rose `#E8A3B8` · Navigateur = prasiolite `#8FCBA6` · réserve = quartz rutile `#D9925E`. Ces couleurs servent par petites touches (icône active, indicateurs, bordures), jamais en fond plein ; les fonds teintés sont à environ 12–15 % d'opacité.

Interface **en français**. Thème clair : plus tard.

### 5.4 Palette de commandes

- **Registre de commandes** : chaque section (Notes, Agenda, Projets, Navigateur, Paramètres, Calcul) déclare des *fournisseurs* de résultats et d'actions. Ajouter une fonctionnalité, c'est ajouter un fournisseur, sans toucher au cœur.
- Sans préfixe : recherche **floue** dans tout, résultats **groupés par type**. **Préfixes** optionnels :

| Préfixe | Effet | Exemple |
|---|---|---|
| `n` | notes | `n echo` |
| `n+` | ajout rapide à `Inbox.md` | `n+ penser à X` |
| `f` | fichiers des projets | `f chapters` |
| `p` | projets (ouvrir, importer, créer) | `p echo` |
| `e` | nouvel événement ou tâche en langage naturel | `e maths demain 14h-16h salle B12` |
| `?` | recherche web | `? useEffect cleanup` |
| `=` | calcul (détecté aussi sans préfixe) | `12*4.5+3`, `5 km en miles` |

- **Événement en langage naturel** : analyse des dates en français (`chrono-node`, locale fr) avec un **aperçu avant validation** ; un mot-clé (`tâche …`) crée une tâche Google Tasks au lieu d'un événement.
- **Calcul** : résultat en direct, `Entrée` le copie.
- Classement : pertinence, puis **récence et fréquence** d'usage.
- **Tout au clavier** : `↑ ↓`, `Entrée` (action principale), `Tab` (actions secondaires : ouvrir dans le navigateur système, copier le chemin…), `Échap`.

### 5.5 Notes

- Arborescence de la **vault** à gauche, éditeur **CodeMirror 6** à droite.
- Markdown **mis en forme en direct** (titres, gras, listes, code), sans aperçu séparé.
- **Liens `[[...]]` cliquables** vers d'autres notes ; images affichées comme liens.
- **Enregistrement automatique** (debounce court) dans le fichier `.md` lui-même : aucun format propre à Quartz, aucun fichier parasite dans la vault.
- **Surveillance des fichiers** : si Obsidian ou une synchro modifie une note ouverte et que Quartz n'a pas de modification en attente, Quartz recharge. S'il y a conflit, Quartz **n'écrase jamais** : il propose de garder la version disque ou la sienne.
- Créer, renommer et supprimer des notes et des dossiers (suppression vers la corbeille système).
- Le **chemin de la vault** est réglé dans les paramètres, **par machine**. La synchro de la vault reste celle déjà en place (Obsidian Sync, git, Syncthing…) : Quartz n'y touche pas.

### 5.6 Agenda

- Source : **Google Agenda (tous les agendas de l'utilisateur) + Google Tasks**.
- **Vue mois par défaut**, bascule vers la **vue semaine** (créneaux horaires).
- Couleurs des agendas **réharmonisées** avec la palette Quartz ; chaque agenda peut être affiché ou masqué.
- Aujourd'hui mis en avant (améthyste). Tâches **cochables**, barrées une fois faites.
- **Clic sur un jour ou un créneau** : création d'un événement ou d'une tâche. **Clic sur un élément** : détail, modification, suppression. Tout part vers Google.
- Cache local pour un affichage instantané, puis rafraîchissement en arrière-plan.
- Pas d'emploi du temps de cours, pas d'ENT.

### 5.7 Projets

**Un projet** = un dossier local + éventuellement un dépôt GitHub + éventuellement un dossier de notes dans la vault.

- **Liste des projets** synchronisée (nom, dépôt GitHub, dossier de vault). Le **chemin local** est enregistré **par machine** ; s'il manque sur une machine, Quartz propose de cloner le dépôt ou de désigner le dossier.
- **Importer** : choisir un dossier. Quartz détecte le dépôt Git, déduit le dépôt GitHub depuis `origin` et propose un dossier de notes.
- **Créer de zéro** (formulaire : nom, description, public ou privé) :
  1. création du dossier dans le dossier de projets par défaut (réglable) ;
  2. `git init -b main`, `README.md`, `.gitignore`, premier commit ;
  3. création du dépôt GitHub via l'API, puis ajout de `origin` ;
  4. push de `main`, création et push de `develop`, bascule sur `develop` ;
  5. création du dossier du projet dans la vault.

  Chaque étape est affichée ; en cas d'échec, Quartz s'arrête et dit où.
- **Vue projet** :
  - **Explorateur de fichiers** à gauche (respecte `.gitignore`, masque `node_modules`, `.git`, etc.) ;
  - sous-onglets : **Aperçu**, **Notes**, puis un sous-onglet par fichier ouvert ;
  - **Aperçu** : branche courante et avance ou retard, liste des branches, **pull requests** ouvertes (état des checks), derniers commits, notes liées ;
  - **Notes liées** : les notes du dossier de vault associé, ouvertes dans l'éditeur Markdown.
- **Éditeur de code léger** (CodeMirror 6) : coloration syntaxique (TS/JS, Python, Rust, Markdown, JSON, HTML/CSS au minimum), indentation automatique, fermeture automatique de `" ' ( [ {`, numéros de ligne, `Ctrl+S`. **Rien de plus.**
- Opérations Git : **la commande `git` du système** (elle utilise les identifiants déjà configurés). GitHub : API REST.
- Pas d'actions Git en écriture dans la vue projet pour l'instant (pas de commit ni de merge depuis Quartz), sauf pendant la création de projet.

### 5.8 Navigateur

- **Webview intégrée** dans la zone de contenu ; barre d'adresse, précédent, suivant et recharger au style Quartz.
- **Recherche** : un texte qui n'est pas une adresse ouvre la page de résultats **DuckDuckGo** dans le navigateur intégré. *(Révisé le 2026-12-16 : une API de recherche (Brave) avec résultats au style Quartz était prévue, abandonnée car payante.)*
- **Favoris** (ENT, docs fréquentes), accessibles aussi depuis la palette.
- **Sessions conservées** d'un lancement à l'autre (cookies persistants).
- **CSS injecté par site**, en option (par exemple un thème sombre pour l'ENT) : réglage avancé.
- Un **raccourci** ouvre la page courante dans le navigateur système.

### 5.9 Paramètres

| Groupe | Réglages | Portée |
|---|---|---|
| Général | raccourci global, démarrage auto, masquage au clic ailleurs, aide Wayland | machine |
| Chemins | vault, dossier de projets par défaut | machine |
| Comptes | Google (connexion, agendas affichés), GitHub (connexion), clé API de recherche, déconnexion | compte |
| Apparence | variante de couleurs (plus tard : thème clair) | compte |
| Navigateur | favoris, CSS par site | compte |
| Projets | chemins locaux des projets | machine |

« Compte » = synchronisé via Firestore. « Machine » = stocké localement (`tauri-plugin-store`).

### 5.10 Comptes, données et sécurité

- **Firebase Authentication** : connexion **Google** ou **email + mot de passe**.
- **Connexion Google** : flux OAuth dans le **navigateur système** avec **redirection sur une boucle locale** (`http://127.0.0.1:<port>`) et **PKCE**, via un client OAuth « Application de bureau ». Les scopes demandés sont : profil, `calendar.events`, `calendar.readonly` (liste des agendas) et `tasks`. Le jeton d'identité est passé à Firebase (`signInWithCredential`) ; le **refresh token Google** est gardé pour appeler les API Agenda et Tasks.
- Un compte créé par **email** n'a pas accès à l'Agenda tant qu'il n'a pas **lié un compte Google** (bouton dans Paramètres).
- **GitHub** : OAuth App en **device flow** (code à saisir sur github.com, pas de secret embarqué).
- **Secrets** (refresh tokens Google et GitHub, clé API de recherche) : dans le **trousseau du système** (Secret Service / Windows Credential Manager), jamais dans Firestore ni en clair.
- **Firestore** (cache hors ligne activé) :
  ```
  users/{uid}/settings           ← réglages « compte »
  users/{uid}/projects/{id}      ← nom, repo GitHub, dossier vault
  ```
  Les règles de sécurité limitent chaque utilisateur à `users/{uid}/**`.
- **Projet Google Cloud / Firebase dédié `quartz`**. L'écran de consentement OAuth est en statut **« En production » non vérifié** (avertissement à la connexion, mais les refresh tokens n'expirent pas au bout de 7 jours comme en mode test). C'est suffisant pour un usage personnel.

## 6. Points d'attention et risques

| Risque | Mesure |
|---|---|
| Webview intégrée au panneau : la multi-webview de Tauri 2 est derrière le feature `unstable` | **Spike en début de chantier navigateur** ; repli possible : une `WebviewWindow` enfant positionnée sur la zone de contenu. |
| WebKitGTK (Linux) : écran blanc possible avec NVIDIA | Variable `WEBKIT_DISABLE_DMABUF_RENDERER=1` documentée, et appliquée automatiquement si nécessaire. |
| Masquage au clic ailleurs : comportement de focus variable selon les compositeurs | Option désactivable dans les paramètres. |
| Indexation de gros projets pour la recherche de fichiers | Indexation côté Rust (crate `ignore`), en arrière-plan, mise à jour par surveillance des fichiers. |
| Quotas API (Google) | Cache et debounce ; message clair si la clé manque ou si le quota est atteint. |

## 7. Laissé à l'implémenteur

- Bibliothèques de détail : état (Zustand recommandé), style (Tailwind avec variables CSS de la palette), recherche floue (fuse.js ou équivalent), calcul (`mathjs` ou plus léger), rendu des vues calendrier.
- Organisation des dossiers du code, découpage Rust / TS (principe : **le maximum en TS**, Rust uniquement pour le système : fichiers, raccourcis, git, trousseau, OAuth en boucle locale).
- Animations, tailles et espacements exacts, dans l'esprit des maquettes.
- Tests : logique pure (analyse de commandes, dates, calcul, fusion de conflits) testée unitairement ; le reste, à la main.

## 8. Découpage proposé

Chaque étape a son plan d'implémentation détaillé dans `docs/etape-N-*.md`. Étape 1 : [`etape-1-socle.md`](etape-1-socle.md). Étape 2a : [`etape-2a-parametres.md`](etape-2a-parametres.md). Étape 2b : [`etape-2b-comptes.md`](etape-2b-comptes.md). Étape 3 : [`etape-3-palette.md`](etape-3-palette.md) (design : [`palette.md`](palette.md)). Étape 4 : [`etape-4-notes.md`](etape-4-notes.md) (design : [`notes.md`](notes.md)). Étape 5a : [`etape-5a-agenda.md`](etape-5a-agenda.md) (design : [`agenda.md`](agenda.md)). Étape 5b : [`etape-5b-agenda.md`](etape-5b-agenda.md) (design : [`agenda-ecriture.md`](agenda-ecriture.md)). Étape 6a : [`etape-6a-projets.md`](etape-6a-projets.md) (design : [`projets.md`](projets.md)).

1. **Socle** : projet Tauri, fenêtre overlay, raccourci et `--toggle`, single instance, barre système, disposition B, palette vide, design system.
2. **Comptes et paramètres**, en deux temps :
   - **2a. Paramètres locaux** ([`etape-2a-parametres.md`](etape-2a-parametres.md)) : onglet Paramètres, réglages machine, raccourci configurable, démarrage automatique, aide Wayland, écran actif sous Hyprland.
   - **2b. Comptes** ([`etape-2b-comptes.md`](etape-2b-comptes.md), configuration : [`comptes.md`](comptes.md)) : Firebase Auth (email + Google en boucle locale), trousseau, synchro Firestore, réglages « compte » (couleur d'accent). La connexion GitHub passe à l'étape 6, la clé de recherche, les favoris et le CSS par site à l'étape 7, le choix des agendas affichés à l'étape 5.
3. **Palette** : registre de commandes, recherche floue, calcul.
4. **Notes** : vault, CodeMirror Markdown, surveillance des fichiers, note rapide.
5. **Agenda** : agendas affichés, Google Agenda et Tasks, vues mois et semaine, création, événement en langage naturel.
6. **Projets**, en quatre temps :
   - **6a. Connexion GitHub, ajout, liste** ([`etape-6a-projets.md`](etape-6a-projets.md), design : [`projets.md`](projets.md)) : connexion par code, ajout depuis la liste des dépôts GitHub (clone retrouvé ou cloné) ou depuis un dossier, liste synchronisée avec chemin par machine.
   - **6b. Explorateur et éditeur de code** ([`etape-6b-projets.md`](etape-6b-projets.md), design : [`projets-editeur.md`](projets-editeur.md)) : explorateur qui respecte `.gitignore`, onglets, éditeur CodeMirror (coloration chargée à la demande), `Ctrl+S` avec contrôle des conflits, brouillons gardés, `Ctrl+P`.
   - **6c. Aperçu Git/GitHub et notes liées** ([`etape-6c-projets.md`](etape-6c-projets.md), design : [`projets-git.md`](projets-git.md)) : branche, avance et retard (`git fetch` espacé de 5 min), pull requests et leurs vérifications, branches, derniers commits, état Git des fichiers dans l'explorateur, onglet Notes (notes du dossier du projet, ouvertes dans la section Notes).
   - **6d. Création de zéro** ([`etape-6d-projets.md`](etape-6d-projets.md), design : [`projets-creation.md`](projets-creation.md)) : formulaire (nom, description, visibilité, modèle de `.gitignore`, dossier de notes), six étapes affichées (dossier, Git local, dépôt GitHub, `main` et `develop` poussées, notes, liste), arrêt sur l'étape fautive et « Réessayer ».
7. **Navigateur** ([`navigateur.md`](navigateur.md)) : découpée en **7a** page intégrée, navigation, sessions ([`etape-7a-navigateur.md`](etape-7a-navigateur.md)) ; **7b** historique fidèle à la page ([`etape-7b-historique.md`](etape-7b-historique.md) ; recherche Brave abandonnée : payante ; la recherche reste DuckDuckGo) ; **7c** favoris + palette ([`etape-7c-favoris.md`](etape-7c-favoris.md)) ; **7d** CSS par site. Page intégrée sous Linux seulement ; Windows ouvre le navigateur système.
8. **Finitions et packaging** : découpée en **8a Distribution** ([`distribution.md`](distribution.md), plan [`etape-8a-distribution.md`](etape-8a-distribution.md) ; installation : [`installation.md`](installation.md), publication : [`publier.md`](publier.md)) : paquets `.deb`, `.rpm`, `.AppImage`, `.exe`, `.msi` et AUR construits par GitHub Actions, mises à jour intégrées ; puis **8b Finitions** (petits défauts reportés).
