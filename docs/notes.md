# Étape 4 — Notes : design

> Date : 2026-12-14 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.5 (et §5.4 pour les préfixes `n` et `n+`). Ce document la précise pour l'étape 4.

## 1. Intention

Obsidian reste l'outil principal. Quartz doit permettre d'**ouvrir, lire et retoucher une note en quelques secondes**, sans quitter l'overlay, et de **noter une idée au vol** depuis la palette. Le tout en écrivant directement dans les fichiers `.md` de la vault, sans format propre à Quartz et **sans jamais abîmer la vault**.

La vault de l'utilisateur est sur un **volume amovible** (`/run/media/…/Obsidian/Class`), probablement en FAT/exFAT : elle peut être absente, et les dates de modification y sont peu précises.

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- Section **Notes** : arborescence de la vault à gauche, éditeur CodeMirror 6 à droite.
- Markdown en **source mise en forme** : symboles visibles mais atténués, texte stylé.
- **Liens `[[...]]`** colorés et ouvrables ; lien vers une note absente → proposition de la créer.
- **Enregistrement automatique** dans le `.md`, écriture **sûre** (jamais de fichier à moitié écrit).
- **Surveillance des fichiers** : rechargement si rien n'est en attente, bandeau de **conflit** sinon ; Quartz n'écrase jamais.
- **Créer** notes et dossiers ; **supprimer** vers la corbeille du système.
- Palette : `n` cherche les notes **par titre**, `n+ texte` ajoute une ligne à `Inbox.md`.
- Vault **absente** : message clair, aucune écriture.

### Non-objectifs
- **Renommer ou déplacer** une note ou un dossier (Obsidian met à jour les liens, Quartz ne le ferait pas : on renomme dans Obsidian). *Choix de l'utilisateur.*
- **Recherche dans le contenu** des notes (seulement les titres à cette étape). *Choix de l'utilisateur.*
- Aperçu en direct à la Obsidian (symboles cachés hors de la ligne courante). *Choix de l'utilisateur : source mise en forme.*
- Aperçu des images, rétroliens, tags, graphe, modèles, notes quotidiennes, plusieurs notes ouvertes en onglets.
- Lecture de la configuration d'Obsidian (`.obsidian/`) : dossier des pièces jointes, préférences de liens…

### Anti-objectifs (échec même si « ça marche »)
- **Une note abîmée** : écrasement d'une modification faite dans Obsidian, fichier tronqué, fins de ligne ou encodage changés sans qu'on ait rien touché.
- **Des fichiers parasites dans la vault** (fichiers temporaires laissés, métadonnées Quartz).
- **Une écriture hors de la vault**, ou dans un dossier vide de point de montage quand la clé est débranchée.
- Une frappe qui rame dans l'éditeur, ou une ouverture de note qui se voit.

## 3. Contraintes

- Stack existante : Tauri 2, React 19, Zustand, Tailwind 4 (`--q-*`), Vitest ; Rust : `tauri-plugin-store`, `sha2` déjà présent. Icônes `lucide-react`, **aucun emoji**, interface en français.
- **Principe du projet** : le maximum en TypeScript, Rust pour le système (ici : fichiers, surveillance, corbeille).
- Couleur de la section Notes : **citrine `#E8B75A`**, par petites touches.
- Volume amovible : la vault peut disparaître et réapparaître pendant que Quartz tourne ; dates de modification peu fiables (FAT : 2 s de précision).
- La palette de l'étape 3 est le point d'entrée : nouveaux fournisseurs, pas de changement du cœur.

## 4. Approches considérées

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Rendu du Markdown | A. Source mise en forme · B. Aperçu en direct (symboles cachés hors de la ligne courante) | **A** (utilisateur) | Simple et solide, curseur stable, une fraction du code de B. B reste possible plus tard par-dessus. |
| Renommage | 1. Pas de renommage · 2. Renommer et réécrire les liens · 3. Renommer sans toucher aux liens | **1** (utilisateur) | Zéro risque pour la vault ; Obsidian le fait déjà bien. La 2 réécrirait d'autres notes, la 3 casserait des liens en silence. |
| Recherche `n` | Titres seulement · Titres et contenu | **Titres** (utilisateur) | Instantané, réutilise le classement de l'étape 3 ; le contenu demanderait un index et un premier passage lent sur clé USB. Ajoutable plus tard comme fournisseur. |
| Accès aux fichiers | Rust gère la vault (commandes dédiées + surveillance) · plugin `fs` de Tauri depuis le front | **Rust** (proposé, accepté) | Le plugin n'a ni écriture atomique ni corbeille, la vérification « pas modifié depuis la lecture » y serait en deux temps (fenêtre de course), et ses autorisations visent des dossiers fixes alors que la vault se règle à chaud. |

## 5. Design

### 5.1 Section Notes

```
┌──────────────────────────┬─────────────────────────────────────────┐
│ VAULT · Class      [+][⊞]│ Cours / Maths / Intégrales     Enregistré│
│ ▾ Cours                  ├─────────────────────────────────────────┤
│   ▾ Maths                │ ## Intégrales                           │
│   ▌ Intégrales           │ Voir [[Primitives]] et **IPP**.         │
│     Primitives           │ - [ ] exercices 3 à 7                   │
│ ▸ Projets                │                                         │
│   Inbox                  │                                         │
└──────────────────────────┴─────────────────────────────────────────┘
```

- **Arborescence** (environ 260 px) : dossiers repliables puis notes, triés par nom (ordre naturel, insensible à la casse et aux accents). Seuls les **dossiers et les `.md`** apparaissent ; `.obsidian`, `.trash` et tout ce qui commence par un point sont masqués. L'extension `.md` n'est pas affichée. La note ouverte est surlignée (citrine à environ 12 %).
- En tête : nom de la vault, boutons **Nouvelle note** et **Nouveau dossier** (dans le dossier sélectionné, sinon à la racine). Le nom se saisit **dans l'arborescence même** (champ en place, `Entrée` valide, `Échap` annule). Un nom déjà pris ou invalide (`/`, `\`, `:` et les caractères interdits sous Windows) est refusé avec un message court.
- **Supprimer** (la note ouverte, ou un dossier qui la contient, est alors fermée) : clic droit ou bouton au survol → confirmation en place (« Supprimer Intégrales ? » / pour un dossier non vide : « Supprimer Maths et ses 12 notes ? ») → **corbeille du système**.
- **En-tête de l'éditeur** : chemin de la note (dossiers / nom) et état : « Modifié », « Enregistré », ou l'erreur.
- **Dernière note ouverte** mémorisée par machine et rouverte en revenant sur Notes. Sans note ouverte : un état vide qui invite à choisir une note ou à en créer une.

### 5.2 Éditeur

- **CodeMirror 6** + `@codemirror/lang-markdown`, thème aux couleurs Quartz : titres plus grands et en gras, **gras**, *italique*, `code` en chasse fixe, citations, listes, cases `- [ ]`/`- [x]`, blocs de code avec fond léger. Les **symboles Markdown** (`#`, `**`, `` ` ``, `>`, `[[`, `]]`) restent visibles, en `--q-text-2` atténué.
- **Liens `[[cible]]`**, `[[cible|alias]]`, `[[cible#titre]]`, et pièces jointes `![[image.png]]` : colorés en citrine, soulignés au survol. **`Ctrl+clic`** (ou `Ctrl+Entrée` avec le curseur dedans) ouvre :
  - une note : résolue comme Obsidian, par **nom de fichier sans tenir compte de la casse**, en préférant le même dossier, puis le chemin le plus court ; la partie `#titre` est ignorée (la note s'ouvre en haut) ;
  - une note absente : proposition « Créer *cible* ? » (à la racine, ou au chemin indiqué si la cible contient un `/`, en créant les dossiers manquants) ;
  - une pièce jointe (fichier non `.md`) : ouverte avec l'application du système.
- Le reste : numéros de ligne **non** affichés (c'est de la prose), retour à la ligne automatique, historique d'annulation par note, `Ctrl+S` enregistre tout de suite, `Ctrl+F` recherche dans la note (panneau CodeMirror).
- `Échap` dans l'éditeur garde le comportement du shell : saisie de la palette vide → Quartz se **masque, après enregistrement**.

### 5.3 Enregistrement et conflits

- **Automatique** : environ 500 ms après la dernière frappe, et **immédiatement** quand on change de note, qu'on quitte la section, qu'on masque ou qu'on quitte Quartz.
- **Quitter** (palette ou menu de l'icône système) enregistre d'abord : le menu de l'icône demande au front d'enregistrer puis de quitter, avec une sortie forcée au bout de 2 s si le front ne répond pas. *(Choix de Claude.)*
- **Jeton de version** : à la lecture, Rust renvoie le contenu et l'**empreinte SHA-256** des octets lus. Chaque enregistrement envoie l'empreinte attendue ; Rust relit le fichier, et **refuse** si elle ne correspond plus (conflit), sinon écrit et renvoie la nouvelle empreinte. Pas de dépendance aux dates de modification.
- **Écriture sûre** : écriture dans un fichier temporaire caché **dans le même dossier**, `fsync`, puis remplacement atomique de l'original. En cas d'échec, le temporaire est supprimé : aucun fichier parasite.
- **Fidélité au fichier** : les **fins de ligne** (CRLF ou LF, détectées à la lecture) et un éventuel **BOM** UTF-8 sont rendus tels quels à l'écriture. Un fichier qui n'est pas de l'UTF-8 valide s'ouvre **en lecture seule** avec un message.
- **Changement sur le disque** (signalé par la surveillance) pour la note ouverte :
  - Quartz n'a **rien en attente** → rechargement silencieux, curseur gardé au plus près ;
  - Quartz a **des modifications en attente** → **bandeau de conflit** : « Cette note a été modifiée ailleurs. » avec **Garder la version du disque** / **Garder la mienne** (la sienne écrase alors, avec la nouvelle empreinte du disque). L'enregistrement automatique est suspendu tant que le bandeau est affiché.
  - Les événements causés par les propres écritures de Quartz sont reconnus (même empreinte) et ignorés.
- **Note supprimée** sur le disque alors qu'elle est ouverte : bandeau « Cette note a été supprimée ailleurs. » avec **Recréer** / **Fermer**.

### 5.4 Côté Rust : la vault

- Toutes les commandes prennent des **chemins relatifs à la vault** (séparateur `/`). Rust **refuse** un chemin absolu, un `..`, ou un chemin qui, une fois résolu, sort de la vault (liens symboliques compris).
- **Vault absente ou non montée** : la racine doit exister, être un dossier **et contenir `.obsidian`** (toute vault Obsidian en a un). C'est ce qui empêche d'écrire dans un point de montage vide quand la clé est débranchée. Sinon, toutes les commandes renvoient l'erreur `vault-missing` et aucune ne crée quoi que ce soit. La section affiche « Vault introuvable » avec le chemin et un bouton « Réessayer » ; l'état est revérifié à chaque affichage de l'overlay. *(Choix de Claude.)*
- **Liste** : une commande renvoie la liste des dossiers et des `.md` (chemins relatifs), en ignorant les entrées cachées. Sert à l'arborescence et à la palette.
- **Surveillance** : surveillance récursive de la vault avec regroupement des événements (environ 200 ms) ; le front reçoit un événement « la vault a changé » avec les chemins concernés, relit la liste, et traite la note ouverte (§5.3). La surveillance est relancée quand le chemin de la vault change dans les Paramètres, et quand la vault réapparaît.
- **Corbeille** : suppression via la corbeille du système (Linux : spécification freedesktop, y compris sur un volume amovible ; Windows : Corbeille). Si la corbeille est indisponible, la suppression **échoue** avec un message ; jamais de suppression définitive de repli.

### 5.5 Palette

- Fournisseur **Notes** (groupe « Notes », préfixe **`n`**) : une ligne par note, **titre = nom du fichier sans `.md`**, sous-titre = dossier ; icône `FileText` citrine. Recherche par titre avec le classement de l'étape 3 (les dossiers servent de mots-clés). Sans préfixe, les notes apparaissent aussi dans la recherche globale. Action principale **Ouvrir** (section Notes, note ouverte) ; secondaire **Copier le chemin** (absolu).
- **`n+ texte`** (préfixe `n+`) : une seule ligne « Ajouter à Inbox : *texte* ». `Entrée` ajoute `- texte` à la fin de **`Inbox.md` à la racine** (créé s'il n'existe pas ; un saut de ligne est ajouté avant si le fichier ne se termine pas par un). Même écriture sûre côté Rust. La saisie est vidée et la confirmation « Ajouté à Inbox » s'affiche brièvement, **visible même sur une section** (l'indication de la palette devient globale au shell).
- **Action** « Nouvelle note » : ouvre Notes et lance la création à la racine.
- Vault absente ou non définie : aucun résultat Notes ; `n+` affiche une ligne « Vault introuvable » sans action.

### 5.6 Tests

- **Rust** : validation des chemins (absolu, `..`, sortie par lien symbolique), refus si la vault est absente, liste (fichiers cachés ignorés), écriture avec empreinte (succès, conflit, fichier supprimé entre-temps), pas de temporaire laissé après un échec, fins de ligne et BOM conservés, ajout à `Inbox.md` (création, saut de ligne manquant).
- **Front, unitaires** : résolution des liens (casse, même dossier, plus court chemin, alias et `#titre`), analyse des `[[...]]` dans le texte, tri naturel de l'arborescence, validation des noms, fournisseurs `n` et `n+`.
- **Front, composants** : enregistrement différé puis immédiat au changement de note, bandeau de conflit et ses deux choix, rechargement silencieux sans modification en attente, vault introuvable.
- **À la main** : avec la clé branchée puis débranchée en cours de route, modification simultanée dans Obsidian, suppression vers la corbeille sur la clé, vitesse de frappe sur une longue note.

## 6. Laissé à l'implémenteur

- Bibliothèques Rust exactes (surveillance : `notify` + regroupement ; corbeille : crate `trash` ou équivalent maintenu), et découpage du module `vault`.
- Implémentation des décorations CodeMirror (atténuation des symboles, liens), thème, tailles des titres.
- Ordre exact de reprise du curseur au rechargement, délai précis de l'enregistrement différé (autour de 500 ms).
- Mots-clés et icônes des nouvelles commandes de la palette.
- Forme de l'indication globale du shell (« Ajouté à Inbox »), dans l'esprit de celle de la palette.
