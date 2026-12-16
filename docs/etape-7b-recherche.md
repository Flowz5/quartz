# Étape 7b — Navigateur : recherche au style Quartz : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** Une recherche tapée dans la barre ou la palette interroge Brave et affiche des cartes au style Quartz (repli DuckDuckGo motivé). La clé Brave se règle dans Paramètres. L'historique s'appuie sur la liste précédent/suivant de WebKit, dans laquelle Quartz insère les résultats.

**Architecture :**
- **Rust.**
  - Module `search.rs`, toutes plateformes : construction de la requête, lecture de la réponse, extrait sans HTML. Ce sont des fonctions pures testées. Il porte aussi les commandes `web_search` et clé Brave, avec la clé dans le trousseau.
  - Module `browser/` (Linux) : il donne des identifiants stables aux éléments de la liste WebKit et émet `browser://history`. Commandes `browser_go_to` et `browser_stop`.
- **TS.**
  - `model.ts` réécrit : l'historique fusionné (pages WebKit + résultats ancrés) est une fonction pure.
  - Le store orchestre recherche, repli et déplacements.
  - Vue `SearchResults` ; groupe Paramètres « Recherche web ».

**Stack :** existante (`ureq` 3, `keyring`, `webkit2gtk =3.1.0`, `url`).

**Spec :** [`docs/navigateur.md`](navigateur.md), sections « Historique Quartz », « 7b — Recherche au style Quartz », « 7b — Historique », « 7b — Résultats et clé », §6. Design validé le 2026-12-16.

## Contraintes globales

- **Interface.** Aucun emoji (icônes `lucide-react`), interface en français, couleur prasiolite `#8FCBA6`. Commits `type: Message en français`, sans attribution Claude. Branche `feature/etape-7b-recherche` (existe, contient le design).
- **Requête Brave.**
  - Appel : `GET https://api.search.brave.com/res/v1/web/search?q=<encodé>&count=10`, en-têtes `X-Subscription-Token: <clé>`, `Accept: application/json`, `Accept-Language: <langue du système>`. Délai 10 s.
  - **Brave n'est jamais appelé à la frappe.** L'appel ne part qu'à `Entrée` dans la barre, ou à l'exécution de « Rechercher sur le web : … » dans la palette.
  - Pas de page suivante.
- **Clé.** Elle vit dans le trousseau, entrée `brave-search`. Elle n'est jamais renvoyée au front : seul « une clé existe » l'est.
- **Erreurs** (`kind`) :

  | Cas | `kind` |
  |---|---|
  | Pas de clé | `noKey` |
  | Trousseau en erreur | `keyring` |
  | 401 ou 403 | `badKey` |
  | 402, ou 429 avec le reste du mois à 0 | `quota` |
  | Autre 429 | `busy` |
  | Réseau, délai, autre statut, JSON illisible | `network` |

- **Repli DuckDuckGo.** Il va dans la page (`https://duckduckgo.com/?q=<encodé>`, `searchUrl` existant), avec la ligne de la bande d'état :
  - `noKey` → « Résultats DuckDuckGo : pas de clé Brave »
  - `keyring` → « … trousseau indisponible »
  - `badKey` → « … clé Brave refusée »
  - `quota` → « … quota Brave atteint »
  - `busy` → « … Brave occupé »
  - `network` → « … Brave injoignable »
- **Recherches restantes.**
  - Source : second nombre de `X-RateLimit-Remaining` (`"1, 912"` → 912).
  - Stockage : `localStorage` `quartz.search.remaining` = `{"n":912,"at":"<ISO>"}`.
  - Texte dans Paramètres : « 912 recherches restantes ce mois-ci, au 16 déc. ».
  - Sans en-tête : rien n'est enregistré ni affiché.
- **Textes fixes.**

  | Où | Texte |
  |---|---|
  | Titre du groupe dans Paramètres | « Recherche web » |
  | Libellé du champ | « Clé Brave Search » |
  | Boutons | « Enregistrer », « Supprimer » |
  | Lien de création de clé | « Créer une clé » → `https://api-dashboard.search.brave.com` |
  | Recherche sans carte | « Aucun résultat pour « <requête> » » |

- **Historique.** `about:blank` n'apparaît jamais dans l'historique ni dans la barre d'adresse. L'historique n'est pas persisté ; la dernière page (`quartz.browser.last`) continue de se rouvrir.
- **Sur une entrée de résultats.**
  - « Recharger » est désactivé, `F5` sans effet.
  - « Ouvrir dans le navigateur » ouvre `searchUrl(requête)` dans le navigateur système.
  - La barre d'adresse affiche la requête.
- **Windows** (pas de page intégrée).
  - L'historique ne contient que des résultats.
  - Une carte ou une adresse s'ouvre dans le navigateur système.
  - Le repli DuckDuckGo passe aussi par le navigateur système.

## Points de vigilance (revue)

1. **Caractères spéciaux** (`c++ & "rust" été`). La requête est encodée correctement pour Brave et pour DuckDuckGo. Testé en tâche 1.
2. **Extrait hostile.**
   - Cas : `<script>`, `&lt;b&gt;`, entités, balises non fermées.
   - Attendu : aucun HTML injecté, les entités sont décodées, seuls les `<strong>` deviennent des mises en évidence.
   - Testé en tâches 1 et 5.
3. **Réponse sans résultats** (`web` absent ou `results` vide). Les cartes affichent « Aucun résultat pour … », sans repli ni erreur. Testé en tâches 1 et 5.
4. **Deux recherches lancées coup sur coup.** Seule la dernière s'affiche, même si la première répond après. Testé en tâche 4.
5. **Retour souris ou `history.back()` du site depuis une page ouverte après des résultats.** La page d'avant s'affiche, pas les cartes. Pendant que les cartes sont affichées, un déplacement non demandé de WebKit les réancre. Testé en tâche 3.

---

### Task 1 : Recherche Brave en Rust

**Files :**
- Create : `src-tauri/src/search.rs` (fonctions pures + tests + commandes)
- Modify : `src-tauri/src/lib.rs` (module, commandes)

**Interfaces :**
- Produces (Rust, sérialisé en camelCase) :
  - `Segment { text: String, strong: bool }`
  - `Card { title: String, url: String, site: String, snippet: Vec<Segment> }`
  - `SearchPage { results: Vec<Card>, remaining: Option<u32> }`
  - `SearchError`, `#[serde(tag = "kind", rename_all = "camelCase")]` : `NoKey`, `Keyring { message: String }`, `BadKey`, `Quota`, `Busy`, `Network { message: String }`
- Produces (fonctions pures) :
  - `request_url(query: &str) -> String`
  - `monthly_remaining(header: &str) -> Option<u32>`
  - `snippet(html: &str) -> Vec<Segment>`
  - `read_response(status: u16, remaining: Option<&str>, body: &str) -> Result<SearchPage, SearchError>`
- Produces (commandes) :
  - `web_search(query: String, lang: String) -> Result<SearchPage, SearchError>` (async, `spawn_blocking`)
  - `brave_key_set(key: String) -> Result<(), String>` (clé `trim()`, vide refusée)
  - `brave_key_delete() -> Result<(), String>`
  - `brave_key_has() -> Result<bool, String>`
- Consumes : `crate::keyring::{store, load, delete}`.

- [ ] **Step 1 : Tests (dans `search.rs`)**
  - `request_url("c++ & \"rust\" été")` vaut `https://api.search.brave.com/res/v1/web/search?q=c%2B%2B+%26+%22rust%22+%C3%A9t%C3%A9&count=10`. Encodage par `url::form_urlencoded` : les espaces deviennent `+`.
  - `monthly_remaining("1, 912") == Some(912)` ; `monthly_remaining("912") == None` ; `monthly_remaining("") == None`.
  - `snippet("Le <strong>Rust</strong> &amp; la <script>x</script>&lt;b&gt; <strong>doc") == [("Le ", false), ("Rust", true), (" & la x<b> ", false), ("doc", true)]`. Toute autre balise est retirée, son texte gardé, `&lt;b&gt;` devient le texte `<b>`, et un `<strong>` non fermé court jusqu'à la fin.
  - `read_response(200, Some("1, 912"), BODY)`, avec un `BODY` de deux résultats :
    - `{"title":"Rust","url":"https://www.rust-lang.org/learn","description":"…"}` donne `site == "rust-lang.org"` (`www.` retiré) ;
    - le titre aussi passe par `snippet` puis est joint en texte simple ;
    - `remaining == Some(912)`.
  - `read_response(200, None, "{}")` vaut `Ok` avec `results` vide et `remaining` à `None`.
  - Statuts :

    | Appel `read_response` | Résultat |
    |---|---|
    | `(401, …)` et `(403, …)` | `BadKey` |
    | `(402, …)` | `Quota` |
    | `(429, Some("0, 0"), …)` | `Quota` |
    | `(429, Some("0, 500"), …)` | `Busy` |
    | `(500, …)` | `Network` |
    | `(200, None, "pas du json")` | `Network` |

  - Un résultat sans `url` valide est ignoré.
- [ ] **Step 2** : `cd src-tauri && cargo test -q search`. Attendu : échec de compilation, les fonctions n'existent pas.
- [ ] **Step 3 : Implémenter.**
  - `web_search` :
    - lit la clé : `load` en erreur → `Keyring`, `None` → `NoKey` ;
    - agent `ureq` avec `http_status_as_error(false)` et `timeout_global(10 s)`, sur le modèle de `github/commands.rs` ;
    - lit l'en-tête `X-RateLimit-Remaining`, puis délègue à `read_response`.
  - Enregistrer les quatre commandes dans `lib.rs`, toutes plateformes.
- [ ] **Step 4** : `cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Recherche Brave côté Rust`.

### Task 2 : Liste précédent/suivant de WebKit

**Files :**
- Modify : `src-tauri/src/browser/logic.rs` (fonction pure + tests), `src-tauri/src/browser/mod.rs`, `src-tauri/src/lib.rs`

**Interfaces :**
- Produces (pur) :
  - `stable_ids<K: PartialEq + Clone>(known: &[(K, u64)], items: &[K], next: &mut u64) -> Vec<(K, u64)>`
  - Elle renvoie, dans l'ordre de `items`, chaque élément avec son identifiant : l'ancien s'il était connu, sinon `*next`, qui est ensuite incrémenté.
- Produces (événement) : `browser://history`, charge utile `{ items: [{ id: number, url: string, title: string | null }], current: number }`. `current` est l'index de l'élément courant dans `items`, ou `-1` si la liste est vide.
- Produces (commandes Linux) :
  - `browser_go_to(id: u64) -> Result<(), String>` : `go_to_back_forward_list_item`. Un identifiant inconnu → `Err`.
  - `browser_stop() -> Result<(), String>` : `stop_loading`.
- Removes : l'événement `browser://url` et le drapeau `provisional`, désormais inutiles. L'événement `browser://loading` reste, pour la barre de chargement et `quartz.browser.last`.

- [ ] **Step 1 : Tests `stable_ids` (avec des `u32` comme clés)**
  - Liste vide : rien en entrée, rien en sortie.
  - Nouveaux éléments : `[7, 8]` avec `next = 1` donne `[(7,1),(8,2)]` et `next == 3`.
  - Éléments gardés : avec `known = [(7,1),(8,2)]`, la liste `[7, 9]` donne `[(7,1),(9,3)]`. L'élément 8, sorti de la liste, est oublié.
- [ ] **Step 2** : `cargo test -q stable_ids`. Attendu : échec.
- [ ] **Step 3 : Implémenter.**
  - **Construction de la liste.** Lue avec `nth_item(i)` pour `i` de `-(back_list().len())` à `forward_list().len()` : `0` est l'élément courant.
  - **État Rust.** Les éléments connus sont des `BackForwardListItem`, comparés par identité d'objet. Ils sont gardés dans un `thread_local!`, sur le fil principal de GTK : les accès depuis une commande passent par `run_on_main_thread`.
  - **Émission.** Elle a lieu :
    - sur le signal `changed` de la liste (`connect_local("changed", false, …)`, la liaison typée manque dans la crate) ;
    - sur `notify::uri`, pour `replaceState` ;
    - sur le changement de titre ;
    - sur `LoadEvent::Finished`.
  - **Création sans adresse.** `browser_show` accepte `about:blank` comme adresse de création, sans changement de signature.
  - **Commandes.** Ajouter `browser_go_to` et `browser_stop` (`cfg(linux)`) dans `generate_handler`.
- [ ] **Step 4** : `cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Liste précédent/suivant de WebKit envoyée à l'interface`.

### Task 3 : Modèle d'historique fusionné

**Files :**
- Modify (réécriture de la partie historique ; `toTarget` et `searchUrl` inchangés) : `src/browser/model.ts`, `src/browser/model.test.ts`

**Interfaces :**
- Produces (types) :
  - `PageItem = { id: number; url: string; title: string | null }`
  - `Snapshot = { items: PageItem[]; current: number }`
  - `Card`, `SearchPage` (types de la tâche 1, définis dans `api.ts`, tâche 4, et réimportés)
- Produces (`Results`) : `{ key: number; query: string; anchor: number | null; cut: number[]; page: SearchPage }`. `anchor` est l'id de la page d'ancre, `null` sous Windows. `cut` liste les ids des pages suivantes masquées.
- Produces (`History`) :
  - `{ snapshot: Snapshot; results: Results[]; showing: number | null; pending: Pending | null; nextKey: number; loading: boolean }`
  - `showing` est la clé des résultats affichés, ou `null` quand c'est la page courante de WebKit.
- Produces (`Pending`) :
  - `{ kind: "page"; id: number }` : déplacement vers une page.
  - `{ kind: "anchor"; key: number }` : retour à des résultats, WebKit ramené sur l'ancre.
  - `{ kind: "leave" }` : navigation demandée depuis des résultats.
- Produces (`Entry`) : `{ kind: "page"; id: number; url: string; title: string | null } | { kind: "results"; key: number; query: string; page: SearchPage }`
- Produces (fonctions) :
  - `EMPTY_HISTORY`
  - `entries(h): Entry[]` : ordre affiché ; `about:blank` et les pages de `cut` sont exclues.
  - `position(h): number` : index dans `entries(h)`, `-1` si aucune.
  - `current(h): Entry | null`
  - `canGo(h, delta: -1 | 1): boolean`
  - `onSnapshot(h, s): History`
  - `addResults(h, query, page): History`
  - `leave(h): History`
  - `move(h, delta): { history: History; goTo: number | null }`
  - `setLoading(h, loading): History`
- Removes : `reduce`, `HistoryEvent`, `moving`.

Règles, dont les tests reprennent chaque ligne :
- **`entries`** : les pages de `snapshot.items` dans l'ordre. Chaque `Results` est placé juste après sa page d'ancre, dans l'ordre de création. Les `Results` d'ancre `null` viennent en tête.
- **`addResults`.** Depuis la position courante :
  - Elle supprime les `Results` placés après la position courante, sur la même ancre ou sur une page coupée.
  - `cut` reçoit les ids des pages qui suivent l'ancre dans `snapshot`.
  - L'ancre est l'id de la page courante de WebKit, ou `null` si la liste est vide.
  - `showing` prend la nouvelle clé, `pending` est remis à `null`.
- **`onSnapshot`** : elle enregistre la liste reçue, puis :
  - supprime les `Results` dont l'ancre n'est plus dans `items` ;
  - retire de `cut` les ids disparus.
  - Si `pending` est accompli, il est remis à `null`. Accompli veut dire : page courante d'id `pending.id` ; page courante égale à l'ancre de `pending.key` ; ou, pour `leave`, page courante différente de celle d'avant.
  - Sinon, si l'id de la page courante a changé sans `pending` :
    - si `showing` est non nul, les résultats affichés sont **réancrés** sur la nouvelle page courante ;
    - sinon rien : `showing` reste `null`, la page s'affiche.
  - Pour `leave` accompli : `showing = null`.
- **`move`.** La cible est `entries[position ± 1]` :
  - **Page cible déjà courante dans WebKit** : `showing = null`, `goTo = null`.
  - **Autre page** : `pending = {page, id}`, `goTo = id`, `showing = null`.
  - **Résultats dont l'ancre est courante dans WebKit (ou `null`)** : `showing = key`, `goTo = null`.
  - **Autres résultats** : `showing = key`, `pending = {anchor, key}`, `goTo = ancre`.
- **`leave`** : `pending = {kind: "leave"}`. Elle est appelée avant toute navigation (adresse, carte, repli DuckDuckGo) lancée pendant que des résultats sont affichés.

- [ ] **Step 1 : Tests (`model.test.ts`)**, avec un assistant `snap(ids[], current)` et des URL `https://p<id>/`.
  - **Pages seules** : `[1,2,3]` courant 2 → `entries` de 3 pages, `position == 1`, `canGo(-1)` et `canGo(1)` vrais.
  - **`about:blank` caché** : `[1(about:blank), 2]` courant 0 → `entries` = `[page 2]`, `position == -1`.
  - **Résultats ancrés** : sur `[1]` courant 0, `addResults("rust")` → `entries` = `[p1, R]`, `current` = résultats, `canGo(-1)` vrai.
  - **Ouvrir une carte** : depuis là, `leave`, puis snapshot `[1,2]` courant 1 → `entries` = `[p1, R, p2]`, `current` = page 2, `showing == null`.
  - **Précédent vers les cartes** : depuis p2, `move(-1)` → `showing == R.key`, `goTo == 1`, `pending.kind == "anchor"`. Puis snapshot `[1,2]` courant 0 → `pending == null` et les résultats restent affichés.
  - **Suivant depuis les cartes** : `move(1)` → `goTo == 2`, `showing == null`.
  - **Retour souris** (vigilance 5) : `[p1, R, p2]` sur p2, snapshot `[1,2]` courant 0 sans `pending` → `current` = page 1, pas les résultats.
  - **Réancrage** (vigilance 5) : résultats affichés ancrés sur 1, snapshot `[1,3]` courant 1 sans `pending` → les résultats restent affichés, `anchor == 3`.
  - **Suite coupée** : `[1,2,3]` courant 0, `addResults` → `entries` = `[p1, R]`, `canGo(1)` faux. Puis `leave` et snapshot `[1,4]` courant 1 → `[p1, R, p4]`.
  - **Coupure des résultats** : `R1` puis, depuis `R1`, `addResults("b")` → `[p1, R1, R2]`. `move(-1)` vers `R1`, puis `addResults("c")` → `[p1, R1, R3]`.
  - **Ancre disparue** : snapshot sans l'ancre → les résultats correspondants sont supprimés.
  - **Windows** : snapshot vide tout du long, `addResults("a")` puis `addResults("b")`. Ancres `null`, `entries` = `[Ra, Rb]` : la seconde recherche part de `Ra`, rien n'est coupé. `move(-1)` → `goTo == null`, `showing == Ra.key`.
- [ ] **Step 2** : `npx vitest run src/browser/model.test.ts`. Attendu : échec.
- [ ] **Step 3** : implémenter dans `model.ts`.
- [ ] **Step 4** : `npx vitest run src/browser/model.test.ts && npx tsc --noEmit`. Attendu : tests verts. `tsc` peut encore échouer dans le store, qui sera réécrit en tâche 4 : ne committer qu'avec la tâche 4 si c'est le cas, et le noter au suivi.
- [ ] **Step 5** : commit `feat: Historique fusionné pages WebKit et résultats` (avec la tâche 4 si `tsc` l'exige).

### Task 4 : Store, événements et API

**Files :**
- Modify : `src/browser/api.ts`, `src/browser/browser-store.ts`, `src/browser/init.ts`, `src/browser/browser-store.test.ts`
- Create : `src/browser/search-api.ts` (types `Card`, `SearchPage`, `SearchErrorKind`, `webSearch`, `braveKeySet`, `braveKeyDelete`, `braveKeyHas`)

**Interfaces :**
- Consumes : commandes des tâches 1 et 2, modèle de la tâche 3.
- Produces (`api.ts`) : `goTo(id)`, `stop()`. `BrowserEventName` gagne `"history"` et perd `"url"`.
- Produces (store, gardés) : `supported`, `mediaOff`, `crashed`, `addressFocus`, `created`, `pending`, `open`, `back`, `forward`, `reload`, `external`, `setMediaOff`, `setCrashed`, `focusAddress`.
- Produces (store, nouveaux) :
  - `history: History` (nouveau type)
  - `searching: boolean`
  - `notice: string | null` : ligne de repli
  - `searchWeb(query): Promise<void>` : Brave
  - `openResult(url, external: boolean): Promise<void>`
  - `onSnapshot(s)`, `setLoading(b)`
- Produces (`REMAINING_KEY`) : `"quartz.search.remaining"`.

Comportement :
- **`open(input)`** :
  - adresse → `leave` si des résultats sont affichés, puis `go(url)` ;
  - recherche → `searchWeb`.
- **`searchWeb(q)`** :
  - **Avant l'appel.** Elle incrémente un compteur de requête et passe `searching = true`. Si une page existe, `api.stop()`. Sinon, si la page intégrée est disponible, `pending = "about:blank"`, pour créer la page qui servira d'ancre.
  - **Appel.** `webSearch(q, navigator.language)`.
  - **Réponse ignorée** si une requête plus récente est partie (vigilance 4).
  - **Succès** : `addResults` ; `remaining` enregistré s'il est non nul ; `notice = null`.
  - **Échec** : `notice` = la ligne de repli correspondant au `kind`, puis `leave` si des résultats sont affichés, puis `go(searchUrl(q))`.
  - **Dans tous les cas** : `searching = false`.
- **`openResult(url, external)`** :
  - `external`, ou page intégrée non disponible → `openUrl(url)` ;
  - sinon `leave`, puis `go(url)`.
- **`back` / `forward`** : `move`, puis `api.goTo(goTo)` si non nul.
- **`reload`** : sans effet sur des résultats.
- **`external`** : sur des résultats → `openUrl(searchUrl(query))`.
- **`notice`** est remis à `null` à chaque `open`, `searchWeb` ou déplacement.
- **`init.ts`** :
  - `history` → `onSnapshot` ;
  - `loading` → `setLoading` ; à la fin d'un chargement, `quartz.browser.last` est enregistré, sauf `about:blank`.

- [ ] **Step 1 : Tests (`browser-store.test.ts`, API simulées)**
  - **Succès Brave** : `searchWeb("rust")` → `current` est l'entrée de résultats ; `localStorage` `quartz.search.remaining` vaut `{"n":912,…}`.
  - **Échec `quota`** : `api.navigate` est appelé avec `searchUrl("rust")` et `notice == "Résultats DuckDuckGo : quota Brave atteint"`. Une ligne par `kind`, test paramétré.
  - **Deux recherches** (vigilance 4) : la première répond après la seconde → seules les cartes de la seconde existent.
  - **Recherche sans page créée** : `pending == "about:blank"`.
  - **Arrêt du chargement** : une recherche avec une page existante appelle `api.stop`.
  - **Précédent vers des résultats** : `api.goTo` est appelé avec l'ancre.
  - **Sur des résultats** :
    - `reload` → `api.reload` n'est pas appelé ;
    - `external` → `openUrl(searchUrl(q))`.
  - **Page intégrée non disponible** : `openResult(url, false)` → `openUrl(url)` ; une recherche en échec → `openUrl(searchUrl(q))`.
- [ ] **Step 2** : `npx vitest run src/browser`. Attendu : échec.
- [ ] **Step 3** : implémenter.
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert. Adapter les tests du fournisseur de palette si les noms changent : il appelle déjà `searchWeb` et `open`.
- [ ] **Step 5** : commit `feat: Recherche Brave et repli DuckDuckGo dans le navigateur`.

### Task 5 : Cartes de résultats dans la vue

**Files :**
- Create : `src/browser/SearchResults.tsx`, `src/browser/SearchResults.test.tsx`
- Modify : `src/browser/BrowserView.tsx`, `src/browser/BrowserView.test.tsx`

**Interfaces :**
- Produces : `SearchResults({ query, page }: { query: string; page: SearchPage })`.
- Consumes : store de la tâche 4.

Comportement :
- **Cartes** : une liste ; chaque carte est un bouton accessible (nom = titre) qui montre le titre, le site et l'extrait. Les segments `strong` sont en `<mark>` stylé prasiolite discret. Aucun `dangerouslySetInnerHTML`.
- **Clavier** : la première carte a le focus au montage. `↑`/`↓` changent de carte ; `Entrée` ou clic → `openResult(url, false)` ; `Ctrl+Entrée` → `openResult(url, true)`.
- **Sans carte** : « Aucun résultat pour « <requête> » ».
- **Barre d'adresse** : sur des résultats, elle affiche la requête et « Recharger » est désactivé.
- **Page native** : elle est masquée (`api.hide`) tant que l'entrée courante est des résultats, puis réaffichée (`api.show(null, rect)`) au retour sur une page.
- **Bande d'état** : par priorité, plantage, puis média coupé, puis `notice`, puis indication brève.
- **Chargement** : la barre de chargement suit aussi `searching`.

- [ ] **Step 1 : Tests**
  - **Extrait** (vigilance 2) : l'extrait `[("a<script>", false), ("b", true)]` s'affiche en texte `a<script>` et un `<mark>` « b ». Aucun élément `script` dans le DOM.
  - **Clavier** : `↓` déplace le focus vers la 2e carte ; `Entrée` appelle `openResult(url2, false)` ; `Ctrl+Entrée` appelle `openResult(url2, true)`.
  - **Sans carte** (vigilance 3) : `results` vide → « Aucun résultat pour « rust » ».
  - **`BrowserView` sur des résultats** :
    - l'adresse vaut la requête ;
    - le bouton « Recharger » est désactivé ;
    - `api.hide` est appelé, puis `api.show(null, …)` après retour sur une page.
  - **Repli** : `notice` s'affiche dans la bande d'état.
- [ ] **Step 2** : `npx vitest run src/browser`. Attendu : échec.
- [ ] **Step 3** : implémenter.
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Cartes de résultats de recherche`.

### Task 6 : Paramètres « Recherche web », docs

**Files :**
- Modify :
  - `src/settings/SettingsView.tsx`, `src/settings/SettingsView.test.tsx`
  - `src/app/shell-store.ts` (`SettingsGroupId` gagne `"recherche"`)
  - `src/palette/providers/settings.ts` : entrée `{ id: "recherche", title: "Recherche web", icon: Search, keywords: ["brave", "clé", "api", "web"] }`
  - `docs/comptes.md` : section « Brave Search » (création de la clé, carte demandée, environ 1 000 recherches par mois de crédit, où la coller)
  - `docs/plan.md` : 7b faite

**Interfaces :** consomme `braveKeySet`, `braveKeyDelete`, `braveKeyHas` et `REMAINING_KEY`.

Comportement :
- **Placement** : groupe `id="recherche"` titré « Recherche web », après « Chemins ».
- **Sans clé** : champ `type="password"` libellé « Clé Brave Search », bouton « Enregistrer » (désactivé si le champ est vide) et lien « Créer une clé » (ouvert par `openUrl`).
- **Avec clé** : texte « Clé enregistrée » et bouton « Supprimer » ; le champ n'est pas prérempli, puisque la clé ne revient jamais au front.
- **Recherches restantes** : « <n> recherches restantes ce mois-ci, au <date courte> » si `quartz.search.remaining` existe.
- **Erreurs** : une erreur du trousseau s'affiche dans l'alerte existante du haut des Paramètres.

- [ ] **Step 1 : Tests**
  - **Enregistrement** : saisie puis « Enregistrer » → `braveKeySet("abc")` est appelé, puis « Clé enregistrée » s'affiche.
  - **Suppression** : « Supprimer » → `braveKeyDelete` est appelé.
  - **Recherches restantes** : avec `quartz.search.remaining = {"n":912,"at":"2026-12-16T10:00:00Z"}` → « 912 recherches restantes ce mois-ci, au 16 déc. ».
  - **Palette** : `ids("brave")` contient `settings:recherche` (test des fournisseurs).
- [ ] **Step 2** : `npx vitest run src/settings src/palette`. Attendu : échec.
- [ ] **Step 3** : implémenter, puis mettre à jour les docs.
- [ ] **Step 4** : `npm test && npx tsc --noEmit && npm run lint`. Attendu : vert.
- [ ] **Step 5** : commit `feat: Clé Brave dans les Paramètres`.

### Task 7 : Essai manuel et PR

- [ ] **Step 1** : `npm run tauri build -- --debug --no-bundle`. Quitter Quartz depuis la barre système et le relancer.
- [ ] **Step 2 : Essai avec l'utilisateur.**
  - **Sans clé** : taper `tauri webview` dans la barre → DuckDuckGo s'affiche, avec « Résultats DuckDuckGo : pas de clé Brave ».
  - **Clé** (s'il en a une) : la coller dans Paramètres > Recherche web.
  - **Recherche Brave** : `tauri webview` → cartes ; `↓`/`Entrée` ouvre un résultat ; « Précédent » ramène aux cartes et « Suivant » à la page.
  - **Ouverture externe** : `Ctrl+Entrée` → navigateur système.
  - **Retour souris** sur une page ouverte depuis les cartes → la page d'avant.
  - **Sites qui réécrivent leur adresse** (github.com, l'ENT) : « Précédent » n'est plus bloqué.
  - **Palette** : « Rechercher sur le web : … » → cartes.
  - **Recherches restantes** affichées dans Paramètres.
  - **Ordre de la liste** : vérifier en journalisant si besoin que l'ordre de `nth_item` correspond bien à la navigation.
- [ ] **Step 3** : revue finale de la branche, corrections, puis `git push -u origin feature/etape-7b-recherche` et `gh pr create --base develop`, après validation de l'essai.
