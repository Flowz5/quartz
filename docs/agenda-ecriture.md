# Étape 5b — Agenda (écriture) : design

> Date : 2026-12-14 · Statut : en attente de validation
> Spec générale : [`plan.md`](plan.md), §5.4 (préfixe `e`) et §5.6. Suite de [`agenda.md`](agenda.md) (étape 5a, lecture).

## 1. Intention

Après l'étape 5a, l'agenda se lit et les tâches se cochent. L'étape 5b permet d'**écrire** depuis Quartz : créer, modifier, supprimer un événement ou une tâche, et surtout **créer au clavier en une phrase** depuis la palette (`e maths demain 14h-16h salle B12`). Tout part directement vers Google.

## 2. Objectifs, non-objectifs, anti-objectifs

### Objectifs
- **Créer** un événement ou une tâche par un clic sur un jour (vue mois) ou une heure (vue semaine), date et heure déjà remplies.
- **Modifier** et **supprimer** un événement depuis sa fiche ; une tâche depuis sa propre fiche.
- **Fiche-formulaire** : la fiche de lecture passe en mode formulaire. *Choix de l'utilisateur.*
- Événement répété : **seulement cette occurrence**, avec un lien pour modifier la série dans Google. *Choix de l'utilisateur.*
- **Palette `e`** : événement ou tâche en langage naturel, avec aperçu avant validation.

### Non-objectifs
- Modifier ou supprimer **toute une série** ; créer un événement répété.
- Glisser-déposer pour déplacer ou étirer un événement.
- Invités, réponses aux invitations, rappels, Meet, pièces jointes, couleur propre à un événement.
- Déplacer une tâche d'une liste à une autre après sa création (la liste se choisit à la création seulement).
- Sous-tâches, ordre des tâches.

### Anti-objectifs (échec même si « ça marche »)
- **Une saisie perdue** : un enregistrement refusé ferme le formulaire ou efface ce qui a été tapé.
- **Un événement créé au mauvais jour ou à la mauvaise heure** sans que l'aperçu l'ait montré.
- Une suppression sans confirmation.
- Une modification proposée sur un agenda en lecture seule, qui échoue ensuite.

## 3. Contraintes

- Existant de l'étape 5a : `src/agenda/` (client `google.ts`, store `agenda-store.ts`, `EventCard.tsx`, `TaskItem.tsx`, vues mois et semaine). Scope `calendar.events` et `tasks` déjà accordés.
- Fournisseurs de palette (`src/palette/types.ts`) : `search(text, ctx, forced)` peut être asynchrone ; `primary` / `secondary` sont les actions `Entrée` / `Tab` ; `showFlash` pour la confirmation.
- Aucun emoji, interface en français, raccourcis existants (`Échap` ne masque pas Quartz quand un formulaire est ouvert).

## 4. Approches retenues

| Décision | Options | Choix | Pourquoi |
|---|---|---|---|
| Séries | **Cette occurrence** · Occurrence ou série · Rien dans Quartz | **Cette occurrence** | Cas courant (salle changée, cours annulé) ; la série se modifie dans Google. *Choix de l'utilisateur.* |
| Formulaire | **Fiche qui devient formulaire** · création rapide sur place + formulaire | **Fiche-formulaire** | Une seule façon de créer à l'écran ; la palette couvre la vitesse. *Choix de l'utilisateur.* |
| Lecture des phrases | **`chrono-node` (fr)** · analyseur maison | **`chrono-node`**, chargé à la demande | Essayé sur des phrases types : comprend « demain 14h-16h », « de 14h à 16h », « vendredi », « le 18 décembre à 9h30 », « 12/01 10h », « lundi prochain », « dans 2 jours à 15h ». **« après-demain » est lu comme « demain »** : corrigé avant analyse. Import dynamique (comme mathjs). *Choix de l'utilisateur.* |
| Enregistrement | Optimiste · **attendre Google** | **Attendre Google** | Un formulaire refusé reste ouvert avec sa saisie ; pas de retour arrière visuel. |

## 5. Design

### 5.1 Fiche-formulaire (événement)

```
┌──────────────────────────────────────────┐
│ [ Événement | Tâche ]                  × │   ← bascule seulement à la création
│ Titre  [ Maths                         ] │
│ ☐ Toute la journée                       │
│ [lun. 7 déc. 2026]  [14:00] → [16:00]    │   ← journée entière : date début → date fin
│ Agenda [● Fac               ▾]           │
│ Lieu   [ B12                           ] │
│ Description [                          ] │
│ Occurrence d'une série · Modifier la série dans Google Agenda
│                 Annuler   [ Enregistrer ]│
└──────────────────────────────────────────┘
```

- **Ouverture** :
  - clic sur une case vide d'un jour (vue mois) → création, journée entière ce jour-là ;
  - clic sur un créneau vide (vue semaine) → création de l'heure cliquée (arrondie à la demi-heure inférieure) à +1 h ;
  - « Modifier » dans la fiche d'un événement → même formulaire, rempli ;
  - `Tab` sur la ligne d'aperçu de la palette `e` → formulaire rempli avec l'analyse.
- **Champs** : titre (obligatoire : vide → message « Titre requis »), toute la journée, date(s) et heures (`<input type="date">` / `type="time"`), agenda (seulement ceux où l'on peut écrire), lieu, description (texte brut).
- **Contrôles** : fin ≤ début → « La fin doit être après le début » ; pour une journée entière, la date de fin est **incluse** à l'écran (Google reçoit le lendemain, fin exclusive).
- **Agenda par défaut** : le dernier choisi sur cette machine s'il est toujours modifiable, sinon l'agenda principal.
- **Agenda d'un événement existant** : non modifiable (pas de déplacement d'un agenda à l'autre) — affiché en lecture.
- **Clavier** : `Ctrl+Entrée` enregistre, `Échap` annule (sans masquer Quartz), focus sur le titre à l'ouverture.
- **Enregistrement** : bouton « Enregistrer » → « Enregistrement… », champs désactivés ; succès → fiche fermée, élément mis à jour dans l'affichage tout de suite, rafraîchissement en arrière-plan ; échec → formulaire **gardé tel quel**, message sous les boutons (message de Google, ou « Hors ligne »).

### 5.2 Lecture seule et séries

- Un agenda est **modifiable** si son `accessRole` Google est `owner` ou `writer`. Sinon : pas de « Modifier » ni « Supprimer » dans la fiche, pas de création dans cet agenda.
- Si aucun agenda n'est modifiable : le clic sur un jour ou une heure ne fait rien ; la palette `e` propose seulement les tâches.
- Un événement avec `recurringEventId` est une **occurrence** : la fiche l'indique (« Occurrence d'une série ») et donne le lien « Modifier la série dans Google Agenda » (`htmlLink`). Modifier ou supprimer agit sur cette occurrence seulement (identifiant de l'occurrence).

### 5.3 Supprimer

- Bouton « Supprimer » dans la fiche (lecture) → confirmation sur place : « Supprimer cet événement ? » (ou « Supprimer cette occurrence ? », « Supprimer cette tâche ? ») avec **Supprimer** / **Annuler**.
- Succès → fiche fermée, élément retiré de l'affichage. Échec → message dans la fiche, élément gardé.
- Un élément déjà supprimé côté Google (réponse 404 ou 410) est traité comme un succès.

### 5.4 Tâches

- **Fiche de tâche** : un clic sur le **titre** d'une tâche (calendrier ou colonne) ouvre sa fiche ; le **rond** reste la case à cocher.
- Lecture : titre, échéance (« Sans date » sinon), liste, notes, état ; boutons « Modifier », « Supprimer ».
- Formulaire : titre (obligatoire), échéance (date, optionnelle, effaçable), liste (choix à la création seulement), notes.
- Création : bouton **« Nouvelle tâche »** en haut de la colonne de droite (sans date), bascule « Tâche » du formulaire ouvert par un clic sur un jour (échéance = ce jour), palette `e tâche …`.
- Échéance envoyée comme `AAAA-MM-JJT00:00:00.000Z` (Google ne garde que la date) ; relue par les 10 premiers caractères, comme en 5a.
- Liste par défaut : la dernière choisie sur cette machine, sinon la première.

### 5.5 Palette `e`

- Préfixe **`e`**, groupe « Agenda ». Sans texte : rien.
- **Analyse** (fonction pure, testée) de la phrase, avec `chrono-node` (`fr`, `forwardDate: true`, date de référence = maintenant) :
  - « après-demain » remplacé par la date correspondante avant l'analyse ;
  - mot-clé **`tâche`** en tête (`tâche`, `tache`, insensible à la casse) → **tâche**, échéance = date trouvée (heure ignorée) ;
  - sinon **événement** : heure de début et de fin si trouvées ; début seul → **+1 h** ; aucune heure → **journée entière** ;
  - **lieu** : texte après `salle` (gardé : « salle B12 ») ou après ` à ` / ` au ` quand ce qui suit n'est pas une date, jusqu'à la fin ;
  - **titre** : le texte restant (date et lieu retirés), espaces réduits, première lettre en majuscule ; vide → « (Sans titre) ».
- **Aperçu** (une ligne, mise à jour à chaque frappe) : « Maths · mar. 15 déc. · 14:00 – 16:00 · salle B12 · Fac » ; tâche : « Tâche : Rendu TP · ven. 18 déc. · Mes tâches ».
- `Entrée` : crée directement, confirmation **« Événement créé »** / **« Tâche créée »** (indication brève existante), saisie vidée. Échec : indication « Non créé : <raison> », saisie gardée.
- `Tab` : ouvre la section Agenda et le **formulaire rempli** avec l'analyse.
- **Phrase sans date** pour un événement : aperçu « Date non comprise · Entrée pour compléter », `Entrée` ouvre le formulaire rempli (titre seulement). Une tâche sans date est valide (sans échéance).
- **Sans Google** : une ligne « Agenda Google non connecté », `Entrée` ouvre Paramètres › Comptes.
- `chrono-node` chargé à la **première** frappe après `e` (import dynamique) ; tant qu'il charge, l'aperçu affiche « Analyse… ».

### 5.6 Données

- `Calendar` gagne `writable: boolean` (`accessRole` `owner` / `writer`).
- `AgendaEvent` gagne `recurring: boolean` (`recurringEventId` présent).
- `Task` gagne `notes?: string`.
- Écritures (client Google) :
  - événement : `POST calendars/{id}/events`, `PATCH calendars/{id}/events/{eventId}`, `DELETE …/{eventId}` ;
  - tâche : `POST lists/{liste}/tasks`, `PATCH lists/{liste}/tasks/{id}` (titre, échéance — `null` pour l'effacer —, notes), `DELETE lists/{liste}/tasks/{id}`.
  - Horaire : `{ dateTime: ISO avec décalage local, timeZone: fuseau du système }` ; journée entière : `{ date: "AAAA-MM-JJ" }` avec fin exclusive.
- Store : `saveEvent`, `deleteEvent`, `saveTask`, `deleteTask` mettent le cache à jour (tous les mois concernés) **après** la réponse de Google, puis lancent un rafraîchissement en arrière-plan. Dernier agenda et dernière liste choisis : persistés localement.

## 6. Tests

Logique pure testée unitairement : analyse des phrases `e` (exemples du §4, « après-demain », `tâche`, lieu, sans heure, sans date, début seul), conversion formulaire ↔ requête Google (journée entière à fin exclusive, fuseau, échéance de tâche, effacement de l'échéance), validation du formulaire. Client : méthodes, URL, corps, 404/410 en suppression. Store : mise à jour du cache après succès, rien en cas d'échec, dernier agenda. Vues : ouverture par clic sur jour/créneau, modifier, supprimer avec confirmation, lecture seule, occurrence, `Ctrl+Entrée`, `Échap`, erreur qui garde la saisie. Palette : aperçu, `Entrée`, `Tab`, sans Google. Le reste à la main.

## 7. Laissé à l'implémenteur

- Découpage des fichiers (`EventForm.tsx`, `TaskCard.tsx`, `parse-event.ts`, fournisseur `src/palette/providers/agenda.ts`…), tailles et espacements dans l'esprit de la fiche existante.
- Liste exacte des mots qui ne doivent pas être pris pour un lieu après « à ».
