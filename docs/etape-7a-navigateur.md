# Étape 7a — Navigateur : page intégrée : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** Une page web intégrée dans la section Navigateur (Linux), avec barre au style Quartz, historique Quartz, sessions persistantes, téléchargements, raccourcis relayés, repli média après plantage ; sous Windows, la section ouvre le navigateur système.

**Architecture :** Rust : module `browser/` (page enfant `Window::add_child`, feature Tauri `unstable`, Linux seulement) avec fonctions pures testées (action après plantage, chemin de téléchargement, raccourci relayé) et commandes ; événements `browser://…` vers l'interface. TS : `src/browser/` (fonctions pures adresse/recherche et historique, store `useBrowser`, vue `BrowserView`), fournisseur de palette `browser`.

**Stack :** existante + feature `unstable` de `tauri`, `webkit2gtk` et `gtk` (Linux, versions déjà tirées par Tauri : `=3.1.0`, `=0.19.0`).

**Spec :** [`docs/navigateur.md`](navigateur.md) (design validé le 2026-12-16), [`docs/plan.md`](plan.md) §5.8. Essai de référence : branche `spike/webview` (`src-tauri/src/spike.rs`), jetable.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français, couleur prasiolite `#8FCBA6`.
- Une seule page, libellé `browser`. Page intégrée **Linux seulement** (`cfg(target_os = "linux")`) ; ailleurs, les commandes de page ne sont pas compilées et `browser_supported()` renvoie `false`.
- Aucune capacité IPC pour les pages distantes (pas de `remote` dans `capabilities/`).
- Raccourcis relayés quand la page a le focus : `Ctrl+K` → `palette`, `Échap` → `hide`, `Ctrl+L` → `address`, `Alt+←` → `back`, `Alt+→` → `forward`, `F5` et `Ctrl+R` → `reload`, `Ctrl+Shift+O` → `external`. Adresse réservée : `quartz-key:<nom>`.
- Repli DuckDuckGo de la 7a : `https://duckduckgo.com/?q=<texte encodé>`.
- Textes : « Ouvrir dans le navigateur », « Média désactivé après un plantage : installez gst-plugins-good (Arch) ou gstreamer1.0-plugins-good (Ubuntu, Debian). », « La page a planté. », « Recharger », « Téléchargé : <nom> », « Téléchargement échoué : <nom> », « Rechercher sur le web : <texte> », « Ouvrir <adresse> », « Rechercher ou saisir une adresse ».
- Dernière page : `localStorage` `quartz.browser.last`.
- Données de la page (cookies, stockage) : `<app_local_data_dir>/browser`.
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/etape-7-navigateur` (existe, contient le design).

## Points de vigilance (revue)

1. **Redirections** (github.com → github.com/?locale=fr-fr) : une seule entrée d'historique ; « Précédent » ne ramène pas sur la page qui redirige aussitôt. Testé en tâche 2.
2. **Navigation dans une application à une page** (changement d'URL sans chargement) : nouvelle entrée, l'adresse suit. Testé en tâche 2.
3. **Plantage en boucle** : un second plantage média coupé n'entraîne aucun rechargement automatique. Testé en tâche 1.
4. **Fichier téléchargé déjà présent** : `rapport.pdf` → `rapport (1).pdf`, jamais d'écrasement. Testé en tâche 1.
5. **Raccourci global avec une page enfant** : `Ctrl+Super+Espace` masque et réaffiche toujours Quartz (piège `get_webview_window`). Vérifié en tâche 7.

---

### Task 1 : Module Rust `browser`

**Files :**
- Create : `src-tauri/src/browser/mod.rs` (commandes, création, événements), `src-tauri/src/browser/logic.rs` (fonctions pures + tests)
- Modify : `src-tauri/Cargo.toml` (feature `unstable` ; `webkit2gtk = "=3.1.0"`, `gtk = "=0.19.0"` sous Linux), `src-tauri/src/lib.rs`, `src-tauri/src/overlay.rs` (`get_webview_window` → `get_window`, type `Window`, comme le commit `03190cd` de l'essai)

**Interfaces :**
- `logic.rs` :
  - `pub enum CrashAction { ReloadWithoutMedia, ShowError }` ; `pub fn on_crash(media_enabled: bool) -> CrashAction`.
  - `pub fn download_path(dir: &Path, name: &str, exists: impl Fn(&Path) -> bool) -> PathBuf` : `name` nettoyé (séparateurs de chemin retirés ; vide → `telechargement`), puis `nom (1).ext`, `nom (2).ext`… jusqu'à un chemin libre.
  - `pub fn relayed_key(url: &str) -> Option<&str>` : `quartz-key:<nom>` avec `<nom>` dans `palette|hide|address|back|forward|reload|external` → `Some(nom)` ; sinon `None`.
  - `pub const KEY_SCRIPT: &str` : script d'initialisation qui, en phase de capture sur `keydown`, reconnaît les raccourcis des contraintes globales, appelle `preventDefault()` et fait `location.href = "quartz-key:<nom>"`.
- Commandes (`mod.rs`) : `browser_supported() -> bool` ; Linux seulement : `browser_show(url: Option<String>, x, y, w, h)` (crée la page au premier appel avec l'URL, sinon repositionne/affiche, et navigue si `url`), `browser_hide()`, `browser_navigate(url: String)`, `browser_reload()`, `browser_focus()`.
- Création : `WebviewBuilder` avec `data_directory(<app_local_data_dir>/browser)`, `initialization_script(KEY_SCRIPT)`, `on_navigation` (raccourci relayé → émet `browser://key` `{ name }` et refuse), `on_new_window` (refuse et navigue la page vers l'URL), `on_page_load` (émet `browser://loading` `{ loading: bool, url }`), `on_document_title_changed` (émet `browser://title`), `on_download` (Requested → destination `download_path(download_dir, nom)` ; Finished → émet `browser://download` `{ name, ok }`). Via `with_webview` (WebKitGTK) : `notify::uri` → émet `browser://url` `{ url }` ; `web-process-terminated` → `on_crash(media)` : `ReloadWithoutMedia` → `set_enable_media(false)`, recharger, émettre `browser://media-off` ; `ShowError` → émettre `browser://crashed`.

- [ ] **Step 1 : tests** `logic.rs` :
  - `plantage_media_actif_recharge` : `on_crash(true)` → `ReloadWithoutMedia` ; `on_crash(false)` → `ShowError`.
  - `telechargement_libre` : fichier absent → `dir/rapport.pdf`.
  - `telechargement_deja_present` : `rapport.pdf` et `rapport (1).pdf` existent → `rapport (2).pdf` ; sans extension `notes` → `notes (1)`.
  - `telechargement_nom_dangereux` : `../../x.sh` → reste dans `dir` (`x.sh`) ; `""` → `telechargement`.
  - `raccourci_relaye` : `quartz-key:palette` → `Some("palette")` ; `quartz-key:rm` et `https://x` → `None`.
- [ ] **Step 2 :** `cd src-tauri && cargo test -q browser` → échec.
- [ ] **Step 3 :** implémenter `logic.rs`, puis `mod.rs`, `overlay.rs`, `lib.rs`, `Cargo.toml`.
- [ ] **Step 4 :** `cargo test -q && cargo clippy -q -- -D warnings && cargo fmt --check` → passe.
- [ ] **Step 5 :** commit `feat: Page web intégrée côté Rust`.

### Task 2 : Adresse et historique (fonctions pures)

**Files :**
- Create : `src/browser/model.ts`, `src/browser/model.test.ts`

**Interfaces :**
- `export type Target = { kind: "url"; url: string } | { kind: "search"; query: string }` ; `export function toTarget(input: string): Target | null` : vide → `null` ; schéma (`^[a-z][a-z0-9+.-]*:`) → tel quel ; `localhost(:port)?(/…)?` ou un point sans espace (`[^\s]+\.[^\s]+`) → `https://` + texte ; sinon recherche.
- `export const searchUrl = (q: string) => "https://duckduckgo.com/?q=" + encodeURIComponent(q)`.
- `export type Entry = { kind: "page"; url: string; title?: string } | { kind: "results"; query: string }`.
- `export interface History { entries: Entry[]; index: number; loading: boolean; moving: boolean }` ; `EMPTY_HISTORY`.
- Réducteur `export function reduce(h: History, ev: HistoryEvent): History` avec `HistoryEvent` :
  - `{ type: "started"; url }` : si `moving` → `moving = false`, pas d'ajout ; sinon nouvelle entrée page après `index` (la suite est coupée), sauf si l'URL vaut celle de l'entrée courante. `loading = true`.
  - `{ type: "url"; url }` : pendant un chargement → remplace l'URL de l'entrée courante (redirection) ; hors chargement → nouvelle entrée (navigation sans rechargement), sauf URL identique.
  - `{ type: "finished"; url }` : remplace l'URL courante, `loading = false`.
  - `{ type: "title"; title }` : titre de l'entrée courante.
  - `{ type: "results"; query }` : nouvelle entrée résultats (utilisée en 7b).
  - `{ type: "move"; delta: -1 | 1 }` : `index += delta` si possible ; si la nouvelle entrée est une page, `moving = true`.
- `canGo(h, delta): boolean`, `current(h): Entry | null`.

- [ ] **Step 1 : tests** `model.test.ts` :
  - `toTarget` : `""`→`null` ; `https://x.fr/a`→url telle quelle ; `doc.rust-lang.org`→`https://doc.rust-lang.org` ; `localhost:1420`→`https://localhost:1420` ; `tauri multiwebview`→recherche ; `a.b c`→recherche ; `file:///tmp/x`→url.
  - `redirection_une_entree` : started `github.com`, url `github.com/?locale=fr-fr`, finished → une entrée, URL finale.
  - `spa_nouvelle_entree` : après finished, url `…/issues` → deux entrées, index 1.
  - `precedent_puis_lien_coupe_la_suite` : A, B, move −1, started C → entrées A, C.
  - `precedent_sans_doublon` : A, B, move −1 → `moving`, started A → toujours deux entrées, index 0.
  - `resultats_dans_l_historique` : results « q », started A, move −1 → entrée courante `results`, `moving` reste faux.
  - `limites` : `canGo` faux au début et à la fin ; move hors limites sans effet.
- [ ] **Step 2 :** `npx vitest run src/browser/model.test.ts` → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** test → passe.
- [ ] **Step 5 :** commit `feat: Adresse et historique du navigateur`.

### Task 3 : Store et événements

**Files :**
- Create : `src/browser/api.ts`, `src/browser/browser-store.ts`, `src/browser/browser-store.test.ts`, `src/browser/init.ts`
- Modify : `src/main.tsx` (`initBrowser()`)

**Interfaces :**
- `api.ts` : `supported()`, `show(url: string | null, rect)`, `hide()`, `navigate(url)`, `reload()`, `focusPage()` (invocations des commandes de la tâche 1) ; `onBrowserEvent(name, cb)` (écoute `browser://<name>`).
- `useBrowser` (zustand) : état `supported: boolean | null`, `history: History`, `mediaOff: boolean`, `crashed: boolean`, `addressFocus: number` (compteur pour donner le focus à l'adresse) ; actions :
  - `open(input: string)` : `toTarget` ; Linux → `navigate` (recherche → `searchUrl`) et `localStorage["quartz.browser.last"]` ; non supporté → `openUrl` du plugin opener.
  - `back()`, `forward()` : `reduce(move)` puis, si l'entrée devient une page, `navigate(url)`.
  - `reload()` : `crashed = false` puis `api.reload()`.
  - `external()` : `openUrl` de l'URL courante.
  - `apply(ev: HistoryEvent)` ; `setMediaOff()`, `setCrashed()`.
- `init.ts` : `initBrowser(): () => void` — lit `supported()` ; branche `browser://loading` → `started`/`finished`, `url`, `title`, `media-off`, `crashed`, `download` → `usePalette.getState().showFlash("Téléchargé : <nom>" | "Téléchargement échoué : <nom>")`, `key` → `palette` : focus de la palette (comme `Ctrl+K`), `hide` : `hideOverlay()`, `address` : `addressFocus++`, `back`/`forward`/`reload`/`external` : actions du store.

- [ ] **Step 1 : tests** `browser-store.test.ts` (api, opener et overlay simulés) :
  - `ouvrir_une_adresse` : `open("doc.rust-lang.org")` → `navigate("https://doc.rust-lang.org")`, dernière page enregistrée.
  - `ouvrir_une_recherche` : `open("tauri webview")` → `navigate` de l'URL DuckDuckGo.
  - `sans_page_integree` : `supported = false`, `open("x.fr")` → `openUrl("https://x.fr")`, aucun `navigate`.
  - `precedent_vers_une_page` : après A, B → `back()` → `navigate(A)` ; `forward()` → `navigate(B)`.
  - `recharger_apres_plantage` : `setCrashed()`, `reload()` → `crashed` faux, `api.reload` appelé.
  - `evenements` (via `initBrowser` et des écouteurs simulés) : `key` `hide` → `hideOverlay` ; `download` ok → flash « Téléchargé : a.pdf » ; `media-off` → `mediaOff`.
- [ ] **Step 2 :** `npx vitest run src/browser` → échec.
- [ ] **Step 3 :** implémenter ; `initBrowser()` dans `main.tsx`.
- [ ] **Step 4 :** `npm test && npx tsc --noEmit && npm run lint` → passe.
- [ ] **Step 5 :** commit `feat: État du navigateur et événements de la page`.

### Task 4 : Vue Navigateur

**Files :**
- Create : `src/browser/BrowserView.tsx`, `src/browser/BrowserView.test.tsx`
- Modify : `src/app/SectionView.tsx` (`browser` → `<BrowserView />`), `src/app/Shell.tsx` (l'indication brève flottante n'est pas dessinée quand la section Navigateur est affichée)

**Interfaces :**
- Barre : précédent, suivant (désactivés selon `canGo`), recharger (icône `RotateCw`), champ d'adresse (affiche l'URL de l'entrée courante ; `Entrée` → `open` ; espace réservé « Rechercher ou saisir une adresse » ; reçoit le focus quand `addressFocus` change), indicateur de chargement (fine barre prasiolite sous la barre), bouton « Ouvrir dans le navigateur » (`ExternalLink`).
- Zone de la page : `div` mesurée par `ResizeObserver` → `api.show(null, rect)` (première fois : dernière page ou rien) ; taille nulle (section masquée pendant une recherche) → `api.hide()` ; démontage → `api.hide()`. Sans page encore ouverte : page d'accueil simple (champ centré « Rechercher ou saisir une adresse »), la page native reste masquée.
- Bande d'état en bas (une ligne, hors de la zone de la page) : indication brève (`usePalette.flash`), ligne média coupé, ou « La page a planté. » + « Recharger ».
- Non supporté (Windows) : barre et page d'accueil seulement ; `open` ouvre dans le navigateur système.

- [ ] **Step 1 : tests** `BrowserView.test.tsx` (api simulée, `ResizeObserver` simulé) : `Entrée` dans l'adresse appelle `open` ; précédent désactivé sans historique ; URL courante affichée ; `crashed` → « La page a planté. » et « Recharger » appelle `reload` ; `mediaOff` → ligne média ; taille nulle → `hide` ; démontage → `hide` ; non supporté → aucun `show`.
- [ ] **Step 2 :** `npx vitest run src/browser` → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** `npm test && npx tsc --noEmit && npm run lint` → passe.
- [ ] **Step 5 :** commit `feat: Vue Navigateur`.

### Task 5 : Palette

**Files :**
- Create : `src/palette/providers/browser.ts`, `src/palette/providers/browser.test.ts`
- Modify : `src/palette/providers/index.ts`

**Interfaces :**
- `browserProvider: Provider` (`id: "browser"`, `group: "Web"`) ; `search(text)` : texte non vide → élément volatil « Rechercher sur le web : <texte> » (icône `Search`, couleur prasiolite) ; si `toTarget` donne une URL → élément « Ouvrir <adresse> » en premier (icône `Globe`). Action principale : `setSection("browser")` puis `useBrowser.getState().open(...)` ; secondaire « Ouvrir dans le navigateur » (navigateur système).
- Placé en fin de registre (ne passe pas devant les résultats locaux).

- [ ] **Step 1 : tests** : `"tauri webview"` → un élément de recherche ; `"doc.rust-lang.org"` → « Ouvrir … » puis recherche ; exécution → section `browser` et `open` appelé ; `""` → rien.
- [ ] **Step 2 :** test → échec. **Step 3 :** implémenter. **Step 4 :** `npm test && npx tsc --noEmit && npm run lint` → passe.
- [ ] **Step 5 :** commit `feat: Recherche web et adresses dans la palette`.

### Task 6 : Paquets et documentation

**Files :**
- Modify : `src-tauri/tauri.conf.json` (`bundle.linux.deb.depends: ["gstreamer1.0-plugins-good"]`, `bundle.linux.rpm.depends: ["gstreamer1-plugins-good"]`), `packaging/aur/PKGBUILD` (`depends` + `gst-plugins-good` et `libayatana-appindicator`, ce dernier étant exigé par le `.deb` de la 0.1.0) puis `.SRCINFO`, `docs/installation.md` (paquet GStreamer : installé automatiquement par les paquets, à installer à la main avec l'AppImage), `docs/plan.md` (étape 7 : lien vers le design et ce plan)

- [ ] **Step 1 :** modifications ; `node -e "JSON.parse(require('fs').readFileSync('src-tauri/tauri.conf.json','utf8'))"` → sans erreur ; `cd packaging/aur && makepkg --printsrcinfo > .SRCINFO` → sans erreur.
- [ ] **Step 2 :** commit `docs: Dépendance GStreamer et navigateur dans la documentation`.

### Task 7 : Essai manuel (avec l'utilisateur)

- [ ] `npm run tauri build -- --debug --no-bundle`, puis l'utilisateur vérifie : GitHub et une page avec vidéo s'affichent et défilent sans lenteur ; adresse, recherche (DuckDuckGo), précédent/suivant (redirection GitHub incluse) ; connexion à un site, Quartz relancé → toujours connecté ; `Ctrl+K`, `Échap`, `Ctrl+L`, `Alt+←` avec le focus dans la page ; un téléchargement → fichier dans Téléchargements + indication ; recherche dans la palette sur le Navigateur → la page se masque puis revient ; **raccourci global** `Ctrl+Super+Espace` : masque et réaffiche Quartz avec la page ouverte ; dernière page rouverte au lancement.
- [ ] Une fois validé : pousser la branche et ouvrir la PR vers `develop`.
