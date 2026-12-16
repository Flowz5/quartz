# Étape 7c — Navigateur : favoris : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** Favoris synchronisés dans le compte, avec :
- l'étoile et le bouton Accueil dans la barre du Navigateur ;
- un accueil qui présente les favoris en cartes ;
- un groupe « Favoris » dans la palette.

**Architecture :** tout se passe côté interface (aucun Rust).
- `src/browser/bookmarks.ts` : fonctions pures.
- `src/browser/bookmarks-firestore.ts` et `src/browser/bookmarks-store.ts` : synchronisation et store, sur le modèle des projets (`resetFor(uid)`).
- `src/browser/BrowserHome.tsx` : l'accueil.
- `src/palette/providers/bookmarks.ts` : le fournisseur de palette.
- Le store du navigateur gagne l'état `home`.

**Stack :** existante (Firebase Firestore, zustand, lucide-react).

**Spec :** [`docs/navigateur.md`](navigateur.md), section « 7c — Favoris » (validée le 2026-12-16).

## Contraintes globales

- **Conventions** :
  - aucun emoji, interface en français, couleur prasiolite `#8FCBA6` ;
  - commits `type: Message en français`, sans attribution Claude ;
  - branche `feature/etape-7c-favoris` (existe, contient le design).
- **Firestore** : `users/{uid}/bookmarks/{id}` = `{ title: string, url: string, createdAt: serverTimestamp }`. Les règles existantes suffisent. Un document invalide est ignoré.
- **Aucun élément au-dessus de la zone de la page** : la page native se dessine par-dessus l'interface. L'édition du titre se fait dans la barre.
- **Ordre de la barre** : Précédent, Suivant, Recharger, **Accueil** (`House`), adresse, **étoile** (`Star`, pleine si favori), Ouvrir dans le navigateur.
- **Textes** :
  - « Accueil » ;
  - « Ajouter aux favoris », « Retirer des favoris » (étiquettes de l'étoile) ;
  - « Titre » (champ) ;
  - « Retiré des favoris » (indication brève) ;
  - « Connectez-vous pour enregistrer des favoris » ;
  - « Rechercher ou saisir une adresse » ;
  - « Renommer », « Retirer » (actions des cartes) ;
  - groupe « Favoris », action « Copier l'adresse » avec retour « Copié ».
- **Windows** (`supported === false`) : pas d'étoile ; les favoris s'ouvrent dans le navigateur système (`open` le fait déjà).

## Points de vigilance (revue)

1. **Variantes d'une même adresse.** `https://a.fr/doc/` et `https://a.fr/doc#section` donnent la même étoile pleine que `https://a.fr/doc`. Testé en tâche 1 (`sameUrl`).
2. **Hors ligne.** L'ajout rend l'identifiant tout de suite, sans attendre le serveur, sinon l'édition du titre resterait bloquée. Testé en tâche 1.
3. **Double clic rapide sur l'étoile.** Il ne crée jamais deux favoris pour la même adresse. Testé en tâche 1.
4. **Titre vide validé par `Entrée`.** L'ancien titre est gardé ; un favori sans titre n'existe pas. Testé en tâche 3.
5. **Déconnexion.** Les cartes et le groupe de la palette se vident ; l'étoile affiche le message de connexion. Testé en tâches 1 et 3.

---

### Task 1 : Modèle, Firestore et store des favoris

**Files :**
- Create :
  - `src/browser/bookmarks.ts`, `src/browser/bookmarks.test.ts`
  - `src/browser/bookmarks-firestore.ts`
  - `src/browser/bookmarks-store.ts`, `src/browser/bookmarks-store.test.ts`
- Modify : `src/browser/init.ts` (branchement sur `useAuth`, comme `src/projects/init.ts`)

**Interfaces :**
- **Produit, `bookmarks.ts`** :
  - `Bookmark = { id: string; title: string; url: string; createdAt: number }` (ms ; `0` si l'horodatage du serveur n'est pas encore là) ;
  - `parseBookmark(id: string, data: unknown): Bookmark | null` : titre et adresse non vides requis ; `createdAt` vient d'un `Timestamp` (`toMillis`) ;
  - `sameUrl(a: string, b: string): boolean` : comparaison sans le fragment `#…` ni la barre finale du chemin ; schéma et hôte insensibles à la casse ;
  - `sortBookmarks(list: Bookmark[]): Bookmark[]` : `createdAt` décroissant, et `0` (en attente du serveur) en tête ;
  - `findBookmark(list: Bookmark[], url: string): Bookmark | undefined` ;
  - `siteOf(url: string): string` (hôte sans `www.`).
- **Produit, `bookmarks-firestore.ts`** :
  - `subscribeBookmarks(uid, cb)` ;
  - `newBookmark(uid, data: { title: string; url: string }): string` : l'identifiant est généré localement (`doc(collection)`), puis `setDoc` est lancé **sans l'attendre** ; les erreurs sont journalisées ;
  - `renameBookmark(uid, id, title)` ;
  - `deleteBookmark(uid, id)`.
- **Produit, `bookmarks-store.ts`** (`useBookmarks`) :
  - état : `uid: string | null`, `bookmarks: Bookmark[]` (triés) ;
  - `resetFor(uid)` ;
  - `add(url, title): string | null` : `null` sans compte ; si l'adresse est déjà un favori (`sameUrl`), rend son identifiant sans rien créer. Le favori est ajouté tout de suite à la liste locale (`createdAt: 0`), puis remplacé quand Firestore l'envoie ;
  - `rename(id, title)` : sans effet si `title.trim()` est vide ;
  - `remove(id)`.

- [ ] **Step 1 : Tests.**
  - **`sameUrl`** :
    - `("https://a.fr/doc/", "https://a.fr/doc")` → vrai ; `("https://a.fr/doc#s", "https://A.fr/doc")` → vrai ;
    - `("https://a.fr/doc?x=1", "https://a.fr/doc")` → faux ; `("https://a.fr/", "https://a.fr")` → vrai ;
    - une adresse invalide n'est égale qu'à elle-même.
  - **`sortBookmarks`** : avec `createdAt` valant 5, 0 et 9, l'ordre est 0, 9, 5.
  - **`parseBookmark`** :
    - `{ title: "", url: "https://a" }` → `null` ;
    - un document correct avec un `Timestamp` simulé (`{ toMillis: () => 42 }`) → `createdAt == 42`.
  - **`siteOf("https://www.rust-lang.org/learn")`** → `"rust-lang.org"`.
  - **Store** (Firestore simulé) :
    - `add` sans compte → `null`, aucun appel ;
    - `add` → identifiant rendu, favori présent dans `bookmarks` avant toute réponse de `subscribeBookmarks` (vigilance 2) ;
    - deux `add` de `https://a/` et `https://a` → un seul `newBookmark` (vigilance 3) ;
    - `rename(id, "  ")` → aucun appel ;
    - `resetFor(null)` après des favoris → liste vide (vigilance 5).
- [ ] **Step 2** : `npx vitest run src/browser`. Attendu : échec, les modules n'existent pas encore.
- [ ] **Step 3** : implémenter, puis brancher `resetFor` sur `useAuth` dans `initBrowser` (même schéma que `initProjects`, désabonnement compris).
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Favoris synchronisés dans le compte`.

### Task 2 : Groupe « Favoris » dans la palette

**Files :**
- Create : `src/palette/providers/bookmarks.ts`, `src/palette/providers/bookmarks.test.ts`
- Modify :
  - `src/palette/types.ts` : `PaletteContext.bookmarks: Bookmark[]`
  - `src/palette/use-palette.ts`
  - `src/palette/providers/index.ts` : `bookmarksProvider` juste avant `browserProvider`
  - `src/palette/providers/providers.test.ts`
  - les contextes de test qui construisent un `PaletteContext` : `bookmarks: []`

**Interfaces :**
- **Produit** : `bookmarksProvider: Provider`, avec l'identifiant `"bookmarks"` et le groupe `"Favoris"`. Ses éléments, via `items(ctx)` :
  - identifiant `bookmark:<id>`, titre = celui du favori, sous-titre = `siteOf(url)` ;
  - mots-clés : `["favori", url]` ; icône `Star`, couleur prasiolite ;
  - action principale « Ouvrir » : section `browser` puis `useBrowser.getState().open(url)` ;
  - actions secondaires : « Ouvrir dans le navigateur » (`openUrl(url)`), puis « Copier l'adresse » (`keepQuery`, `feedback: "Copié"`).
  - Sans favori : aucun élément.

- [ ] **Step 1 : Tests.**
  - Un favori `{ title: "Doc Rust", url: "https://doc.rust-lang.org/" }` : la recherche « rust » le trouve dans le groupe « Favoris », et la recherche « doc.rust-lang » aussi (mot-clé).
  - L'action principale passe à la section `browser` et appelle `open("https://doc.rust-lang.org/")`.
  - `secondary[0]` appelle `openUrl` ; `secondary[1]` copie l'adresse.
  - `PROVIDERS.map(id)` vaut `[..., "entry", "bookmarks", "browser"]`.
- [ ] **Step 2** : `npx vitest run src/palette`. Attendu : échec.
- [ ] **Step 3** : implémenter.
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Favoris dans la palette`.

### Task 3 : Accueil, étoile et cartes

**Files :**
- Create : `src/browser/BrowserHome.tsx`, `src/browser/BrowserHome.test.tsx`
- Modify : `src/browser/browser-store.ts`, `src/browser/browser-store.test.ts`, `src/browser/BrowserView.tsx`, `src/browser/BrowserView.test.tsx`

**Interfaces :**
- **Produit, store du navigateur** :
  - `home: boolean` ;
  - `goHome()` ;
  - `back()` : sur l'accueil, avec une page créée → `home = false`, sans appeler `api.back` ;
  - `open`, `searchWeb` → `home = false`.
- **Produit, accueil** : `BrowserHome()`.
  - Un grand champ « Rechercher ou saisir une adresse » (`Entrée` → `open`), qui a le focus au montage.
  - Les cartes de `useBookmarks`. Clic sur la carte → `open(url)`. Bouton « Retirer » (croix, visible au survol et au focus) → `remove`. Bouton « Renommer » (clic sur le titre) → champ sur place : `Entrée` → `rename`, `Échap` annule.
  - Pastille : première lettre du titre en majuscule, sur fond prasiolite atténué.
- **Comportement de la vue** :
  - L'accueil s'affiche si `home`, ou si aucune page n'existe et qu'il n'y a ni `pending` ni dernière page (comme l'actuelle page d'accueil, qu'il remplace).
  - Sur l'accueil, la page native est masquée (`api.hide`). En le quittant, elle est réaffichée (`api.show(null, rect)`).
  - Sur l'accueil :
    - « Précédent » est actif si une page existe ;
    - « Suivant » est désactivé ;
    - l'étoile est cachée ;
    - le champ d'adresse de la barre est vide.
  - **Clic sur l'étoile** :
    - Sans compte → `showFlash("Connectez-vous pour enregistrer des favoris")`.
    - Page déjà favorite → `remove`, puis `showFlash("Retiré des favoris")`.
    - Sinon → `add(page.url, page.title ?? siteOf(page.url))`. Le champ d'adresse devient « Titre », prérempli et sélectionné. `Entrée` → `rename` si le texte n'est pas vide et a changé ; `Échap` ou perte du focus → retour à l'adresse sans rien changer.

- [ ] **Step 1 : Tests.**
  - **Store** :
    - `goHome` → `home == true` ;
    - `back()` sur l'accueil avec `created` → `home == false`, `api.back` n'est pas appelé ;
    - `open("x.fr")` → `home == false`.
  - **`BrowserView`** :
    - clic sur « Accueil » → l'accueil est affiché et `api.hide` est appelé ;
    - étoile sans compte → indication « Connectez-vous pour enregistrer des favoris » ;
    - étoile sur une page non favorite → `add` est appelé, et le champ « Titre » vaut le titre de la page ;
    - `Entrée` avec « Mon titre » → `rename(id, "Mon titre")` ;
    - `Entrée` avec un champ vide → pas de `rename` (vigilance 4) ;
    - étoile sur une page favorite → `remove`, puis « Retiré des favoris » ;
    - l'étiquette de l'étoile est « Retirer des favoris » quand la page est favorite ;
    - `supported: false` → pas d'étoile.
  - **`BrowserHome`** :
    - deux favoris → deux cartes, avec titre et site ;
    - clic sur une carte → `open(url)` ;
    - « Retirer » → `remove(id)` ;
    - renommage → `rename(id, "Nouveau")` ;
    - aucun favori, ou pas de compte → seul le champ est affiché (vigilance 5).
- [ ] **Step 2** : `npx vitest run src/browser`. Attendu : échec.
- [ ] **Step 3** : implémenter. L'ancienne page d'accueil de la vue (icône `Globe`) est remplacée par `BrowserHome`.
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Accueil et étoile des favoris dans le Navigateur`.

### Task 4 : Docs, essai manuel et PR

- [ ] **Step 1** : `docs/plan.md`, étape 7 : ajouter le lien vers ce plan pour la 7c.
- [ ] **Step 2** : `npm run tauri build -- --debug --no-bundle`. Quitter Quartz depuis la barre système et le relancer.
- [ ] **Step 3 : Essai avec l'utilisateur.**
  - **Étoile** sur une page → titre modifiable dans la barre, puis `Entrée`.
  - **Accueil** → la carte apparaît. Clic sur la carte → la page s'ouvre. « Précédent » depuis l'accueil → revient à la page.
  - **Renommer et retirer** depuis l'accueil.
  - **Palette** : taper le titre → `Entrée` ouvre dans Quartz ; `Tab` ouvre dans le navigateur système ; « Copier l'adresse » marche.
  - **Synchronisation** : relancer Quartz → les favoris sont toujours là.
  - **Déconnexion** (si l'utilisateur le veut bien) → le message de connexion s'affiche sur l'étoile.
- [ ] **Step 4** : revue finale de la branche et corrections. Puis, après validation de l'essai : `git push -u origin feature/etape-7c-favoris` et `gh pr create --base develop`.
