# Étape 7 — Navigateur : design

> Date : 2026-12-16 · Statut : validé le 2026-12-16 · Plan 7a : [`etape-7a-navigateur.md`](etape-7a-navigateur.md)
> Spec générale : [`plan.md`](plan.md), §5.8 et risque « Webview intégrée » (§7). Découpage accepté par l'utilisateur : **7a** page intégrée, navigation, sessions ; **7b** historique fidèle à la page (recherche Brave abandonnée le 2026-12-16) ; **7c** favoris + palette ; **7d** CSS par site. Un plan par sous-étape.

## 1. Intention

Ouvrir la doc, l'ENT et faire des recherches rapides **sans quitter l'overlay** : un navigateur léger dans la zone de contenu. *(plan.md §2 et §5.8 ; les résultats au style de Quartz, prévus au départ, sont abandonnés : l'API de recherche est payante.)*

## 2. Ce que l'essai a appris (branche `spike/webview`, jetable)

- Une page enfant (`Window::add_child`, feature Tauri `unstable`) s'affiche bien dans la zone de contenu ; **aucune lenteur** chez l'utilisateur (Hyprland, échelle 1,5) une fois le plantage ci-dessous réglé.
- **Plantage trouvé** : avec WebKitGTK 2.54.5, le processus de la page **plante** (`web-process-terminated: Crashed`, SIGABRT) dès qu'une page lit du média et que GStreamer n'a pas `autoaudiosink` (paquet `gst-plugins-good` absent). Prouvé : même page avec le média désactivé → chargée ; `gst-plugins-good` installé → chargée.
- **Piège** : dès qu'une page enfant existe, `get_webview_window("main")` renvoie `None` ; `overlay.rs` doit passer par `get_window` (type `Window`).
- Échelle : sous Wayland, GTK travaille à l'échelle entière 2 (Tauri convertit) ; les coordonnées logiques CSS de la zone de contenu suffisent.

## 3. Objectifs, non-objectifs, anti-objectifs

### Objectifs

**7a — Page intégrée**
- Une page web unique dans la zone de contenu de la section Navigateur : barre au style Quartz avec précédent, suivant, recharger, adresse (affiche l'URL courante, se met à jour en naviguant), indicateur de chargement, « Ouvrir dans le navigateur ».
- Saisie dans l'adresse : avec schéma → telle quelle ; ressemble à un domaine (un point, pas d'espace, ou `localhost[:port]`) → `https://` ajouté ; sinon → **recherche** : page de résultats DuckDuckGo dans la page.
- **Sessions conservées** : cookies et stockage persistants d'un lancement à l'autre (se connecter une fois à l'ENT suffit).
- La page **survit** à l'overlay masqué et au changement de section (masquée, pas détruite) ; dernière URL rouverte au lancement suivant.
- Liens `target=_blank` et `window.open` : ouverts **dans la même page**.
- **Téléchargements** : enregistrés dans le dossier Téléchargements de l'utilisateur, indication brève « Téléchargé : <nom> ».
- **Média** : activé. Si le processus de la page plante, Quartz la recharge avec le média **désactivé pour le reste de la session** (tous les sites, jusqu'au redémarrage de Quartz) et affiche dans la barre, jusqu'au redémarrage, une ligne : « Média désactivé après un plantage : installez gst-plugins-good (Arch) ou gstreamer1.0-plugins-good (Ubuntu, Debian). » Plantage alors que le média est déjà coupé → message d'erreur + « Recharger », sans nouvel essai automatique. *Proposition acceptée ; « pour la session » : mon choix, pour qu'un site avec média ne plante pas une fois chacun.*
- **Clavier** : quand la page a le focus, `Ctrl+K` (palette), `Échap` (masquer Quartz), `Ctrl+L` (adresse), `Alt+←/→` (précédent/suivant), `F5`/`Ctrl+R` (recharger), `Ctrl+Shift+O` (ouvrir dans le navigateur système) restent à Quartz.
- **Superposition** : la page native est toujours au-dessus de l'interface React. Les résultats de la palette **remplacent** déjà la section (`Shell.tsx`) : la page est simplement masquée pendant une recherche, puis réaffichée. Rien d'autre de Quartz ne se dessine sur la zone de la page en 7a : l'indication brève et le bandeau de mise à jour sont placés hors de cette zone quand le Navigateur est affiché. *(La capture figée proposée d'abord est abandonnée : inutile avec cette mise en page ; à reconsidérer en 7c seulement si des menus doivent recouvrir la page.)*
- **Historique** : celui de la page (WebKit) depuis la 7b ; en 7a, Quartz tenait sa propre liste (voir « 7b — Historique fidèle à la page »). Le relais clavier envoie `Alt+←/→` à cet historique.
- **Windows** : pas de machine pour tester (*réponse de l'utilisateur*). Sous Windows, la section Navigateur ouvre l'adresse ou la recherche dans le **navigateur système** (même barre, mêmes favoris), sans page intégrée ; le code de la page intégrée reste compilé pour Linux seulement. La CI construit toujours Windows.
- Paquets : dépendance `gst-plugins-good` (AUR) et `gstreamer1.0-plugins-good` (`.deb`) ; `docs/installation.md` mis à jour.

**7b — Historique fidèle à la page** *(le 2026-12-16, l'utilisateur abandonne Brave : « je veux pas me retrouver à payer sans faire gaffe, surtout si je donne l'outil à d'autres gens ». La recherche reste la page de résultats DuckDuckGo, comme en 7a.)*
- Problème corrigé (relevé à la revue de 7a) : un site qui réécrit son adresse (`replaceState`, redirection JavaScript ou `meta`, ENT/SSO) ou le bouton retour de la souris faisaient diverger l'historique tenu par Quartz de celui de la page, et « Précédent » pouvait rester bloqué.
- **L'historique de la page (WebKit) fait foi** : Quartz ne tient plus de liste. Rust envoie l'adresse et le titre courants et les états précédent/suivant possibles à chaque changement ; « Précédent »/« Suivant » (boutons, `Alt+←/→`) appellent `go_back`/`go_forward` de WebKit. Redirections, `replaceState`, `history.back()` des sites et bouton retour de la souris sont ainsi cohérents comme dans un vrai navigateur.
- Windows (pas de page intégrée) : précédent/suivant désactivés, tout s'ouvre dans le navigateur système (inchangé).
- Pas de cartes de résultats, pas de clé, pas de groupe « Recherche web » dans Paramètres.

**7c — Favoris** *(design précisé et validé le 2026-12-16)*
- **Barre** : boutons **Accueil** (maison) et **étoile** ajoutés ; ordre : Précédent, Suivant, Recharger, Accueil, adresse, étoile, Ouvrir dans le navigateur.
- **Accueil** *(choix de l'utilisateur : bouton dans la barre)* : écran posé par-dessus, pas une page de l'historique. Il masque la page native et affiche un grand champ « Rechercher ou saisir une adresse » et les favoris en cartes. Sur l'accueil, « Précédent » ramène à la page qu'on regardait (si une page existe), « Suivant » est désactivé ; ouvrir un favori ou une adresse le quitte. Au lancement, la dernière page se rouvre comme avant ; l'accueil n'apparaît seul que si aucune page n'a jamais été ouverte.
- **Étoile** : pleine si l'adresse de la page affichée est un favori. Clic sur une page non favorite → ajout avec le titre de la page, et le champ d'adresse devient un instant un champ « Titre » prérempli : `Entrée` enregistre le titre saisi, `Échap` garde celui d'origine. Clic sur une page favorite → retrait, indication « Retiré des favoris ». Aucun menu ni fenêtre au-dessus de la zone de la page (la page native se dessine par-dessus l'interface).
- **Cartes de l'accueil** : titre, site, pastille avec la première lettre (pas d'icône de site : il faudrait contacter chaque site). Clic → ouvre dans Quartz ; croix au survol → retrait ; clic sur le titre → renommage sur place. Dernier ajouté en premier.
- **Palette** : groupe « Favoris », recherche dans titres et adresses ; `Entrée` ouvre dans Quartz, `Tab` → navigateur système, action « Copier l'adresse ».
- **Compte** : synchronisés dans Firestore `users/{uid}/bookmarks` (`{ title, url, createdAt }`), comme les projets ; règles existantes suffisantes. Sans compte : l'étoile reste ; clic → « Connectez-vous pour enregistrer des favoris » ; l'accueil n'affiche que le champ.
- **Windows** : pas d'étoile (aucune page intégrée) ; accueil et palette identiques, les favoris s'ouvrent dans le navigateur système.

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
- **Une page qui plante en boucle** ou laisse une zone vide sans explication.
- Le raccourci global qui ne masque plus Quartz parce qu'une page enfant existe (piège §2).

## 4. Contraintes

- Tauri 2 avec la feature `unstable` (multi-webview) ; page intégrée sous Linux (WebKitGTK 4.1) seulement, Windows passe par le navigateur système (pas de machine de test).
- Sous Linux, la lecture de média exige `gst-plugins-good` ; on ne peut pas l'installer depuis Quartz.
- Brave Search API envisagée puis abandonnée (2026-12-16) : plus d'offre gratuite autonome (5 $ de crédit par mois, ≈ 1 000 recherches, puis facturé, carte demandée) ; l'utilisateur refuse tout risque de payer.
- CSP de la fenêtre principale inchangée.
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
- 7b : événement `browser://history` (adresse, titre, précédent/suivant possibles) et commandes `browser_back`, `browser_forward` (WebKit `go_back`/`go_forward`).

### 6.2 Interface
- `src/browser/` : store (adresse, titre, chargement, précédent/suivant possibles, erreurs, média coupé), barre, zone de la page (mesure la zone, informe Rust), page d'accueil (7c).
- Détection adresse/recherche : fonction pure testée (§3).
- Superposition : page masquée tant que la palette affiche des résultats ; réaffichée ensuite.
- Palette : fournisseur `browser` (« Rechercher sur le web », favoris en 7c, « Ouvrir <adresse> » quand la saisie ressemble à une adresse).

### 6.3 Ce qui reste au constructeur
- Moyen exact de lire l'URL et le titre courants, et des états précédent/suivant (événements Tauri ou interrogation WebKit).
- Emplacement des réglages Navigateur dans Paramètres.

## 7. Ce que l'utilisateur fera lui-même
- Rien pour la 7b (aucune clé : la recherche passe par DuckDuckGo).
