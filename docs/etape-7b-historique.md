# Étape 7b — Navigateur : historique fidèle à la page : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** « Précédent » et « Suivant » suivent l'historique de la page (WebKit) au lieu d'une liste tenue par Quartz. Ça corrige les sites qui réécrivent leur adresse et le bouton retour de la souris. La recherche reste la page DuckDuckGo de la 7a. *(Brave abandonné le 2026-12-16 : payant.)*

**Architecture :**
- **Rust (`browser/mod.rs`, Linux)** :
  - un seul événement `browser://history` porte l'adresse, le titre et les états précédent/suivant possibles, lus dans WebKit à chaque changement ;
  - les commandes `browser_back` et `browser_forward` appellent `go_back` et `go_forward` de WebKit.
- **TS** :
  - le store ne tient plus de liste ; il garde l'état reçu ;
  - le réducteur `reduce` de `model.ts` disparaît.

**Stack :** existante (`webkit2gtk =3.1.0`).

**Spec :** [`docs/navigateur.md`](navigateur.md), section « 7b — Historique fidèle à la page ». Design validé le 2026-12-16.

## Contraintes globales

- **Conventions** :
  - aucun emoji, interface en français ;
  - commits `type: Message en français`, sans attribution Claude ;
  - branche `feature/etape-7b-historique`.
- **Recherche inchangée** : `searchUrl` (DuckDuckGo) et `toTarget` restent tels quels. Aucune clé, aucun appel payant.
- **Ce qui ne change pas** :
  - l'événement `browser://loading` (barre de chargement, `quartz.browser.last`) ;
  - les raccourcis relayés (`Alt+←/→` → précédent/suivant) ;
  - le repli média ;
  - les téléchargements ;
  - la création différée (`created` / `pending`).
- **Windows** : pas de page intégrée, donc précédent et suivant restent désactivés.
- **Événements retirés** : `browser://url` (et son drapeau `provisional`) et `browser://title`, remplacés par `browser://history`.

## Points de vigilance (revue)

1. **Site qui réécrit son adresse** (`replaceState`, `?locale=`, redirection JS de l'ENT). L'adresse affichée suit, et « Précédent » ramène à la page d'avant, pas à une copie. Vérifié à l'essai (tâche 3).
2. **Bouton retour de la souris, ou `history.back()` d'un site.** Les boutons de Quartz restent cohérents, avec un « Suivant » actif après coup. Vérifié à l'essai (tâche 3).
3. **Saisie en cours dans l'adresse quand la page change de titre ou d'adresse.** Le texte tapé n'est pas écrasé : c'est le comportement de 7a, gardé par un test (tâche 2).
4. **Événement reçu avant la création de la page, ou après un plantage.** La barre reste dans un état sûr : précédent et suivant désactivés tant qu'aucun état n'a été reçu. Testé en tâche 2.
5. **Retour sur une page restaurée depuis le cache (bfcache), sans nouveau chargement.** L'adresse, le titre et les boutons se mettent quand même à jour, parce que l'émission suit aussi le signal `changed` de la liste et `notify::uri`. Vérifié à l'essai (tâche 3).

---

### Task 1 : Rust — état de navigation de WebKit

**Files :**
- Modify : `src-tauri/src/browser/mod.rs`, `src-tauri/src/lib.rs`

**Interfaces :**
- **Produit, événement `browser://history`** : charge utile `{ url: string, title: string | null, canBack: boolean, canForward: boolean }` (structure `PageState`, `rename_all = "camelCase"`).
  - Les valeurs sont lues dans le `WebView` de WebKit : `uri()`, `title()` (vide → `null`), `can_go_back()`, `can_go_forward()`.
  - L'événement est émis sur :
    - le signal `changed` de `back_forward_list()` (`connect_local("changed", false, …)`, car la liaison typée manque dans la crate) ;
    - `notify::uri` ;
    - `notify::title` ;
    - `LoadEvent::Finished`.
  - Une adresse vide n'est pas émise.
- **Produit, commandes (`cfg(target_os = "linux")`)** : `browser_back()` et `browser_forward()`, qui renvoient `Result<(), String>`. Elles passent par `with_webview`, puis `go_back` ou `go_forward`. Sans page, elles ne font rien.
- **Retire** :
  - l'émission de `browser://url` et la variable `provisional` dans `watch()` ;
  - le `on_document_title_changed`, qui émettait `browser://title` ; le titre passe désormais par `browser://history`.

- [ ] **Step 1 : Implémenter.**
  - Pas de fonction pure à extraire : tout est lecture directe de WebKit.
  - Ce qui reste testable : la forme JSON de `PageState`. Test `page_state_en_camel_case` : `serde_json::to_value(PageState { url: "https://a/".into(), title: None, can_back: true, can_forward: false })` vaut `{"url":"https://a/","title":null,"canBack":true,"canForward":false}`.
- [ ] **Step 2** : `cd src-tauri && cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check`. Attendu : vert.
- [ ] **Step 3** : commit `feat: État de navigation lu dans WebKit`.

### Task 2 : TS — store et vue sur l'état de la page

**Files :**
- Modify :
  - `src/browser/model.ts` : retirer `Entry`, `History`, `EMPTY_HISTORY`, `HistoryEvent`, `reduce`, `current`, `canGo` ; ajouter `PageState` et `EMPTY_PAGE` ;
  - `src/browser/model.test.ts` : retirer les tests de l'historique et garder ceux de `toTarget` et `searchUrl` ;
  - `src/browser/api.ts` : ajouter `back()` et `forward()` ; `BrowserEventName` perd `"url"` et `"title"` et gagne `"history"` ;
  - `src/browser/browser-store.ts`, `src/browser/browser-store.test.ts` ;
  - `src/browser/init.ts` ;
  - `src/browser/BrowserView.tsx`, `src/browser/BrowserView.test.tsx`.

**Interfaces :**
- **Produit, type** : `PageState = { url: string; title: string | null; canBack: boolean; canForward: boolean }`. `EMPTY_PAGE` vaut `{ url: "", title: null, canBack: false, canForward: false }`.
- **Produit, store** : `page: PageState`, `loading: boolean`, `setPage(p: PageState)`, `setLoading(loading: boolean, url: string)`.
  - `setLoading` enregistre `quartz.browser.last` à la fin d'un chargement, si l'adresse n'est pas vide.
  - `back()` et `forward()` appellent `api.back()` et `api.forward()` seulement si `canBack` ou `canForward` est vrai.
  - `external()` ouvre `page.url` s'il n'est pas vide.
  - `history` et `apply` disparaissent.
- **Consomme** : l'événement et les commandes de la tâche 1.

- [ ] **Step 1 : Tests.**
  - **`browser-store.test.ts`** :
    - `setPage({url:"https://a/", title:"A", canBack:true, canForward:false})`, puis `back()` → `api.back` est appelé. `forward()` → `api.forward` n'est pas appelé.
    - L'événement `history` émis par l'API simulée met à jour `page` (via `initBrowser`).
    - `setLoading(false, "https://a/")` → `localStorage["quartz.browser.last"] == "https://a/"`.
    - `setLoading(true, …)` → `loading` vrai, et rien n'est enregistré.
    - Les tests existants sur `open`, `searchWeb`, `pending`, l'ouverture externe et Windows sont adaptés aux nouveaux noms.
  - **`BrowserView.test.tsx`** :
    - Sans état reçu (vigilance 4) : « Précédent » et « Suivant » sont désactivés.
    - Avec `page = {url:"https://a/", canBack:true, canForward:false}` : l'adresse vaut `https://a/`, « Précédent » est actif et « Suivant » désactivé.
    - Saisie protégée (vigilance 3) : le champ a le focus et contient `abc` ; `setPage({url:"https://b/", …})` arrive ; le champ vaut toujours `abc`.
- [ ] **Step 2** : `npx vitest run src/browser`. Attendu : échec, les noms n'existent pas encore.
- [ ] **Step 3** : implémenter. `BrowserView` lit `page` et `loading` à la place de `history`.
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert, y compris les tests du Shell et de la palette, qui simulent `../browser/api`.
- [ ] **Step 5** : commit `feat: Précédent et suivant suivent l'historique de la page`.

### Task 3 : Essai manuel et PR

- [ ] **Step 1** : `npm run tauri build -- --debug --no-bundle`. Quitter Quartz depuis la barre système et le relancer.
- [ ] **Step 2 : Essai avec l'utilisateur.**
  - **Redirection.** Ouvrir `github.com` (redirection vers `?locale=`), puis un dépôt. « Précédent » revient à GitHub ; un second « Précédent » est désactivé ou revient à la page d'avant, jamais en boucle.
  - **Bouton retour de la souris** sur une page : « Suivant » devient actif dans la barre.
  - **ENT** (ou un site qui réécrit son adresse) : « Précédent » n'est jamais bloqué.
  - **Raccourcis** : `Alt+←` et `Alt+→` depuis la page.
  - **Recherche** : `tauri webview` dans la barre ouvre DuckDuckGo, puis « Précédent ».
  - **Titre et adresse** à jour après un retour arrière sur une page restaurée depuis le cache (vigilance 5).
- [ ] **Step 3** : revue finale de la branche et corrections. Puis, après validation de l'essai : `git push -u origin feature/etape-7b-historique` et `gh pr create --base develop`.
