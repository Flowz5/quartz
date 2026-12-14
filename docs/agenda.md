# Étape 5a — Agenda (lecture et tâches) : design

> Date : 2026-12-14 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.6 (et §5.9, §5.10 pour les réglages et l'accès Google). Ce document la précise pour l'étape 5a.

## 1. Intention

Voir d'un coup d'œil, sans ouvrir Google Agenda, **ce qui arrive** (événements de tous les agendas) et **ce qui reste à faire** (tâches Google Tasks), et cocher une tâche finie. L'étape 5 est coupée en deux, *choix de l'utilisateur* :

- **5a (ce document) : lire et cocher.**
- **5b : écrire** — créer, modifier, supprimer événements et tâches, et créer un événement en langage naturel depuis la palette.

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- Section **Agenda** : vue **mois** par défaut, vue **semaine** avec créneaux horaires.
- **Tous les agendas** de l'utilisateur, chacun **affichable ou masquable** ; choix synchronisé avec le compte.
- **Tâches** : datées dans le calendrier, **colonne de tâches à droite** pour les retards et les tâches sans date. *Choix de l'utilisateur.*
- Tâches **cochables** (et décochables), barrées une fois faites ; le changement part vers Google.
- **Fiche de détail** d'un événement, en lecture seule, avec lien vers Google Agenda.
- **Affichage instantané** depuis un cache local, puis rafraîchissement en arrière-plan ; **hors ligne** lisible.

### Non-objectifs (5a)
- Créer, modifier, supprimer un événement ou une tâche (hors cocher) : **étape 5b**.
- Commandes de palette propres à l'agenda (`a`, événement en langage naturel) : **étape 5b**.
- Vue jour, vue année, vue liste, recherche dans les événements.
- Répondre à une invitation, voir les participants, les pièces jointes, Meet.
- Rappels et notifications.
- Emploi du temps de cours, ENT.

### Anti-objectifs (échec même si « ça marche »)
- Une section **lente à apparaître** : l'agenda doit s'afficher depuis le cache sans attendre le réseau.
- Une tâche affichée **cochée alors que Google ne l'a pas enregistrée** (ou l'inverse) sans que l'utilisateur le sache.
- Des couleurs Google brutes qui jurent avec Quartz.
- Un événement à la **mauvaise heure** ou au **mauvais jour** (fuseau, journée entière, tâche du jour décalée).

## 3. Contraintes

- Stack existante : Tauri 2, React 19, Zustand (`persist`), Tailwind 4 (`--q-*`), Vitest. Icônes `lucide-react`, **aucun emoji**, interface en français.
- **Accès Google** déjà en place (étape 2b) : `getGoogleAccessToken()` (`src/account/auth-api.ts`) renvoie un jeton valide, rafraîchi par Rust ; il rejette avec `{ code: "reconnect" }` si l'accès est perdu (et `useAuth.googleConnected` passe à `false`). Scopes déjà accordés : `calendar.events`, `calendar.readonly`, `tasks`.
- **CSP** : `connect-src` autorise déjà `https://*.googleapis.com` (Agenda : `www.googleapis.com/calendar/v3`, Tasks : `tasks.googleapis.com/tasks/v1`).
- **Réglages compte** : `AccountSettings` (`src/account/account-settings.ts`), document Firestore `users/{uid}/settings/account`, lu champ par champ avec valeurs par défaut.
- La barre de palette a le focus à l'ouverture de l'overlay : les raccourcis de l'agenda ne valent que lorsque le focus est dans la section.

## 4. Approches retenues

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Qui appelle Google | **Interface (fetch + jeton)** · Rust qui renvoie des données prêtes | **Interface** | Principe du projet (le maximum en TS) ; le jeton est déjà accessible. Risque : appel bloqué par la webview (origine) → **vérifié en premier** dans l'application ; repli : module HTTP de Tauri (`tauri-plugin-http`), même code d'appel. *Choix de l'utilisateur.* |
| Vues calendrier | **Faites maison** · FullCalendar / react-big-calendar | **Maison** | Peu de code, un seul style Quartz, pas de 150–300 Ko en plus, aucune contrainte pour la création en 5b. *Choix de l'utilisateur.* |
| Répétitions | Calcul local des règles · **dépliage par Google** | **Google** (`singleEvents=true`) | Aucun calcul de règles de répétition côté Quartz. |
| Dates | Bibliothèque de dates · **`Date` + `Intl`** | **Natif** | Suffit pour des grilles mois/semaine en heure locale ; affichage français par `Intl.DateTimeFormat("fr-FR")`. |
| Place des tâches | **Colonne à droite** · tâches datées seulement · colonne repliable | **Colonne à droite** | Tout visible d'un coup d'œil. *Choix de l'utilisateur.* |

## 5. Design

### 5.1 Écran

```
┌─ ‹ › Aujourd'hui   Décembre 2026      Agendas ▾   Mois │ Semaine ─┬─ Tâches ──────────┐
│ lu   ma   me   je   ve   sa   di                                │ En retard          │
│  1    2    3 …                                                  │ ○ Rendu TP réseau  │
│ ▌Cours  ▌Réunion 14:00  ○ Tâche datée   +3                      │   lun. 7 déc.      │
│ …                                                               │ Sans date          │
│                                                                 │ ○ Acheter câble    │
└─────────────────────────────────────────────────────────────────┴────────────────────┘
                                         Hors ligne · mis à jour il y a 2 h
```

- **En-tête** : précédent / suivant, « Aujourd'hui », titre de la période (« Décembre 2026 », ou « 7 – 13 déc. 2026 » en semaine), menu **Agendas**, bascule **Mois / Semaine** (mémorisée localement).
- **Clavier** (focus dans la section, hors champ de saisie) : `←` `→` période, `t` aujourd'hui, `m` mois, `s` semaine.
- **Aujourd'hui** mis en avant en **améthyste** (`#A98BE0`, couleur de la section).
- **Mois** : semaines du **lundi** au dimanche, toujours **6 lignes** ; jours hors du mois atténués. Dans un jour : journées entières, puis événements horaires (heure de début + titre), puis tâches ; au-delà de ce qui tient : « +N », qui bascule sur la **semaine** de ce jour.
- **Semaine** : bandeau du haut pour les **journées entières** et les **tâches datées** ; grille **0 h – 24 h**, défilée sur **8 h** à l'ouverture ; **trait de l'heure actuelle** ; événements qui se chevauchent **côte à côte** (§5.4).
- **Événement de plusieurs jours** : affiché sur chacun de ses jours (mois) ; en semaine, une journée entière s'étale dans le bandeau, un événement horaire est coupé à minuit et dessiné sur chaque jour.
- **Clic sur un événement** : **fiche** (popover) — titre, date et heures (ou « Toute la journée »), agenda, lieu, description (texte brut, liens cliquables ouverts dans le navigateur système), bouton **« Ouvrir dans Google Agenda »** (`htmlLink`). `Échap` ferme la fiche sans masquer Quartz.
- **Colonne Tâches** (≈ 240 px) : groupes **« En retard »** (échéance passée, non faite, plus ancienne d'abord) et **« Sans date »** ; s'il y a plusieurs listes, le nom de la liste en petit sous chaque tâche. Vide : « Rien en retard. »

### 5.2 Couleurs

- Chaque agenda prend la **couleur d'accent Quartz la plus proche** de sa couleur Google (`backgroundColor` de la liste d'agendas), parmi les 6 couleurs de `ACCENTS`, par distance dans l'espace RGB pondéré. Deux agendas peuvent partager une couleur.
- Événement : barre verticale de la couleur + fond de la couleur à faible opacité, texte `--q-text`.
- Tâches : icône cercle (`Circle` / `CircleCheck`), texte `--q-text` ; faites : barrées et atténuées.

### 5.3 Données et appels Google

- **Agendas** : `GET calendar/v3/users/me/calendarList` → `{ id, summary, backgroundColor, primary }`. Ordre : principal d'abord, puis alphabétique.
- **Événements** : pour chaque agenda affiché, `GET calendar/v3/calendars/{id}/events` avec `timeMin`, `timeMax`, `singleEvents=true`, `orderBy=startTime`, `maxResults=2500`, pages suivies (`nextPageToken`). Événements `status: "cancelled"` ignorés. Journée entière = `start.date` (fin **exclusive** chez Google) ; horaire = `start.dateTime`, affiché en heure locale.
- **Fenêtre chargée** : le mois affiché **et ses deux voisins** (en semaine : les mois touchés par la semaine et leurs voisins). Naviguer hors de la fenêtre la recharge.
- **Listes de tâches** : `GET tasks/v1/users/@me/lists`. **Tâches** par liste : non faites, toutes (`showCompleted=false`) ; faites, seulement celles terminées depuis le début de la fenêtre (`showCompleted=true`, `showHidden=true`, `completedMin`). Pages suivies.
- **Échéance d'une tâche** : Google ne garde que la date ; on lit **la partie `AAAA-MM-JJ`** de `due` telle quelle, sans conversion de fuseau.
- **Cocher** : `PATCH tasks/v1/lists/{liste}/tasks/{id}` avec `{ status: "completed" }` ; décocher : `{ status: "needsAction", completed: null }`. L'affichage change **tout de suite** ; en cas d'échec, la case **revient** à son état et un message bref l'explique (« Tâche non enregistrée : hors ligne »).
- **Jeton** : demandé à `getGoogleAccessToken()` à chaque série d'appels ; une réponse **401** → nouveau jeton et un seul nouvel essai.

### 5.4 Chevauchements (vue semaine)

Par jour : trier les événements horaires par début (puis fin la plus tardive d'abord), les regrouper en **grappes** d'événements qui se chevauchent de proche en proche, et dans chaque grappe placer chaque événement dans la **première colonne libre** ; largeur = largeur du jour / nombre de colonnes de la grappe. Durée affichée minimale : 20 minutes.

### 5.5 Agendas affichés

- Réglage **compte** : `AccountSettings.hiddenCalendars: string[]` et `hiddenTaskLists: string[]` (on stocke ce qui est **masqué**, donc un nouvel agenda ou une nouvelle liste est **affiché par défaut**). Valeur absente ou invalide → `[]`.
- Réglable dans **Paramètres › Comptes**, sous Google (liste à cocher des agendas puis des listes de tâches, avec leur couleur), et par le menu **Agendas** de l'en-tête (mêmes cases).
- Masquer un agenda le retire immédiatement de l'affichage ; afficher un agenda déclenche le chargement de ses événements.
- Sans compte connecté à Quartz (pas de Firestore) : la section affiche l'écran « Connecter Google » (§5.7), le réglage n'a donc pas besoin d'exister localement.

### 5.6 Cache et rafraîchissement

- **Cache local** (`localStorage`, clé `quartz.agenda`) : agendas, listes de tâches, tâches, événements **par mois** (`AAAA-MM`), date de dernière mise à jour, **identifiant du compte** (`uid`). Au plus **12 mois** gardés (les plus anciennement consultés sont retirés). Cache d'un autre compte ou déconnexion → vidé.
- **Ouverture de la section** : affichage immédiat du cache, puis rafraîchissement.
- **Rafraîchissement** : à chaque ouverture de l'overlay si la dernière mise à jour a plus de **1 minute**, puis toutes les **5 minutes** tant que l'overlay est visible et que la section Agenda est ouverte. Un rafraîchissement remplace la fenêtre chargée d'un bloc (pas d'affichage à moitié à jour).
- **Statut** discret en bas à droite de la section : « Mise à jour… », ou en cas d'échec réseau « Hors ligne · mis à jour il y a 2 h » (formulation relative française) ; rien quand tout va bien.

### 5.7 États

- **Pas de compte Quartz connecté** ou **Google non lié** : écran « Agenda Google non connecté » + bouton **« Connecter Google »** qui ouvre Paramètres › Comptes.
- **Accès perdu** (`reconnect`) : même écran, titre « Accès Google perdu », bouton **« Reconnecter Google »** ; le cache n'est plus affiché.
- **Réseau ou quota** : le cache reste affiché avec le statut « Hors ligne ».
- **Premier chargement sans cache** : squelette de la grille vide + « Chargement… ».

## 6. Tests

Logique pure testée unitairement : grilles de dates (6 semaines, lundi, changements d'heure), fenêtres chargées, lecture des réponses Google (journée entière à fin exclusive, `due` date seule, annulés), chevauchements, couleur la plus proche, découpage des événements sur plusieurs jours, formulation « il y a … ». Store : cache, fenêtre, rafraîchissement, coche optimiste et retour arrière, `reconnect`. Vues : Testing Library (navigation, bascule, fiche, colonne Tâches, menu Agendas, états). Le reste, à la main dans l'application.

## 7. Laissé à l'implémenteur

- Découpage des fichiers sous `src/agenda/`, noms internes, tailles et espacements exacts dans l'esprit des sections existantes.
- Animation éventuelle de la bascule mois / semaine (courte ou aucune).
- Formules exactes de pondération RGB pour la couleur la plus proche.
