# Étape 5b — Agenda (écriture) : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** créer, modifier et supprimer des événements et des tâches Google depuis la section Agenda (fiche qui devient formulaire), et créer un événement ou une tâche en une phrase avec le préfixe `e` de la palette.

**Architecture :** tout côté front, dans `src/agenda/` et `src/palette/providers/`. Fonctions pures (brouillons de formulaire ↔ requêtes Google, analyse des phrases), méthodes d'écriture du client Google, actions d'écriture et état de la fiche ouverte dans le store, puis les vues (formulaires, fiches, clics de création) et le fournisseur `e`.

**Stack :** existante, plus `chrono-node` (^2.10, import dynamique, locale `fr`).

**Spec :** [`docs/agenda-ecriture.md`](agenda-ecriture.md) (design de l'étape 5b), [`docs/agenda.md`](agenda.md) (étape 5a), [`docs/plan.md`](plan.md) §5.4 et §5.6.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français. Couleur Agenda : améthyste `#A98BE0`.
- Écritures : **attendre la réponse de Google** ; succès → cache mis à jour puis rafraîchissement en arrière-plan ; échec → rien ne change, la saisie est gardée, message de Google (ou « Hors ligne »).
- Agenda **modifiable** = `accessRole` `owner` ou `writer`. Occurrence d'une série = `recurringEventId` présent ; on agit sur l'occurrence seulement.
- Journée entière : fin **incluse** à l'écran, **exclusive** chez Google (`date` du lendemain).
- Horaire : `{ dateTime: <ISO>, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }`. Durée par défaut **1 h** ; clic en vue semaine arrondi à la **demi-heure inférieure**.
- Échéance de tâche : `AAAA-MM-JJT00:00:00.000Z` à l'envoi, 10 premiers caractères à la lecture ; `null` pour l'effacer.
- Suppression : 404 et 410 comptent comme un succès.
- `Échap` dans un formulaire ou une fiche ne masque jamais Quartz ; les raccourcis `←` `→` `t` `m` `s` de la section ne réagissent pas dans un champ.
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/agenda-ecriture`.

## Points de vigilance (revue)

1. **Journée entière de plusieurs jours** : le formulaire affiche 7 → 9 déc. pour un événement Google `date` 7 → `date` 10, et renvoie 10 à l'enregistrement, sans glisser d'un jour. Testé en tâche 2.
2. **Enregistrement refusé** : le formulaire reste ouvert avec la saisie exacte et le message de Google. Testé en tâches 4 et 5.
3. **Frappe dans un champ du formulaire** : « t », « m », « s », flèches n'agissent pas sur l'agenda ; `Échap` ferme le formulaire sans masquer Quartz. Testé en tâche 5.
4. **`e … à 14h`** : « à 14h » n'est pas pris pour un lieu ; « après-demain » donne bien J+2. Testé en tâche 3.
5. **Agenda en lecture seule** : ni « Modifier », ni « Supprimer », ni proposé à la création ; clic sur un jour sans aucun agenda modifiable : rien. Testé en tâche 5.

---

### Task 1 : Client Google — droits, occurrences, notes et écritures

**Files :**
- Modify : `src/agenda/google.ts`
- Test : `src/agenda/google.test.ts`

**Interfaces :**
- Produit :
  - `Calendar` gagne `writable: boolean` ; `AgendaEvent` gagne `recurring: boolean` ; `Task` gagne `notes?: string` ;
  - `type EventBody = Record<string, unknown>` et `type TaskBody = Record<string, unknown>` (corps prêts à envoyer, produits en tâche 2) ;
  - `createEvent(calendarId: string, body: EventBody): Promise<AgendaEvent>` (POST) ;
  - `updateEvent(calendarId: string, eventId: string, body: EventBody): Promise<AgendaEvent>` (PATCH) ;
  - `deleteEvent(calendarId: string, eventId: string): Promise<void>` (DELETE ; 404/410 → succès) ;
  - `createTask(listId: string, body: TaskBody): Promise<Task>` (POST `lists/{liste}/tasks`) ;
  - `updateTask(task: Task, body: TaskBody): Promise<Task>` (PATCH) ;
  - `deleteTask(task: Task): Promise<void>` (DELETE ; 404/410 → succès).

- [ ] **Step 1 : écrire les tests** (mêmes procédés que l'existant : `fetch` remplacé, jeton mocké) :
  - « agenda modifiable selon accessRole » — `owner`, `writer` → `true` ; `reader`, `freeBusyReader`, absent → `false` ;
  - « occurrence d'une série » — `recurringEventId: "x"` → `recurring: true`, sinon `false` ;
  - « notes de tâche lues » — `notes: "à rendre"` → `notes: "à rendre"` ;
  - « createEvent : POST et événement relu » — URL `/calendar/v3/calendars/a%40b/events`, `method: "POST"`, corps JSON identique au `body` passé, résultat `parseEvent` de la réponse ;
  - « updateEvent : PATCH sur l'occurrence » — URL `/calendar/v3/calendars/a/events/occ_20261207`, `method: "PATCH"` ;
  - « deleteEvent : DELETE, 404 et 410 acceptés, 500 refusé » ;
  - « createTask / updateTask / deleteTask : URL, méthodes, tâche relue » — `/tasks/v1/lists/l/tasks` (POST), `/tasks/v1/lists/l/tasks/t` (PATCH, DELETE) ; 410 accepté en suppression.
- [ ] **Step 2 : lancer** `npx vitest run src/agenda/google.test.ts` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.** `request` accepte une réponse vide (204). Une réponse illisible après création/modification → `AgendaError("http", "Réponse de Google illisible")`.
- [ ] **Step 4 : relancer** `npm test` — attendu : vert (adapter les fabriques de test existantes aux nouveaux champs si le typage l'exige).
- [ ] **Step 5 : commit** — `feat: Écritures Google Agenda et Tasks`

### Task 2 : Brouillons de formulaire

**Files :**
- Create : `src/agenda/drafts.ts`
- Test : `src/agenda/drafts.test.ts`

**Interfaces :**
- Consomme : `AgendaEvent`, `Task`, `EventBody`, `TaskBody` (tâche 1) ; `ymd`, `fromYmd`, `addDays` (5a).
- Produit :
  - `interface EventDraft { title: string; allDay: boolean; startDate: string; endDate: string; startTime: string; endTime: string; calendarId: string; location: string; description: string }` (dates `AAAA-MM-JJ`, heures `HH:MM`, `endDate` **incluse** pour une journée entière) ;
  - `interface TaskDraft { title: string; due: string | null; listId: string; notes: string }` ;
  - `newEventDraft(day: Date, calendarId: string, minutes?: number): EventDraft` (sans `minutes` : journée entière ce jour ; avec : début arrondi à la demi-heure inférieure, +1 h ; un début à 23:30 finit à 00:30 le lendemain) ;
  - `eventDraftFrom(e: AgendaEvent): EventDraft` ;
  - `validateEvent(d: EventDraft): string | null` (« Titre requis », « La fin doit être après le début ») ;
  - `eventBody(d: EventDraft, timeZone: string): EventBody` (titre et lieu nettoyés des espaces ; `summary`, `location`, `description`, `start`, `end`) ;
  - `newTaskDraft(due: string | null, listId: string): TaskDraft` ; `taskDraftFrom(t: Task): TaskDraft` ;
  - `validateTask(d: TaskDraft): string | null` (« Titre requis ») ;
  - `taskBody(d: TaskDraft): TaskBody` (`title`, `notes`, `due` : `AAAA-MM-JJT00:00:00.000Z` ou `null`).

- [ ] **Step 1 : écrire les tests** :

```ts
test("journée entière de trois jours : fin incluse à l'écran, exclusive chez Google", () => {
  const e = ev({ allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 10) });
  const d = eventDraftFrom(e);
  expect([d.startDate, d.endDate]).toEqual(["2026-12-07", "2026-12-09"]);
  expect(eventBody(d, "Europe/Paris")).toMatchObject({ start: { date: "2026-12-07" }, end: { date: "2026-12-10" } });
});
test("horaire : instants locaux et fuseau", () => {
  const d = { ...newEventDraft(new Date(2026, 11, 7), "a", 14 * 60 + 40), title: " Maths " };
  expect([d.startTime, d.endTime, d.endDate]).toEqual(["14:30", "15:30", "2026-12-07"]);
  const b = eventBody(d, "Europe/Paris") as { summary: string; start: { dateTime: string; timeZone: string } };
  expect(b.summary).toBe("Maths");
  expect(new Date(b.start.dateTime).getTime()).toBe(new Date(2026, 11, 7, 14, 30).getTime());
  expect(b.start.timeZone).toBe("Europe/Paris");
});
test("clic à 23:40 : fin le lendemain à 00:30", () => {
  const d = newEventDraft(new Date(2026, 11, 7), "a", 23 * 60 + 40);
  expect([d.startTime, d.endDate, d.endTime]).toEqual(["23:30", "2026-12-08", "00:30"]);
});
test("clic sur un jour du mois : journée entière", () =>
  expect(newEventDraft(new Date(2026, 11, 7), "a")).toMatchObject({ allDay: true, startDate: "2026-12-07", endDate: "2026-12-07" }));
test("validation", () => {
  const d = newEventDraft(new Date(2026, 11, 7), "a", 600);
  expect(validateEvent({ ...d, title: "  " })).toBe("Titre requis");
  expect(validateEvent({ ...d, title: "X", endTime: "10:00" })).toBe("La fin doit être après le début");
  expect(validateEvent({ ...d, title: "X", allDay: true, endDate: "2026-12-06" })).toBe("La fin doit être après le début");
  expect(validateEvent({ ...d, title: "X" })).toBeNull();
});
test("tâche : échéance envoyée à minuit UTC, effaçable", () => {
  expect(taskBody({ title: "Rendu", due: "2026-12-18", listId: "l", notes: "" })).toEqual({ title: "Rendu", notes: "", due: "2026-12-18T00:00:00.000Z" });
  expect(taskBody({ title: "Rendu", due: null, listId: "l", notes: "x" })).toEqual({ title: "Rendu", notes: "x", due: null });
  expect(validateTask(newTaskDraft(null, "l"))).toBe("Titre requis");
});
test("brouillon d'un événement horaire existant", () =>
  expect(eventDraftFrom(ev({ start: new Date(2026, 11, 7, 22), end: new Date(2026, 11, 8, 2), location: "B12" }))).toMatchObject({
    allDay: false, startDate: "2026-12-07", startTime: "22:00", endDate: "2026-12-08", endTime: "02:00", location: "B12",
  }));
```

- [ ] **Step 2 : lancer** `npx vitest run src/agenda/drafts.test.ts` — attendu : échec (module absent).
- [ ] **Step 3 : implémenter** `src/agenda/drafts.ts` (dates construites par `new Date(a, m, j, h, min)` ; `dateTime` = `toISOString()` de l'instant local).
- [ ] **Step 4 : relancer** — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Brouillons des formulaires de l'agenda`

### Task 3 : Analyse des phrases de la palette

**Files :**
- Create : `src/agenda/parse-entry.ts`
- Modify : `package.json` (`chrono-node`)
- Test : `src/agenda/parse-entry.test.ts`

**Interfaces :**
- Consomme : `ymd`, `addDays` (5a).
- Produit :
  - `type Chrono = typeof import("chrono-node").fr` ;
  - `loadChrono(): Promise<Chrono>` (import dynamique mémorisé) ;
  - `type Entry = { kind: "event"; title: string; allDay: boolean; start: Date | null; end: Date | null; location: string } | { kind: "task"; title: string; due: string | null }` ;
  - `parseEntry(text: string, now: Date, chrono: Chrono): Entry`.

Règles (design §5.5) : « après-demain » (et « apres-demain ») remplacé par `JJ/MM/AAAA` de J+2 avant analyse ; `tâche`/`tache` en tête (casse ignorée) → tâche, échéance = jour trouvé ; `chrono.parse(texte, now, { forwardDate: true })`, premier résultat ; heure certaine → horaire (fin trouvée, sinon +1 h), sinon journée entière (`start` = minuit, `end` = lendemain minuit) ; lieu : depuis `salle` (inclus) ou après ` à ` / ` au ` jusqu'à la fin, seulement dans le texte **hors** de la partie date ; titre = texte restant sans date ni lieu, espaces réduits, première lettre en majuscule, vide → « (Sans titre) ».

- [ ] **Step 1 : écrire les tests** (avec le vrai `chrono-node`, `now = new Date(2026, 11, 14, 12)`, un lundi) :

```ts
test("plage d'heures et salle", () => expect(parse("maths demain 14h-16h salle B12")).toEqual({
  kind: "event", title: "Maths", allDay: false, start: new Date(2026, 11, 15, 14), end: new Date(2026, 11, 15, 16), location: "salle B12" }));
test("de … à …", () => expect(parse("maths demain de 14h à 16h")).toMatchObject({ start: new Date(2026, 11, 15, 14), end: new Date(2026, 11, 15, 16), location: "" }));
test("début seul : 1 h", () => expect(parse("cinéma samedi 20h")).toMatchObject({ title: "Cinéma", start: new Date(2026, 11, 19, 20), end: new Date(2026, 11, 19, 21) }));
test("sans heure : journée entière", () => expect(parse("révisions lundi prochain")).toMatchObject({ allDay: true, start: new Date(2026, 11, 21), end: new Date(2026, 11, 22) }));
test("après-demain", () => expect(parse("maths après-demain 8h")).toMatchObject({ start: new Date(2026, 11, 16, 8) }));
test("« à 14h » n'est pas un lieu, « à la BU » oui", () => {
  expect(parse("réunion vendredi à 14h")).toMatchObject({ title: "Réunion", location: "", start: new Date(2026, 11, 18, 14) });
  expect(parse("réunion vendredi 14h à la BU")).toMatchObject({ title: "Réunion", location: "la BU" });
});
test("tâche avec échéance", () => expect(parse("tâche rendu TP vendredi")).toEqual({ kind: "task", title: "Rendu TP", due: "2026-12-18" }));
test("tâche sans date", () => expect(parse("Tache acheter câble")).toEqual({ kind: "task", title: "Acheter câble", due: null }));
test("événement sans date", () => expect(parse("appeler maman")).toMatchObject({ kind: "event", title: "Appeler maman", start: null, end: null }));
test("titre vide", () => expect(parse("demain 14h")).toMatchObject({ title: "(Sans titre)" }));
```

(`parse = (t: string) => parseEntry(t, NOW, chrono.fr)`.)

- [ ] **Step 2 : `npm install chrono-node@^2.10`**, puis lancer `npx vitest run src/agenda/parse-entry.test.ts` — attendu : échec (module absent).
- [ ] **Step 3 : implémenter.** Si un exemple du test ne passe pas avec `chrono-node` tel quel, corriger dans `parseEntry` (prétraitement), jamais en changeant l'attendu.
- [ ] **Step 4 : relancer** — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Analyse des phrases d'agenda en français`

### Task 4 : Store — fiche ouverte et écritures

**Files :**
- Modify : `src/agenda/agenda-store.ts`
- Test : `src/agenda/agenda-store.test.ts`

**Interfaces :**
- Consomme : tâches 1 et 2.
- Produit (dans `useAgenda`) :
  - `type Card = { kind: "event"; event: AgendaEvent } | { kind: "event-form"; draft: EventDraft; existing?: AgendaEvent } | { kind: "task"; task: Task } | { kind: "task-form"; draft: TaskDraft; existing?: Task }` ;
  - `card: Card | null` ; `openCard(card: Card): void` ; `closeCard(): void` ;
  - `lastCalendarId: string | null`, `lastListId: string | null` (persistés) ;
  - `defaultCalendarId(): string | null` (dernier choisi s'il est encore modifiable, sinon l'agenda principal s'il est modifiable, sinon le premier modifiable, sinon `null`) ; `defaultListId(): string | null` ;
  - `saveEvent(draft: EventDraft, existing?: AgendaEvent): Promise<AgendaEvent>` ; `deleteEvent(e: AgendaEvent): Promise<void>` ;
  - `saveTask(draft: TaskDraft, existing?: Task): Promise<Task>` ; `deleteTask(t: Task): Promise<void>`.
  - Les quatre rejettent avec l'`AgendaError` reçue (rien n'est changé) ; en succès : cache mis à jour (événement retiré de tous les mois en cache puis ajouté à chaque mois en cache qu'il recouvre ; tâche remplacée, ajoutée ou retirée), `lastCalendarId` / `lastListId` mis à jour à la création, puis `void refresh()`. `reconnect` → `access: "lost"`.

- [ ] **Step 1 : écrire les tests** (client mocké) :
  - « créer un événement : ajouté au mois en cache, dernier agenda retenu » ;
  - « modifier : l'ancien est remplacé, y compris s'il change de mois » ;
  - « événement sur deux mois : présent dans les deux » ;
  - « supprimer : retiré de tous les mois » ;
  - « échec : cache inchangé et erreur relayée » (Point de vigilance 2) ;
  - « accès perdu pendant l'écriture : access lost » ;
  - « tâche : création, modification, suppression dans le cache » ;
  - « agenda par défaut : dernier choisi s'il reste modifiable, sinon le principal, sinon le premier modifiable, sinon null » ;
  - « openCard / closeCard ».
- [ ] **Step 2 : lancer** `npx vitest run src/agenda/agenda-store.test.ts` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer** `npm test` — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Écritures et fiche ouverte dans le store de l'agenda`

### Task 5 : Formulaire d'événement, fiche et clics de création

**Files :**
- Create : `src/agenda/EventForm.tsx`, `src/agenda/use-card-keys.ts` (Échap en capture sur `window`, `Ctrl+Entrée`)
- Modify : `src/agenda/EventCard.tsx` (Modifier, Supprimer avec confirmation, occurrence), `src/agenda/AgendaView.tsx` (fiche lue depuis `useAgenda.card`, plus d'état local), `src/agenda/MonthView.tsx` et `src/agenda/WeekView.tsx` (prop `onCreateAt(day: Date, minutes?: number)`)
- Test : `src/agenda/EventForm.test.tsx`, `src/agenda/EventCard.test.tsx`, `src/agenda/AgendaView.test.tsx`, `src/agenda/WeekView.test.tsx`

**Interfaces :**
- Consomme : tâches 2 et 4.
- Produit : `<EventForm draft existing? />` (bascule « Événement | Tâche » seulement si `!existing` ; la bascule remplace la fiche par un `task-form` de même titre, échéance = `startDate`, liste par défaut) ; `useCardKeys({ onEscape, onSubmit? })`.

Contenu (design §5.1 à §5.3) :
- formulaire : champs « Titre », « Toute la journée » (case), dates (`type="date"`), heures (`type="time"`, masquées en journée entière), « Agenda » (`<select>` des agendas **modifiables** ; agenda d'un événement existant affiché en texte), « Lieu », « Description » (`textarea`) ; « Annuler », « Enregistrer » ; « Enregistrement… » et champs désactivés pendant l'envoi ; erreur de validation ou de Google dans un `role="alert"` ; formulaire gardé en cas d'échec ; succès → `closeCard()` ; titre focalisé à l'ouverture ;
- fiche (lecture) : boutons « Modifier » (ouvre `event-form` avec `eventDraftFrom`) et « Supprimer » seulement si l'agenda est modifiable ; confirmation sur place « Supprimer cet événement ? » / « Supprimer cette occurrence ? » avec « Supprimer » et « Annuler » ; occurrence : ligne « Occurrence d'une série » + bouton « Modifier la série dans Google Agenda » (`openUrl(link)`) ;
- mois : un clic sur la **case** (hors élément) appelle `onCreateAt(jour)` ; semaine : un clic sur la **grille horaire** (hors événement) appelle `onCreateAt(jour, minutes)` avec `minutes = floor(offsetY / 48 × 60)` ; `AgendaView` ouvre alors `event-form` avec `newEventDraft(jour, defaultCalendarId(), minutes)`, ou rien si `defaultCalendarId()` est `null` et qu'aucune liste de tâches n'existe ; sans agenda modifiable mais avec une liste : `task-form` (échéance = ce jour).

- [ ] **Step 1 : écrire les tests** :
  - « clic sur un jour du mois : formulaire en journée entière ce jour-là » ;
  - « clic à 14:40 en semaine : 14:30 – 15:30 » (`fireEvent.click` sur la colonne avec `clientY`/`getBoundingClientRect` simulés, ou `nativeEvent.offsetY` défini) ;
  - « clic sur un événement : la fiche, pas un formulaire » ;
  - « aucun agenda modifiable ni liste : le clic ne fait rien » (Point de vigilance 5) ;
  - « Enregistrer : saveEvent avec le brouillon, fiche fermée » ;
  - « titre vide : Titre requis, rien n'est envoyé » ;
  - « refus de Google : message affiché, saisie gardée » (Point de vigilance 2) ;
  - « Ctrl+Entrée enregistre ; Échap ferme sans masquer Quartz » (rendu dans `<Shell />`) (Point de vigilance 3) ;
  - « taper t, m, s ou une flèche dans le titre n'agit pas sur l'agenda » (Point de vigilance 3) ;
  - « agenda en lecture seule : ni Modifier ni Supprimer ; absent du choix d'agenda » (Point de vigilance 5) ;
  - « Supprimer demande confirmation, puis deleteEvent ; Annuler ne supprime rien » ;
  - « occurrence : mention, lien vers la série, « Supprimer cette occurrence ? » » ;
  - « Modifier ouvre le formulaire rempli ; agenda affiché sans choix » ;
  - « bascule Tâche à la création : formulaire de tâche avec le titre et l'échéance du jour ».
- [ ] **Step 2 : lancer** `npx vitest run src/agenda` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer** `npm test`, `npx tsc --noEmit`, `npm run lint` — attendu : verts et propres.
- [ ] **Step 5 : commit** — `feat: Créer, modifier et supprimer un événement`

### Task 6 : Fiche et formulaire de tâche

**Files :**
- Create : `src/agenda/TaskCard.tsx`, `src/agenda/TaskForm.tsx`
- Modify : `src/agenda/TaskItem.tsx` (le rond = case à cocher `aria-label` = titre ; le titre = bouton qui ouvre la fiche), `src/agenda/TaskColumn.tsx` (bouton « Nouvelle tâche »), `src/agenda/AgendaView.tsx`
- Test : `src/agenda/TaskCard.test.tsx`, `src/agenda/AgendaView.test.tsx`

**Interfaces :**
- Consomme : tâches 2, 4, 5 (`useCardKeys`).
- Produit : `<TaskCard task />`, `<TaskForm draft existing? />`.

Contenu (design §5.4) : fiche avec titre, échéance (« Sans date »), liste, notes, état (« Faite » / « À faire »), « Modifier », « Supprimer » (confirmation « Supprimer cette tâche ? ») ; formulaire avec « Titre », « Échéance » (`type="date"`, bouton « Sans date »), « Liste » (`<select>`, seulement à la création), « Notes » ; mêmes règles d'envoi, d'erreur et de clavier que le formulaire d'événement ; « Nouvelle tâche » ouvre `task-form` sans date avec la liste par défaut (bouton absent s'il n'y a aucune liste).

- [ ] **Step 1 : écrire les tests** :
  - « clic sur le titre d'une tâche : sa fiche ; clic sur le rond : cochée » ;
  - « Nouvelle tâche : formulaire sans date » ;
  - « Enregistrer une tâche : saveTask ; Sans date efface l'échéance » ;
  - « modifier : liste affichée sans choix » ;
  - « Supprimer cette tâche ? puis deleteTask » ;
  - « refus de Google : saisie gardée ».
- [ ] **Step 2 : lancer** `npx vitest run src/agenda` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer** `npm test`, `npx tsc --noEmit`, `npm run lint` — attendu : verts et propres.
- [ ] **Step 5 : commit** — `feat: Créer, modifier et supprimer une tâche`

### Task 7 : Palette `e`

**Files :**
- Create : `src/palette/providers/agenda.ts`
- Modify : `src/palette/providers/index.ts` (registre), `src/palette/execute.ts` (message d'échec propre), `src/palette/providers/providers.test.ts`
- Test : `src/palette/providers/agenda.test.ts`, `src/palette/execute.test.ts` (créé s'il n'existe pas)

**Interfaces :**
- Consomme : `loadChrono`, `parseEntry` (tâche 3) ; `useAgenda` (`saveEvent`, `saveTask`, `openCard`, `defaultCalendarId`, `defaultListId`, `calendars`, `taskLists`) ; `newEventDraft`, `newTaskDraft` (tâche 2) ; `useShell` ; `usePalette.showFlash`.
- Produit :
  - `class PaletteError extends Error` (dans `src/palette/execute.ts`) : `executeItem` affiche son `message` au lieu de « Échec de l'action » et garde la saisie ;
  - `entryProvider: Provider` (`id: "entry"`, `group: "Agenda"`, `prefix: "e"`, `pinned: true`), inséré dans `PROVIDERS` **après** `notesProvider`.

Contenu (design §5.5) :
- `search(text, ctx, forced)` : `[]` si `!forced` ou texte vide ; sans Google (`!ctx.auth.googleConnected`) : une ligne « Agenda Google non connecté » (`Entrée` → `openSettings("comptes")`) ; sinon `loadChrono()` puis une ligne d'aperçu (`volatile`) :
  - événement daté : titre « Maths · mar. 15 déc. · 14:00 – 16:00 · salle B12 · Fac » (journée entière : « · Toute la journée » ; parties vides omises ; nom de l'agenda par défaut) ;
  - tâche : « Tâche : Rendu TP · ven. 18 déc. · Mes tâches » (sans date : « · Sans date ») ;
  - événement sans date : « Maths · Date non comprise · Entrée pour compléter » ;
  - aucun agenda modifiable pour un événement : « Aucun agenda modifiable · écrire « e tâche … » » (sans action) ; aucune liste pour une tâche : « Aucune liste de tâches » ;
- `Entrée` (événement daté ou tâche) : `saveEvent` / `saveTask` puis `showFlash("Événement créé" | "Tâche créée")` ; échec → `throw new PaletteError("Non créé : " + message)` ;
- `Entrée` (événement sans date) et `Tab` (« Compléter », tous les cas) : `setSection("agenda")` puis `openCard` du formulaire rempli (brouillon construit depuis l'entrée : `newEventDraft` puis titre, lieu, dates et heures remplacés ; tâche : `newTaskDraft(due, defaultListId())` puis titre).

- [ ] **Step 1 : écrire les tests** (`chrono-node` réel, store mocké, heure fixée au lundi 14 déc. 2026 12:00) :
  - « sans préfixe : rien ; e vide : rien » ;
  - « aperçu d'un événement » — `e maths demain 14h-16h salle B12` → « Maths · mar. 15 déc. · 14:00 – 16:00 · salle B12 · Fac » ;
  - « aperçu d'une tâche » ;
  - « Entrée crée l'événement et confirme » — `saveEvent` appelé avec un brouillon `startDate "2026-12-15"`, `startTime "14:00"`, `endTime "16:00"`, `location "salle B12"`, `calendarId` par défaut ; flash « Événement créé » ;
  - « échec : Non créé : <raison>, saisie gardée » (via `executeItem`) ;
  - « Tab ouvre le formulaire rempli dans la section Agenda » ;
  - « sans date : Entrée ouvre le formulaire » ;
  - « sans Google : Agenda Google non connecté » ;
  - « aucun agenda modifiable : ligne d'explication » ;
  - « executeItem : PaletteError affiche son message » (dans `execute.test.ts`) ;
  - registre : `PROVIDERS` se termine par `"notes", "entry"`.
- [ ] **Step 2 : lancer** `npx vitest run src/palette` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer** `npm test`, `npx tsc --noEmit`, `npm run lint` — attendu : verts et propres.
- [ ] **Step 5 : commit** — `feat: Événement ou tâche en une phrase dans la palette`

### Task 8 : Vérifications finales

- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` — verts et propres.
- [ ] `cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo test` — propres (aucun changement Rust attendu).
- [ ] `npm run tauri build -- --debug --no-bundle` — compile ; `chrono-node` dans un fichier à part, hors du bundle principal.
- [ ] Vérification manuelle par l'utilisateur :
  - créer un événement par un clic sur un jour, puis sur un créneau ; le voir dans Google Agenda ;
  - le modifier (titre, heures, lieu), puis le supprimer ; supprimer une occurrence d'un cours répété, les autres restent ;
  - un agenda en lecture seule (fériés) : pas de Modifier ni Supprimer ;
  - tâche : créer (« Nouvelle tâche » et bascule Tâche), modifier l'échéance, l'effacer, supprimer ;
  - palette : `e maths demain 14h-16h salle B12` puis `Entrée` ; `e tâche rendu TP vendredi` ; `e réunion après-demain 10h` puis `Tab` ;
  - couper le réseau : un enregistrement refusé garde la saisie.
