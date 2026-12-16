# Étape 7 — Navigateur : design

> Date : 2026-12-16 · Statut : validé le 2026-12-16 · Plan 7a : [`etape-7a-navigateur.md`](etape-7a-navigateur.md)
> Spec générale : [`plan.md`](plan.md), §5.8 et risque « Webview intégrée » (§7). Découpage accepté par l'utilisateur : **7a** page intégrée, navigation, sessions ; **7b** recherche au style Quartz ; **7c** favoris + palette ; **7d** CSS par site. Un plan par sous-étape.

## 1. Intention

Ouvrir la doc, l'ENT et faire des recherches rapides **sans quitter l'overlay** : un navigateur léger dans la zone de contenu, dont les résultats de recherche ont le style de Quartz. *(plan.md §2 et §5.8.)*

## 2. Ce que l'essai a appris (branche `spike/webview`, jetable)

- Une page enfant (`Window::add_child`, feature Tauri `unstable`) s'affiche bien dans la zone de contenu ; **aucune lenteur** chez l'utilisateur (Hyprland, échelle 1,5) une fois le plantage ci-dessous réglé.
- **Plantage trouvé** : avec WebKitGTK 2.54.5, le processus de la page **plante** (`web-process-terminated: Crashed`, SIGABRT) dès qu'une page lit du média et que GStreamer n'a pas `autoaudiosink` (paquet `gst-plugins-good` absent). Prouvé : même page avec le média désactivé → chargée ; `gst-plugins-good` installé → chargée.
- **Piège** : dès qu'une page enfant existe, `get_webview_window("main")` renvoie `None` ; `overlay.rs` doit passer par `get_window` (type `Window`).
- Échelle : sous Wayland, GTK travaille à l'échelle entière 2 (Tauri convertit) ; les coordonnées logiques CSS de la zone de contenu suffisent.

## 3. Objectifs, non-objectifs, anti-objectifs

### Objectifs

**7a — Page intégrée**
- Une page web unique dans la zone de contenu de la section Navigateur : barre au style Quartz avec précédent, suivant, recharger, adresse (affiche l'URL courante, se met à jour en naviguant), indicateur de chargement, « Ouvrir dans le navigateur ».
- Saisie dans l'adresse : avec schéma → telle quelle ; ressemble à un domaine (un point, pas d'espace, ou `localhost[:port]`) → `https://` ajouté ; sinon → **recherche** (7b ; en 7a : page de résultats DuckDuckGo).
- **Sessions conservées** : cookies et stockage persistants d'un lancement à l'autre (se connecter une fois à l'ENT suffit).
- La page **survit** à l'overlay masqué et au changement de section (masquée, pas détruite) ; dernière URL rouverte au lancement suivant.
- Liens `target=_blank` et `window.open` : ouverts **dans la même page**.
- **Téléchargements** : enregistrés dans le dossier Téléchargements de l'utilisateur, indication brève « Téléchargé : <nom> ».
- **Média** : activé. Si le processus de la page plante, Quartz la recharge avec le média **désactivé pour le reste de la session** (tous les sites, jusqu'au redémarrage de Quartz) et affiche dans la barre, jusqu'au redémarrage, une ligne : « Média désactivé après un plantage : installez gst-plugins-good (Arch) ou gstreamer1.0-plugins-good (Ubuntu, Debian). » Plantage alors que le média est déjà coupé → message d'erreur + « Recharger », sans nouvel essai automatique. *Proposition acceptée ; « pour la session » : mon choix, pour qu'un site avec média ne plante pas une fois chacun.*
- **Clavier** : quand la page a le focus, `Ctrl+K` (palette), `Échap` (masquer Quartz), `Ctrl+L` (adresse), `Alt+←/→` (précédent/suivant), `F5`/`Ctrl+R` (recharger), `Ctrl+Shift+O` (ouvrir dans le navigateur système) restent à Quartz.
- **Superposition** : la page native est toujours au-dessus de l'interface React. Les résultats de la palette **remplacent** déjà la section (`Shell.tsx`) : la page est simplement masquée pendant une recherche, puis réaffichée. Rien d'autre de Quartz ne se dessine sur la zone de la page en 7a : l'indication brève et le bandeau de mise à jour sont placés hors de cette zone quand le Navigateur est affiché. *(La capture figée proposée d'abord est abandonnée : inutile avec cette mise en page ; à reconsidérer en 7c seulement si des menus doivent recouvrir la page.)*
- **Historique Quartz** : précédent/suivant parcourent un historique tenu par Quartz qui contient les pages **et** les résultats de recherche (7b) : ouvrir un résultat puis « Précédent » ramène aux cartes, sans nouvelle requête Brave. *(Choix de l'utilisateur.)* Il est conçu dès 7a (les entrées de résultats n'arrivent qu'en 7b) ; le relais clavier envoie `Alt+←/→` à cet historique.
- **Windows** : pas de machine pour tester (*réponse de l'utilisateur*). Sous Windows, la section Navigateur ouvre l'adresse ou la recherche dans le **navigateur système** (même barre, mêmes favoris, mêmes résultats Brave en cartes, `Entrée` → navigateur système), sans page intégrée ; le code de la page intégrée reste compilé pour Linux seulement. La CI construit toujours Windows.
- Paquets : dépendance `gst-plugins-good` (AUR) et `gstreamer1.0-plugins-good` (`.deb`) ; `docs/installation.md` mis à jour.

**7b — Recherche au style Quartz**
- Texte non-adresse dans la barre → Quartz interroge **Brave Search API** et affiche **ses propres cartes** (titre, site, extrait), navigables au clavier : `Entrée` ouvre dans Quartz, `Ctrl+Entrée` dans le navigateur système. *(Choix de l'utilisateur.)*
- **Repli DuckDuckGo** (`https://duckduckgo.com/?q=…` dans la page) : pas de clé, clé refusée, quota épuisé, erreur réseau. Une ligne discrète dit pourquoi (« Résultats DuckDuckGo : quota Brave atteint »). *(Choix de l'utilisateur.)*
- Palette : un élément « Rechercher sur le web : <texte> » pour tout texte saisi ; **l'appel à Brave ne part qu'à la validation**, jamais à la frappe (chaque requête est facturée).
- Paramètres > **Recherche web** : clé Brave (champ masqué, Enregistrer, Supprimer, lien vers la création de clé), recherches restantes ce mois-ci si Brave les renvoie.
- La clé est rangée dans le **trousseau système** (module `keyring` existant), par machine, jamais synchronisée ni exposée au front : l'appel part de Rust. *Ma proposition, acceptée.*

**7c — Favoris**
- Étoile dans la barre : ajoute ou retire la page courante (titre modifiable). Page d'accueil du Navigateur (aucune page ouverte) : barre de recherche + favoris en cartes.
- Palette : chaque favori est un élément (`Entrée` ouvre dans Quartz, `Tab` → navigateur système, copier l'URL).
- Synchronisés dans le compte (Firestore `users/{uid}/bookmarks`), comme les projets ; sans compte : message « Connectez-vous pour enregistrer des favoris ».

**7d — CSS par site**
- Paramètres > Navigateur (avancé) : liste de règles « domaine → CSS » (le domaine couvre ses sous-domaines), éditeur CodeMirror (mode CSS existant).
- CSS injecté au chargement des pages concernées ; modifié → appliqué au rechargement suivant.
- Synchronisé dans le compte (Firestore `users/{uid}/siteStyles`).

### Non-objectifs
- Onglets multiples, extensions, historique navigable, mode privé, gestion des mots de passe (plan.md §3 : « pas un vrai navigateur »).
- Remplacer le navigateur système : tout ce qui coince s'ouvre dehors en un raccourci.
- Bloqueur de publicité.

### Anti-objectifs
- **Exposer les commandes Tauri aux sites visités** : aucune page distante n'a accès à l'IPC de Quartz (pas de capacité `remote`). Le relais clavier passe par un moyen qui ne donne aucun pouvoir à la page (voir §5.2).
- **Brave interrogé sans action explicite** (frappe, aperçu) : chaque requête coûte.
- **Une page qui plante en boucle** ou laisse une zone vide sans explication.
- La clé Brave dans le front, dans Firestore ou dans un fichier de réglages.
- Le raccourci global qui ne masque plus Quartz parce qu'une page enfant existe (piège §2).

## 4. Contraintes

- Tauri 2 avec la feature `unstable` (multi-webview) ; page intégrée sous Linux (WebKitGTK 4.1) seulement, Windows passe par le navigateur système (pas de machine de test).
- Sous Linux, la lecture de média exige `gst-plugins-good` ; on ne peut pas l'installer depuis Quartz.
- Brave Search API : point d'accès `https://api.search.brave.com/res/v1/web/search?q=…`, en-tête `X-Subscription-Token` ; plus d'offre gratuite autonome (≈ 1 000 recherches/mois de crédit, puis 5 $ / 1 000, carte demandée) ; quota épuisé → HTTP 429 (ou 402), clé refusée → 401/403.
- CSP de la fenêtre principale inchangée (les appels Brave partent de Rust).
- Overlay transparent, Hyprland/Wayland : la page enfant suit la zone de contenu (position et taille en logique, à chaque redimensionnement).

## 5. Approches

### 5.1 Où vit la page
- **A. Page enfant dans la fenêtre de l'overlay** (`add_child`) — *retenue* : l'essai la valide (affichage, fluidité), elle suit l'overlay (masquage, écran).
- B. Fenêtre séparée (`WebviewWindow`) posée sur la zone — écartée : sous Wayland une fenêtre ne peut pas se positionner elle-même ; deux fenêtres à masquer/afficher ensemble.
- C. `<iframe>` dans l'interface — écartée : la plupart des sites (GitHub, ENT, Google) refusent l'affichage en iframe (`X-Frame-Options`).

### 5.2 Relais du clavier vers Quartz
- **A. Script injecté + navigation interceptée** — *ma proposition* : un script d'initialisation écoute les raccourcis de §3 et déclenche une navigation vers une adresse réservée (`quartz-key:<nom>`) ; le gestionnaire `on_navigation` de Rust la refuse et émet l'événement vers l'interface. Aucun accès IPC pour la page ; au pire un site peut simuler un raccourci de Quartz.
- B. IPC Tauri ouvert aux pages distantes — écartée (anti-objectif).
- C. Raccourcis globaux temporaires — écartée : inutilisable sous Wayland.

### 5.3 Ce qui passe au-dessus de la page
- **A. Masquer la page** pendant que la palette affiche ses résultats (ils remplacent déjà la section) — *retenue*.
- B. Capture figée affichée à la place de la page — abandonnée pour 7a (rien ne recouvre la page avec la mise en page actuelle).

## 6. Design

### 6.1 Rust
- Module `browser/` : création de la page (une seule, libellé `browser`), position/taille, affichage/masquage, navigation (`navigate`, précédent, suivant, recharger, arrêt), URL et titre courants (événements vers l'interface à chaque chargement), capture, ouverture système (plugin opener), téléchargements (`on_download` → dossier Téléchargements).
- Plantage : signal `web-process-terminated` → événement ; la logique (média actif → recharger sans média pour la session ; média déjà coupé → erreur) est une fonction pure testée (état → action).
- Données persistantes : dossier de données de la page sous le dossier de données de Quartz (cookies, stockage), même chemin d'un lancement à l'autre.
- `overlay.rs` passe à `get_window` (piège §2), avec un test.
- 7b : commande `web_search(query) -> Result<SearchPage, SearchError>` (appel Brave avec la clé du trousseau) ; `SearchError` distingue `NoKey`, `BadKey`, `Quota`, `Network` ; commandes de la clé (`set`, `delete`, `has`).

### 6.2 Interface
- `src/browser/` : store (URL, titre, chargement, historique Quartz pages + résultats avec sa position, résultats, erreurs, média coupé), barre, zone de la page (mesure la zone, informe Rust), page d'accueil (7c), cartes de résultats (7b).
- Détection adresse/recherche : fonction pure testée (§3).
- Superposition : page masquée tant que la palette affiche des résultats ; réaffichée ensuite.
- Palette : fournisseur `browser` (« Rechercher sur le web », favoris en 7c, « Ouvrir <adresse> » quand la saisie ressemble à une adresse).

### 6.3 Ce qui reste au constructeur
- Moyen exact de lire l'URL et le titre courants, et des états précédent/suivant (événements Tauri ou interrogation WebKit).
- Format exact des cartes de résultats, nombre de résultats (10 par défaut), libellés secondaires.
- Emplacement des réglages Navigateur dans Paramètres.

## 7. Ce que l'utilisateur fera lui-même
- Créer une clé Brave Search API (compte Brave, carte demandée) et la coller dans Paramètres > Recherche web (7b), s'il le souhaite.
