# Étape 3 — Palette : design

> Date : 2026-12-14 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.4. Ce document la précise pour l'étape 3.

## 1. Intention

La barre en haut de l'overlay devient **le cœur de Quartz** : on tape, on retrouve et on déclenche tout au clavier, puis on referme. Aujourd'hui, `PaletteBar` n'est qu'un champ relié à `query` dans `shell-store` : rien ne s'affiche quand on tape.

L'étape 3 pose les **fondations** : le registre où chaque section déclare ses résultats, le classement, l'affichage et la navigation au clavier, l'historique d'usage, et un premier vrai fournisseur, le **calcul**. Les fournisseurs Notes (`n`, `n+`), Agenda (`e`), Projets (`f`, `p`) et Web (`?`) arrivent aux étapes 4 à 7 et se branchent sur ce registre sans toucher au cœur.

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- Résultats **dans la zone de contenu** dès que la saisie n'est pas vide ; la section revient intacte quand on la vide.
- Résultats **groupés par type**, classés par pertinence puis par **récence et fréquence** d'usage.
- **Tout au clavier** : `↑ ↓`, `Entrée`, `Tab`, `Échap` ; la souris marche aussi.
- **Accueil**, saisie vide : les **récents**, puis les **sections**.
- **Calcul** en direct, avec ou sans le préfixe `=`, unités comprises (`5 km en miles`) ; `Entrée` copie.
- Premières commandes : sections, groupes des Paramètres, quelques actions (voir §5.6).

### Non-objectifs
- Les fournisseurs des étapes suivantes (notes, agenda, projets, fichiers, web).
- Conversion de **devises** (demanderait le réseau et des taux à jour) et calcul sur les **dates**.
- Commandes définies par l'utilisateur, alias, macros.
- Historique d'usage synchronisé entre machines.

### Anti-objectifs (échec même si « ça marche »)
- **Une frappe qui rame** : chaque frappe doit afficher ses résultats dans la même image, sans debounce pour les fournisseurs synchrones.
- **Une ouverture de Quartz ralentie** par la palette (mathjs ne doit pas être chargé au démarrage).
- **Une sélection qui saute** sous le doigt (résultats qui se réordonnent pendant qu'on appuie sur `Entrée`).
- Un classement qui ne met pas en tête l'évidence : `ag` doit donner **Agenda** en premier.

## 3. Contraintes

- Stack existante : React 19, Zustand, Tailwind 4 avec les variables `--q-*`, Vitest. Icônes `lucide-react` uniquement, **aucun emoji**, interface en français.
- Le comportement actuel d'`Échap` (vide la saisie, puis masque) et de `Ctrl+K` (retour dans la barre) est conservé et complété.
- Les fournisseurs futurs seront parfois **asynchrones** (agenda, web) : le registre doit le prévoir dès maintenant, même si aucun ne l'est à l'étape 3.

## 4. Approches considérées

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Emplacement des résultats | A. Dans la zone de contenu pendant la saisie · B. Liste flottante par-dessus la section | **A** (choix de l'utilisateur) | Toute la place pour les groupes et, plus tard, un aperçu ; cohérent avec la disposition B ; pas de liste qui chevauche l'éditeur. |
| Moteurs de recherche et de calcul | 1. fuse.js + mathjs · 2. tout fait maison (classement + analyseur de calcul + table d'unités) · 3. classement maison + mathjs chargé à la demande | **3** (choix de l'utilisateur) | Le classement fait le ressenti et tient en peu de code, fuse.js classe mal les requêtes de 2 ou 3 lettres. Le calcul est la partie piégeuse : mathjs couvre unités, fonctions et précision ; chargé à la demande, il ne coûte rien au démarrage. |

## 5. Design

### 5.1 Affichage

```
┌──────┬──────────────────────────────────────────────┐
│      │  ⌕ 12*4.5+3                           Ctrl K │
│ [⌕]  ├──────────────────────────────────────────────┤
│ [N]  │  CALCUL                                      │
│ [A]  │ ▌= 57                        Entrée copier   │
│ [P]  │  SECTIONS                                    │
│ [W]  │    Agenda                                    │
│      │  PARAMÈTRES                                  │
│ [⚙]  │    Comptes · Se déconnecter                  │
└──────┴──────────────────────────────────────────────┘
```

- Saisie **non vide** : la vue des résultats remplace `SectionView`. La section reste montée en dessous (masquée) pour retrouver son état exact (défilement, saisie en cours) quand on vide la saisie.
- Saisie **vide** : la section s'affiche. Sur **Accueil**, la section affiche la même liste de résultats avec deux groupes : **Récents** (8 au plus, absent s'il n'y a pas d'historique) puis **Sections**. La navigation au clavier y marche comme pendant une recherche.
- **Groupes** : un titre discret en petites capitales (même style que les titres de groupes des Paramètres). Ordre des groupes : celui de leur meilleur résultat ; le **calcul passe toujours en tête** quand il a un résultat. **5 résultats par groupe** au plus, sauf quand un préfixe ne vise qu'un fournisseur (alors 50).
- **Ligne** : icône Lucide dans la couleur de sa section, titre, sous-titre éventuel en texte secondaire, lettres correspondantes à la saisie légèrement mises en valeur. La ligne sélectionnée a un fond teinté (environ 12 % de l'accent) et rappelle à droite l'action d'`Entrée` (« Ouvrir », « Copier »…).
- **Aucun résultat** : une ligne « Aucun résultat » en texte secondaire.

### 5.2 Clavier et souris

- Le curseur **reste dans la barre** pendant toute la navigation.
- `↑ ↓` : déplacent la sélection, qui **boucle** en haut et en bas. La première ligne est sélectionnée à chaque changement de saisie.
- `Entrée` : action principale de la ligne sélectionnée.
- `Tab` : ouvre sous la ligne la liste de ses **actions secondaires** (si elle en a) ; `↑ ↓` et `Entrée` y naviguent ; `Tab` ou `Échap` la referment.
- `Échap` : ferme la liste des actions secondaires si elle est ouverte, sinon vide la saisie, sinon masque Quartz (comportement actuel complété).
- Souris : le survol sélectionne, le clic lance l'action principale.

### 5.3 Registre et fournisseurs

Chaque fournisseur est déclaré une fois dans un registre (`src/palette/`), sans que le cœur connaisse son contenu :

- **identité** : un `id`, le **titre du groupe** (« Sections », « Calcul »…), un **préfixe** facultatif (`=` pour le calcul) ;
- **deux façons de fournir des résultats** :
  - **liste d'éléments** (sections, paramètres, actions) : le fournisseur donne ses éléments, éventuellement selon le contexte (utilisateur connecté ou non, vault définie ou non) ; **le cœur** les filtre et les classe avec le classement maison ;
  - **recherche** (calcul, et plus tard agenda, web) : le fournisseur reçoit la saisie et renvoie ses résultats déjà évalués, **de façon synchrone ou par promesse**.
- **un résultat** : un `id` stable (sert à l'historique), un titre, un sous-titre, des mots-clés cachés (« réglages » pour Paramètres), une icône, une couleur, une **action principale** (libellé + fonction) et des **actions secondaires** facultatives.

**Préfixes** : si la saisie commence par un préfixe connu suivi d'une espace (`= `, et `=` seul collé pour le calcul : `=12*3`), seule la source correspondante répond. Un préfixe inconnu, ou pas encore implémenté (`n`, `e`…), est traité comme du texte ordinaire.

**Résultats asynchrones** (préparé, non utilisé à l'étape 3) : les résultats synchrones s'affichent immédiatement ; ceux qui arrivent ensuite sont **ajoutés sans déplacer la sélection** (elle suit l'`id` sélectionné), et les réponses d'une saisie périmée sont ignorées.

### 5.4 Classement

- **Correspondance floue maison**, testée unitairement : les lettres de la saisie doivent apparaître dans l'ordre dans le titre ou les mots-clés ; bonus pour le **début du texte**, les **débuts de mots** et les **lettres consécutives** ; malus pour les trous. Insensible à la casse et aux **accents** (`parametres` trouve « Paramètres »).
- **Score final** = pertinence + bonus d'usage **borné**, pour que l'habitude départage sans écraser une correspondance nettement meilleure.
- **Bonus d'usage (« frécence »)** : chaque lancement d'un résultat enregistre son `id` et la date. Le bonus croît avec le nombre de lancements et décroît avec l'ancienneté du dernier.
- **Historique** : local à la machine (`localStorage` via `zustand/persist`, comme `shell-store`), **200 entrées** au plus, les plus anciennes supprimées d'abord. Un résultat dont l'`id` n'existe plus est ignoré à l'affichage.
- Seuls les résultats **stables** (sections, paramètres, actions) sont enregistrés ; les résultats calculés à la volée (calcul) ne vont ni dans l'historique ni dans les **Récents**. Un résultat peut apparaître à la fois dans Récents et dans Sections sur Accueil.

### 5.5 Calcul

- **Chargement** : mathjs est importé dynamiquement la **première fois** que la saisie contient un chiffre ; il reste ensuite en mémoire. Ni au démarrage ni dans le bundle principal.
- **Détection sans préfixe** : la saisie est un calcul si elle contient un chiffre **et** que mathjs l'évalue en un nombre ou une quantité avec unité. Un nombre seul (`2026`) ou une simple valeur sans opération ne donne **pas** de résultat de calcul, pour ne pas polluer les recherches. Avec le préfixe `=`, toute expression valide donne un résultat.
- **Erreurs** : une expression invalide ne produit **aucun résultat**, sans message d'erreur (on est en train de taper).
- **Adaptation au français**, avant l'évaluation :
  - `en` entre une quantité et une unité devient `to` (`5 km en miles`) ;
  - la **virgule entre deux chiffres** est un séparateur décimal (`4,5*2` = 9) ; `;` sépare les arguments des fonctions ;
  - quelques **noms d'unités en français** sont traduits (heures, minutes, jours, mètres, litres, pouces, pieds, octets, `°C`/`°F`, `Ko`/`Mo`/`Go`…).
- **Affichage** : le résultat au format français (virgule décimale, espaces fines pour les milliers), **12 chiffres significatifs** au plus, l'unité en clair.
- **Actions** : `Entrée` **copie le résultat tel qu'affiché** et affiche « Copié » pendant un court instant ; la saisie est conservée pour continuer le calcul. Action secondaire : **copier avec un point décimal** et sans espaces (pour coller dans du code).

### 5.6 Commandes de l'étape 3

| Groupe | Résultats | Action principale |
|---|---|---|
| Sections | Accueil, Notes, Agenda, Projets, Navigateur, Paramètres | Ouvrir la section |
| Paramètres | Général, Chemins, Comptes, Apparence | Ouvrir les Paramètres et **faire défiler jusqu'au groupe** |
| Actions | Se connecter avec Google (déconnecté) · Lier un compte Google (compte email sans Google) · Se déconnecter (connecté) · Copier le chemin de la vault (vault définie) · Choisir la vault · Masquer Quartz · Quitter Quartz | Lancer l'action |

- Les actions n'apparaissent **que quand elles ont un sens** (selon l'état du compte et des réglages).
- Une action qui ouvre une section ou lance une action **vide la saisie** (on arrive sur ce qu'on a demandé) ; les copies la conservent.
- Les actions de compte passent par `useAuth().run`, comme les boutons des Paramètres, pour que les erreurs s'y affichent de la même façon.
- « Quitter Quartz » demande une petite commande Rust (aujourd'hui, seul le menu de l'icône système sait quitter).

### 5.7 Tests

- **Unitaires** : correspondance floue et classement (dont `ag` → Agenda, accents, débuts de mots), bonus d'usage et purge de l'historique, adaptation au français du calcul et formatage des nombres, fusion des fournisseurs et ordre des groupes, gestion des préfixes, réponses asynchrones périmées ignorées.
- **Composant** : navigation au clavier (boucle, `Tab`, `Échap` en trois temps), affichage d'Accueil saisie vide, retour à la section quand on vide la saisie.
- **À la main** : ressenti de vitesse à la frappe, première évaluation d'un calcul (chargement de mathjs), défilement jusqu'au groupe des Paramètres.

## 6. Laissé à l'implémenteur

- Formule exacte du score flou et de la frécence, tant que les cas du §5.7 passent et que le bonus d'usage reste borné.
- Liste exacte des noms d'unités français, des mots-clés cachés et des icônes de chaque commande.
- Mécanisme de défilement jusqu'à un groupe des Paramètres (ancre, cible dans `shell-store`…).
- Découpage des fichiers dans `src/palette/` et forme précise des types.
- Durée de l'indication « Copié », animations, espacements, dans l'esprit des maquettes.
