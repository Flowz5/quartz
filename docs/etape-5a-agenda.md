# Étape 5a — Agenda (lecture et tâches) : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi. Les titres de tâches gardent le mot « Task » pour les scripts de suivi.

**Objectif :** une section Agenda qui affiche les agendas Google et les tâches Google Tasks en vue mois et semaine, avec une colonne de tâches à droite, des tâches cochables, une fiche de détail en lecture seule, le choix des agendas affichés (synchronisé avec le compte) et un cache local.

**Architecture :** tout côté front, dans `src/agenda/`. Fonctions pures (dates, lecture des réponses Google, disposition, couleurs) ; un client qui appelle les API Google par `fetch` avec le jeton de `googleAccessToken()` ; un store Zustand persistant (cache par mois, fenêtre chargée, coche optimiste) ; un fichier d'initialisation (rafraîchissements) ; puis les vues. Côté Tauri, seulement la permission `opener:allow-open-url`.

**Stack :** existante, plus le paquet npm `@tauri-apps/plugin-opener` (le plugin Rust est déjà enregistré) pour ouvrir les liens dans le navigateur système.

**Spec :** [`docs/agenda.md`](agenda.md) (design de l'étape 5a), [`docs/plan.md`](plan.md) §5.6.

## Contraintes globales

- Aucun emoji (icônes `lucide-react`), interface en français, dates via `Intl.DateTimeFormat("fr-FR")`. Couleur Agenda : améthyste `#A98BE0` (aujourd'hui).
- Semaines du **lundi** au dimanche ; mois toujours sur **6 lignes** (42 jours) ; grille semaine **0 h – 24 h**, ouverte sur **8 h** ; durée affichée minimale **20 min**.
- Fenêtre chargée : mois affiché **± 1 mois**. Cache : **12 mois** au plus, clé `localStorage` `quartz.agenda`, lié à l'`uid`.
- Rafraîchissement : à l'affichage de l'overlay si la dernière mise à jour a plus de **60 s** ; toutes les **5 min** tant que la section Agenda est ouverte.
- Événements : `singleEvents=true`, `orderBy=startTime`, `maxResults=2500`, pages suivies ; `status: "cancelled"` ignorés ; journée entière à fin **exclusive**.
- Tâche : échéance = les 10 premiers caractères de `due` (`AAAA-MM-JJ`), **sans conversion de fuseau**.
- Réglages compte : `hiddenCalendars: string[]`, `hiddenTaskLists: string[]` (ce qui est **masqué**).
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/agenda-lecture`.

## Points de vigilance (revue)

1. **Changement d'heure** (29 mars, 25 octobre) : une grille de jours construite en ajoutant 24 h glisse d'un jour. Les jours se construisent par `new Date(a, m, j + n)`. Testé en tâche 1.
2. **Journée entière d'un jour** (`start.date` 2026-12-07, `end.date` 2026-12-08) : affichée le 7 seulement, jamais le 8 ; une tâche `due` `2026-12-07T00:00:00.000Z` reste le 7 quel que soit le fuseau. Testé en tâches 2 et 3.
3. **Coche pendant un rafraîchissement** : la réponse du rafraîchissement ne doit pas annuler une coche en cours d'envoi ou envoyée après son début. Testé en tâche 5.
4. **Accès perdu au milieu d'un chargement** : écran « Accès Google perdu », cache non affiché, rien d'autre ne plante. Testé en tâche 5.
5. **Échap dans la fiche ou le menu Agendas** : ferme la fiche ou le menu, ne masque pas Quartz. Testé en tâches 8 et 9.

---

### Task 1 : Dates et grilles

**Files :**
- Create : `src/agenda/dates.ts`
- Test : `src/agenda/dates.test.ts`

**Interfaces :**
- Produit :
  - `type View = "month" | "week"` ;
  - `ymd(d: Date): string` (date locale `AAAA-MM-JJ`) ; `fromYmd(s: string): Date` (minuit local) ;
  - `monthKey(d: Date): string` (`AAAA-MM`) ;
  - `startOfWeek(d: Date): Date` (lundi, minuit) ; `addDays(d, n)`, `addMonths(d, n)` (jour ramené au 1er) ;
  - `monthGrid(anchor: Date): Date[]` (42 jours, du lundi de la semaine du 1er) ; `weekDays(anchor: Date): Date[]` (7 jours) ;
  - `shift(view: View, anchor: Date, dir: -1 | 1): Date` ;
  - `windowMonths(view: View, anchor: Date): string[]` (clés `AAAA-MM` triées : mois touchés par la période affichée, plus le précédent et le suivant) ; `windowRange(months: string[]): { start: Date; end: Date }` (début du premier mois, début du mois qui suit le dernier) ;
  - `periodTitle(view: View, anchor: Date): string` ;
  - `relativeAgo(then: number, now: number): string`.

- [ ] **Step 1 : écrire les tests**

```ts
test("monthGrid : 42 jours, commence un lundi, contient le 1er", () => {
  const g = monthGrid(new Date(2026, 11, 14));
  expect(g).toHaveLength(42);
  expect(ymd(g[0])).toBe("2026-11-30");
  expect(ymd(g[41])).toBe("2027-01-10");
});
test("monthGrid : mois commençant un lundi", () => expect(ymd(monthGrid(new Date(2026, 5, 10))[0])).toBe("2026-06-01"));
test("changement d'heure : jours consécutifs sans saut", () => {
  const g = monthGrid(new Date(2026, 2, 1));
  expect(g.map(ymd)).toContain("2026-03-29");
  expect(g.map(ymd)).toContain("2026-03-30");
  expect(new Set(g.map(ymd)).size).toBe(42);
});
test("weekDays : lundi → dimanche", () => expect(weekDays(new Date(2026, 11, 13)).map(ymd)).toEqual(
  ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]));
test("shift : mois et semaine", () => {
  expect(ymd(shift("month", new Date(2026, 0, 31), 1))).toBe("2026-02-01");
  expect(ymd(shift("week", new Date(2026, 11, 14), -1))).toBe("2026-12-07");
});
test("windowMonths : mois ± 1", () => expect(windowMonths("month", new Date(2026, 0, 5))).toEqual(["2025-12", "2026-01", "2026-02"]));
test("windowMonths : semaine à cheval sur deux mois", () =>
  expect(windowMonths("week", new Date(2026, 11, 30))).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]));
test("windowRange", () => {
  const r = windowRange(["2025-12", "2026-01", "2026-02"]);
  expect([ymd(r.start), ymd(r.end)]).toEqual(["2025-12-01", "2026-03-01"]);
});
test("periodTitle", () => {
  expect(periodTitle("month", new Date(2026, 11, 14))).toBe("Décembre 2026");
  expect(periodTitle("week", new Date(2026, 11, 9))).toBe("7 – 13 déc. 2026");
  expect(periodTitle("week", new Date(2026, 11, 30))).toBe("28 déc. 2026 – 3 janv. 2027");
});
test("relativeAgo", () => {
  const now = Date.UTC(2026, 11, 14, 12);
  expect(relativeAgo(now - 30_000, now)).toBe("à l'instant");
  expect(relativeAgo(now - 5 * 60_000, now)).toBe("il y a 5 min");
  expect(relativeAgo(now - 2 * 3_600_000, now)).toBe("il y a 2 h");
  expect(relativeAgo(now - 3 * 86_400_000, now)).toBe("il y a 3 j");
});
```

- [ ] **Step 2 : lancer** `npx vitest run src/agenda/dates.test.ts` — attendu : échec (module absent).
- [ ] **Step 3 : implémenter** `src/agenda/dates.ts`. Jours toujours construits par `new Date(y, m, d + n)`, jamais par ajout de millisecondes. Titre de mois : première lettre en majuscule. Semaine : `j – j mois aaaa` si même mois, sinon les deux bornes complètes (mois abrégés de `Intl`, `month: "short"`).
- [ ] **Step 4 : relancer** — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Dates et grilles de l'agenda`

### Task 2 : Client Google et lecture des réponses

**Files :**
- Create : `src/agenda/google.ts`
- Test : `src/agenda/google.test.ts`

**Interfaces :**
- Consomme : `googleAccessToken()` (`src/account/auth-store.ts`), `fromYmd` (tâche 1).
- Produit :
  - `interface Calendar { id: string; name: string; color: string; primary: boolean }` (`color` = hex Google) ;
  - `interface AgendaEvent { id: string; calendarId: string; title: string; allDay: boolean; start: Date; end: Date; location?: string; description?: string; link?: string }` (`end` exclusif ; pour une journée entière, minuit local du jour qui suit) ;
  - `interface TaskList { id: string; name: string }` ;
  - `interface Task { id: string; listId: string; title: string; due: string | null; done: boolean }` ;
  - `class AgendaError extends Error { kind: "reconnect" | "network" | "http"; status?: number }` ;
  - `parseEvent(raw: unknown, calendarId: string): AgendaEvent | null` ; `parseTask(raw: unknown, listId: string): Task | null` ;
  - `fetchCalendars(): Promise<Calendar[]>` (principal d'abord, puis alphabétique, `fr`) ;
  - `fetchEvents(calendarId: string, start: Date, end: Date): Promise<AgendaEvent[]>` ;
  - `fetchTaskLists(): Promise<TaskList[]>` ;
  - `fetchTasks(listId: string, completedMin: Date): Promise<Task[]>` (non faites + faites depuis `completedMin`) ;
  - `setTaskDone(task: Task, done: boolean): Promise<void>`.

- [ ] **Step 1 : écrire les tests** (`fetch` remplacé par `vi.stubGlobal("fetch", …)`, `../account/auth-store` mocké : `googleAccessToken` renvoie `"tok"`, puis `"tok2"`).

```ts
test("journée entière : début et fin locaux, fin exclusive", () => {
  const e = parseEvent({ id: "e", summary: "Férié", start: { date: "2026-12-07" }, end: { date: "2026-12-08" } }, "c")!;
  expect(e).toMatchObject({ allDay: true, title: "Férié", calendarId: "c" });
  expect([e.start.getDate(), e.end.getDate()]).toEqual([7, 8]);
});
test("événement horaire : instant exact", () => {
  const e = parseEvent({ id: "e", summary: "TP", start: { dateTime: "2026-12-07T14:00:00+01:00" }, end: { dateTime: "2026-12-07T16:00:00+01:00" }, location: "B12", htmlLink: "https://cal/x" }, "c")!;
  expect(e.start.toISOString()).toBe("2026-12-07T13:00:00.000Z");
  expect(e).toMatchObject({ allDay: false, location: "B12", link: "https://cal/x" });
});
test("annulé ou sans date : ignoré ; sans titre : « (Sans titre) »", () => {
  expect(parseEvent({ id: "e", status: "cancelled", start: { date: "2026-12-07" }, end: { date: "2026-12-08" } }, "c")).toBeNull();
  expect(parseEvent({ id: "e" }, "c")).toBeNull();
  expect(parseEvent({ id: "e", start: { date: "2026-12-07" }, end: { date: "2026-12-08" } }, "c")!.title).toBe("(Sans titre)");
});
test("tâche : échéance lue sans fuseau, faite si completed", () => {
  expect(parseTask({ id: "t", title: "Rendu", due: "2026-12-07T00:00:00.000Z", status: "needsAction" }, "l"))
    .toEqual({ id: "t", listId: "l", title: "Rendu", due: "2026-12-07", done: false });
  expect(parseTask({ id: "t", title: "X", status: "completed" }, "l")).toMatchObject({ due: null, done: true });
});
test("tâche vide ou supprimée : ignorée", () => {
  expect(parseTask({ id: "t", title: "", status: "needsAction" }, "l")).toBeNull();
  expect(parseTask({ id: "t", title: "X", deleted: true }, "l")).toBeNull();
});
test("fetchEvents : paramètres, jeton, pages suivies", async () => {
  // deux réponses : { items: [e1], nextPageToken: "p2" } puis { items: [e2] }
  // attendu : 2 événements ; 1re URL contient calendars/<id encodé>/events, singleEvents=true, orderBy=startTime,
  // maxResults=2500, timeMin/timeMax en ISO ; 2e URL contient pageToken=p2 ; en-tête Authorization "Bearer tok"
});
test("401 : nouveau jeton et un seul nouvel essai", async () => {
  // fetch : 401 puis 200 → résultat ; googleAccessToken appelé 2 fois ; 401 puis 401 → AgendaError kind "http" status 401
});
test("accès perdu : AgendaError reconnect", async () => {
  // googleAccessToken rejette { code: "reconnect" } → rejects.toMatchObject({ kind: "reconnect" })
});
test("réseau coupé : AgendaError network", async () => {
  // fetch rejette TypeError → rejects.toMatchObject({ kind: "network" })
});
test("fetchCalendars : principal d'abord puis alphabétique", async () => {
  // items [{id:"b",summary:"Cours",backgroundColor:"#a"}, {id:"a",summary:"Moi",primary:true,backgroundColor:"#b"}, {id:"c",summary:"Anniversaires",backgroundColor:"#c"}]
  // attendu : ids ["a", "c", "b"]
});
test("fetchTasks : non faites puis faites depuis la date", async () => {
  // deux appels : 1er showCompleted=false ; 2e showCompleted=true, showHidden=true, completedMin=<ISO> ; seules les faites du 2e sont gardées
});
test("setTaskDone : PATCH du statut", async () => {
  // done=true → PATCH lists/l/tasks/t, body {"status":"completed"} ; done=false → body {"status":"needsAction","completed":null}
});
```

Les tests en commentaire s'écrivent avec ces entrées et ces assertions exactes.

- [ ] **Step 2 : lancer** `npx vitest run src/agenda/google.test.ts` — attendu : échec (module absent).
- [ ] **Step 3 : implémenter** `src/agenda/google.ts`. Bases : `https://www.googleapis.com/calendar/v3`, `https://tasks.googleapis.com/tasks/v1`. Un `request(url, init?)` interne : jeton, `fetch`, 401 → nouveau jeton et un nouvel essai, autre statut non 2xx → `AgendaError("http", status)`, rejet de `fetch` → `network`, rejet `{ code: "reconnect" }` du jeton → `reconnect`. Identifiants d'agenda encodés par `encodeURIComponent`. Messages d'erreur en français.
- [ ] **Step 4 : relancer** — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Client Google Agenda et Tasks`

### Task 3 : Disposition et couleurs

**Files :**
- Create : `src/agenda/layout.ts`, `src/agenda/colors.ts`
- Test : `src/agenda/layout.test.ts`, `src/agenda/colors.test.ts`

**Interfaces :**
- Consomme : `AgendaEvent`, `Task` (tâche 2), `ymd`, `addDays` (tâche 1), `ACCENTS`, `AccentId` (`src/account/account-settings.ts`).
- Produit :
  - `nearestAccent(hex: string): AccentId` (hex invalide → `"quartz"`) ;
  - `eventsOnDay(events: AgendaEvent[], day: Date): AgendaEvent[]` (ceux qui recouvrent `[jour, jour+1[` ; journées entières d'abord, puis par début) ;
  - `tasksOnDay(tasks: Task[], day: Date): Task[]` (`due === ymd(day)`) ;
  - `interface Placed { event: AgendaEvent; top: number; height: number; col: number; cols: number }` (`top` et `height` en minutes depuis minuit du jour) ;
  - `layoutDay(events: AgendaEvent[], day: Date): Placed[]` (événements horaires seulement, coupés au jour, hauteur min 20) ;
  - `overdue(tasks: Task[], today: Date): Task[]` (non faites, `due < ymd(today)`, plus ancienne d'abord) ; `undated(tasks: Task[]): Task[]` (non faites, sans date, ordre reçu).

- [ ] **Step 1 : écrire les tests**

```ts
test("couleur Google → accent le plus proche", () => {
  expect(nearestAccent("#9a9cff")).toBe("amethyste");
  expect(nearestAccent("#f83a22")).toBe("rutile");
  expect(nearestAccent("#16a765")).toBe("prasiolite");
  expect(nearestAccent("#fad165")).toBe("citrine");
  expect(nearestAccent("#4986e7")).toBe("quartz");
  expect(nearestAccent("n'importe quoi")).toBe("quartz");
});
test("journée entière d'un jour : le 7 seulement", () => {
  const e = ev({ allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 8) });
  expect(eventsOnDay([e], new Date(2026, 11, 7))).toHaveLength(1);
  expect(eventsOnDay([e], new Date(2026, 11, 8))).toHaveLength(0);
});
test("événement de 22 h à 2 h : sur les deux jours, coupé à minuit", () => {
  const e = ev({ start: new Date(2026, 11, 7, 22), end: new Date(2026, 11, 8, 2) });
  expect(layoutDay([e], new Date(2026, 11, 7))[0]).toMatchObject({ top: 22 * 60, height: 120 });
  expect(layoutDay([e], new Date(2026, 11, 8))[0]).toMatchObject({ top: 0, height: 120 });
});
test("chevauchements : colonnes par grappe", () => {
  const a = ev({ id: "a", start: h(9), end: h(11) }), b = ev({ id: "b", start: h(10), end: h(12) });
  const c = ev({ id: "c", start: h(11), end: h(12) }), d = ev({ id: "d", start: h(14), end: h(15) });
  const p = Object.fromEntries(layoutDay([d, c, b, a], DAY).map((x) => [x.event.id, [x.col, x.cols]]));
  expect(p).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
});
test("durée affichée minimale : 20 min", () =>
  expect(layoutDay([ev({ start: h(9), end: h(9) })], DAY)[0].height).toBe(20));
test("tâches en retard et sans date", () => {
  const t = [task("x", "2026-12-10"), task("y", "2026-12-01"), task("z", null), task("w", "2026-12-14"), { ...task("v", "2026-12-01"), done: true }];
  expect(overdue(t, new Date(2026, 11, 14)).map((x) => x.id)).toEqual(["y", "x"]);
  expect(undated(t).map((x) => x.id)).toEqual(["z"]);
});
```

(`ev`, `task`, `h(heure)`, `DAY` : petites fabriques du fichier de test, `DAY = new Date(2026, 11, 7)`.)

- [ ] **Step 2 : lancer** `npx vitest run src/agenda/layout.test.ts src/agenda/colors.test.ts` — attendu : échec.
- [ ] **Step 3 : implémenter.** Couleur : distance RGB pondérée (« redmean »). Disposition : algorithme du design §5.4 (tri par début puis fin la plus tardive, grappes par recouvrement de proche en proche, première colonne libre).
- [ ] **Step 4 : relancer** — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Disposition des événements et couleurs des agendas`

### Task 4 : Agendas masqués dans les réglages du compte

**Files :**
- Modify : `src/account/account-settings.ts`
- Test : `src/account/account-settings.test.ts`

**Interfaces :**
- Produit : `AccountSettings` gagne `hiddenCalendars: string[]` et `hiddenTaskLists: string[]` ; défauts `[]` ; `parseAccountSettings` garde seulement les tableaux de chaînes (sinon `[]`, éléments non chaînes retirés).

- [ ] **Step 1 : écrire les tests**

```ts
test("listes masquées : absentes → []", () =>
  expect(parseAccountSettings({ accent: "citrine" })).toEqual({ accent: "citrine", hiddenCalendars: [], hiddenTaskLists: [] }));
test("listes masquées : invalides nettoyées", () =>
  expect(parseAccountSettings({ hiddenCalendars: ["a", 3, "b"], hiddenTaskLists: "x" })).toMatchObject({ hiddenCalendars: ["a", "b"], hiddenTaskLists: [] }));
```

Le test existant « accent valide conservé, champ inconnu ignoré » attend désormais aussi les deux tableaux vides.

- [ ] **Step 2 : lancer** `npx vitest run src/account` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer** `npm test` — attendu : vert (aucun autre test cassé).
- [ ] **Step 5 : commit** — `feat: Agendas et listes masqués dans les réglages du compte`

### Task 5 : Store de l'agenda (cache, fenêtre, coche)

**Files :**
- Create : `src/agenda/agenda-store.ts`
- Test : `src/agenda/agenda-store.test.ts`

**Interfaces :**
- Consomme : tâches 1 à 4 ; `useAuth` (`user`, `googleConnected`, `settings`).
- Produit `useAgenda` (Zustand + `persist`, nom `quartz.agenda`) :
  - état : `view: View` ; `anchor: string` (`AAAA-MM-JJ`) ; `access: "ok" | "none" | "lost"` ; `loading: boolean` ; `offline: boolean` ; `updatedAt: number | null` ; `uid: string | null` ; `calendars: Calendar[]` ; `taskLists: TaskList[]` ; `tasks: Task[]` ; `events: Record<string, AgendaEvent[]>` (par `AAAA-MM`) ; `recent: string[]` (mois du plus récemment consulté au plus ancien) ; `pending: Record<string, boolean>` (coches en cours, par id de tâche) ; `message: string | null` ;
  - persistés : `view`, `uid`, `updatedAt`, `calendars`, `taskLists`, `tasks`, `events`, `recent` (dates des événements resérialisées : `start`/`end` relus en `Date` à la réhydratation) ;
  - `setView(v)`, `move(dir: -1 | 1)`, `goToday()`, `goTo(day: Date, view: View)` ; changer de période hors de la fenêtre chargée déclenche `refresh()` ;
  - `refresh(): Promise<void>` ;
  - `toggleTask(task: Task): Promise<void>` ;
  - `resetFor(uid: string | null): void` (vide le cache si l'`uid` change) ;
  - sélecteurs exportés : `visibleEvents(state, hiddenCalendars): AgendaEvent[]` (événements des mois de la fenêtre, sans doublons par `calendarId+id`, sans agendas masqués) et `visibleTasks(state, hiddenTaskLists): Task[]`.

Comportement de `refresh()` :
- pas d'utilisateur ou `googleConnected` faux → `access: "none"`, aucun appel ;
- un seul rafraîchissement à la fois (un appel pendant qu'un autre tourne attend le même) ;
- agendas, listes, puis en parallèle les événements de chaque agenda **non masqué** sur `windowRange(windowMonths(view, anchor))` et les tâches de chaque liste non masquée (`completedMin` = début de la fenêtre) ;
- succès : remplace **d'un bloc** `calendars`, `taskLists`, `tasks`, et `events[m]` pour chaque mois de la fenêtre (un événement va dans chaque mois qu'il recouvre) ; `access: "ok"`, `offline: false`, `updatedAt = Date.now()` ; `recent` mis à jour, mois au-delà de **12** retirés de `events` ;
- tâche dont une coche est en cours (`pending[id]`) ou a commencé après le début du rafraîchissement : garde l'état local ;
- `AgendaError reconnect` → `access: "lost"` ; `network` ou `http` → `offline: true`, cache gardé.

`toggleTask(task)` : inverse `done` tout de suite, `pending[id] = true`, `setTaskDone` ; échec → état d'avant restauré et `message` « Tâche non enregistrée : hors ligne » (`network`) ou « Tâche non enregistrée » (autre) ; `reconnect` → `access: "lost"`.

- [ ] **Step 1 : écrire les tests** (`./google` mocké ; `useAuth.setState` avec un `user` et `googleConnected: true` ; `vi.useFakeTimers()` + `vi.setSystemTime(new Date(2026, 11, 14, 12))`) :
  - « sans Google : access none, aucun appel » ;
  - « refresh charge la fenêtre : agendas non masqués seulement » — `hiddenCalendars: ["b"]` → `fetchEvents` appelé pour `a` seulement, avec `2026-11-01` et `2027-01-01` locaux ;
  - « un événement de deux mois va dans les deux » — 30 nov. → 2 déc. présent dans `events["2026-11"]` et `events["2026-12"]` ; `visibleEvents` ne le renvoie qu'une fois ;
  - « masquer un agenda le retire de l'affichage sans appel » — `visibleEvents(state, ["a"])` vide ;
  - « refresh en double : un seul chargement » — deux appels simultanés → `fetchCalendars` appelé une fois ;
  - « réseau coupé : offline, cache gardé » ;
  - « accès perdu : access lost » ;
  - « changer de mois dans la fenêtre : pas de rechargement ; au-delà : rechargement » — `move(1)` depuis décembre → la fenêtre (nov.–janv.) contient janvier mais `windowMonths` de janvier contient février → rechargement ; `goTo` d'un jour de décembre en vue semaine → aucun ;
  - « au plus 12 mois en cache » — 13 fenêtres successives → `Object.keys(events).length <= 12`, le plus ancien consulté retiré ;
  - « autre compte : cache vidé » — `resetFor("u2")` après `uid: "u1"` → `events` vide, `tasks` vide ;
  - « coche : immédiate puis envoyée » — `done` vrai avant la résolution de `setTaskDone` ;
  - « coche refusée : retour arrière et message » — `setTaskDone` rejette `AgendaError network` → `done` faux, `message` « Tâche non enregistrée : hors ligne » ;
  - « coche pendant un rafraîchissement : gardée » (Point de vigilance 3) — `refresh()` démarre (réponses en attente), `toggleTask(t)`, puis les réponses arrivent avec `t` non faite → `t.done` reste vrai ;
  - « accès perdu au milieu du chargement » (Point de vigilance 4) — `fetchTasks` rejette `reconnect` après que `fetchEvents` a réussi → `access: "lost"`, `events` inchangé.
- [ ] **Step 2 : lancer** `npx vitest run src/agenda/agenda-store.test.ts` — attendu : échec.
- [ ] **Step 3 : implémenter.** Pour distinguer « coche commencée après le début du rafraîchissement », un compteur de version par tâche suffit.
- [ ] **Step 4 : relancer** — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Store de l'agenda (cache, fenêtre, coche)`

### Task 6 : Branchement de l'agenda

**Files :**
- Create : `src/agenda/init.ts`
- Modify : `src/main.tsx`
- Test : `src/agenda/init.test.ts`

**Interfaces :**
- Consomme : `useAgenda` (tâche 5), `useAuth`, `useShell`, `onOverlayShown`.
- Produit : `initAgenda(): () => void` (même forme que `initNotes`).

Comportement :
- `useAuth` : `user.uid` change (ou devient `null`) → `resetFor(uid)` ; `googleConnected` passe à vrai, ou `hiddenCalendars` / `hiddenTaskLists` **perdent** un élément (un agenda ré-affiché) → `refresh()` ;
- `onOverlayShown` → `refresh()` si `updatedAt` est `null` ou plus vieux que 60 s ;
- section devient `agenda` → `refresh()` ; tant que la section est `agenda`, un intervalle de 5 min appelle `refresh()` si `!document.hidden` ; quitter la section arrête l'intervalle.

- [ ] **Step 1 : écrire les tests** (mêmes procédés que `src/notes/init.test.ts`) : « nouvel utilisateur : resetFor », « Google connecté : refresh », « agenda ré-affiché : refresh ; agenda masqué : pas de refresh », « overlay affiché : refresh si plus de 60 s, sinon rien », « section Agenda : refresh puis toutes les 5 min, arrêt en la quittant ».
- [ ] **Step 2 : lancer** `npx vitest run src/agenda/init.test.ts` — attendu : échec.
- [ ] **Step 3 : implémenter** et appeler `initAgenda()` dans `src/main.tsx` après `initNotes()`.
- [ ] **Step 4 : relancer** `npm test` — attendu : vert.
- [ ] **Step 5 : commit** — `feat: Rafraîchissements de l'agenda`

### Task 7 : Section Agenda — en-tête, mois, colonne Tâches, états

**Files :**
- Create : `src/agenda/AgendaView.tsx`, `src/agenda/MonthView.tsx`, `src/agenda/TaskColumn.tsx`, `src/agenda/TaskItem.tsx`
- Modify : `src/app/SectionView.tsx` (route `agenda`), `src/app/Shell.test.tsx` (les deux tests qui utilisent Agenda comme section factice passent sur Projets)
- Test : `src/agenda/AgendaView.test.tsx`

**Interfaces :**
- Consomme : `useAgenda`, `visibleEvents`, `visibleTasks`, `eventsOnDay`, `tasksOnDay`, `overdue`, `undated`, `nearestAccent`, `ACCENTS`, `periodTitle`, `monthGrid`, `relativeAgo`, `useShell.openSettings("comptes")`.
- Produit : `<AgendaView />` ; `<TaskItem task />` (case `role="checkbox"`, `aria-checked`, `aria-label` = titre, désactivée pendant `pending`) ; `MonthView` reçoit `onOpenEvent(e: AgendaEvent)` (utilisé en tâche 8).

Contenu :
- en-tête : boutons `aria-label` « Période précédente », « Période suivante », bouton « Aujourd'hui », titre `periodTitle` (`role="heading"`), bascule « Mois » / « Semaine » (`aria-pressed`) ; place réservée au menu Agendas (tâche 9) ;
- clavier sur la section (`onKeyDown` du conteneur, `tabIndex={-1}`, ignoré si la cible est un champ) : `ArrowLeft` / `ArrowRight`, `t`, `m`, `s` ;
- mois : grille `role="grid"`, cellules `role="gridcell"` avec `aria-label` de la date longue (« lundi 7 décembre 2026 ») ; aujourd'hui : numéro sur pastille améthyste ; hors du mois : atténué ; éléments : journées entières, horaires (`HH:MM` + titre), tâches (`TaskItem` compact) ; au-delà de **3** éléments : bouton « +N » → `goTo(jour, "week")` ;
- couleur d'un événement : `ACCENTS[nearestAccent(calendar.color)].hex` (barre de 3 px + fond à ~15 %) ;
- colonne Tâches (`aria-label` « Tâches », ~240 px) : groupes « En retard » (date courte sous le titre) et « Sans date » ; nom de la liste sous chaque tâche s'il y a plusieurs listes visibles ; vide : « Rien en retard. » ;
- états : `access "none"` → titre « Agenda Google non connecté » + bouton « Connecter Google » ; `"lost"` → « Accès Google perdu » + « Reconnecter Google » ; les deux appellent `openSettings("comptes")` ; premier chargement sans cache → « Chargement… » ;
- statut bas-droite : `loading` → « Mise à jour… » ; `offline` → « Hors ligne · mis à jour » + `relativeAgo` ; `message` → affiché 4 s puis effacé.

- [ ] **Step 1 : écrire les tests** (store rempli par `useAgenda.setState`, actions remplacées par des `vi.fn`, heure fixée au 14 déc. 2026) :
  - « titre du mois et navigation » — titre « Décembre 2026 » ; clic « Période suivante » → `move(1)` ;
  - « raccourcis clavier dans la section, pas dans un champ » — `ArrowRight` sur la section → `move(1)` ; `m`/`s` → `setView` ; une frappe dans la barre de palette n'appelle rien ;
  - « aujourd'hui mis en avant » — la cellule « lundi 14 décembre 2026 » porte `aria-current="date"` ;
  - « événements et tâches du jour, +N au-delà de 3 » — 5 éléments le 7 → 3 visibles + bouton « +2 » → `goTo(7 déc., "week")` ;
  - « agenda masqué : ses événements disparaissent » — `hiddenCalendars` dans `useAuth.settings` ;
  - « colonne Tâches : en retard et sans date » ;
  - « cocher une tâche appelle toggleTask » ;
  - « sans Google : écran de connexion qui ouvre les Paramètres » et « accès perdu : Reconnecter Google » ;
  - « hors ligne : statut avec l'ancienneté » ;
  - « message de coche refusée affiché ».
- [ ] **Step 2 : lancer** `npx vitest run src/agenda/AgendaView.test.tsx` — attendu : échec.
- [ ] **Step 3 : implémenter** et router `agenda` dans `SectionView`.
- [ ] **Step 4 : relancer** `npm test`, `npx tsc --noEmit`, `npm run lint` — attendu : verts et propres.
- [ ] **Step 5 : commit** — `feat: Section Agenda en vue mois avec colonne de tâches`

### Task 8 : Vue semaine et fiche d'événement

**Files :**
- Create : `src/agenda/WeekView.tsx`, `src/agenda/EventCard.tsx`
- Modify : `src/agenda/AgendaView.tsx`, `package.json`, `src-tauri/capabilities/default.json`
- Test : `src/agenda/WeekView.test.tsx`, `src/agenda/EventCard.test.tsx`

**Interfaces :**
- Consomme : `weekDays`, `layoutDay`, `eventsOnDay`, `tasksOnDay`, `TaskItem`, `openUrl` de `@tauri-apps/plugin-opener` (paquet npm à ajouter ; permission `opener:allow-open-url` à ajouter dans `src-tauri/capabilities/default.json`).
- Produit : `<WeekView anchor onOpenEvent />`, `<EventCard event calendar onClose />`.

Contenu :
- semaine : en-têtes des 7 jours (« lun. 7 ») ; bandeau du haut avec journées entières (une journée de plusieurs jours s'étale sur ses colonnes, bornée à la semaine) et tâches du jour ; grille 24 × 48 px, défilée sur 8 h au montage ; événements placés par `layoutDay` (`top`, `height` en px = minutes × 48 / 60) ; trait de l'heure actuelle (améthyste) sur la colonne d'aujourd'hui, mis à jour chaque minute ;
- fiche (`role="dialog"`, `aria-label` = titre) : titre, date et heures (« lundi 7 décembre · 14:00 – 16:00 », ou « Toute la journée », sur plusieurs jours les deux bornes), nom de l'agenda avec sa pastille, lieu, description en texte brut avec liens `https?://…` cliquables (ouverts par `openUrl`), bouton « Ouvrir dans Google Agenda » (si `link`), bouton fermer ; `Échap` ferme sans propager (Point de vigilance 5) ; clic hors de la fiche ferme.

- [ ] **Step 1 : écrire les tests** :
  - « 7 colonnes du lundi au dimanche » ;
  - « événements côte à côte » — deux événements chevauchants ont des `left` différents et une largeur de 50 % ;
  - « journée entière de trois jours : un seul bloc sur trois colonnes » ;
  - « trait de l'heure actuelle seulement aujourd'hui » ;
  - « fiche : heures, lieu, lien Google » — clic sur l'événement → dialogue « TP » avec « 14:00 – 16:00 » et « B12 » ; clic « Ouvrir dans Google Agenda » → `openUrl("https://cal/x")` ;
  - « fiche : liens de la description ouverts dans le navigateur » ;
  - « Échap ferme la fiche sans masquer Quartz » — rendu dans `<Shell />`, `hideOverlay` non appelé.
- [ ] **Step 2 : lancer** `npx vitest run src/agenda` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter**, `AgendaView` affiche `WeekView` en vue semaine et ouvre `EventCard` depuis les deux vues.
- [ ] **Step 4 : relancer** `npm test`, `npx tsc --noEmit`, `npm run lint` — attendu : verts et propres.
- [ ] **Step 5 : commit** — `feat: Vue semaine et fiche d'événement`

### Task 9 : Choix des agendas affichés

**Files :**
- Create : `src/agenda/CalendarPicker.tsx`
- Modify : `src/agenda/AgendaView.tsx` (menu « Agendas »), `src/account/AccountGroup.tsx` (sous la ligne Google, si Google est connecté)
- Test : `src/agenda/CalendarPicker.test.tsx`, `src/account/AccountGroup.test.tsx`

**Interfaces :**
- Consomme : `useAgenda` (`calendars`, `taskLists`), `useAuth` (`user`, `settings`), `updateAccountSettings`, `nearestAccent`, `ACCENTS`.
- Produit : `<CalendarPicker />` — deux listes de cases (`role="checkbox"`) « Agendas » puis « Listes de tâches », pastille de couleur, coché = affiché ; un clic envoie `updateAccountSettings(uid, { hiddenCalendars })` (ou `hiddenTaskLists`) avec l'identifiant ajouté ou retiré. Liste vide (jamais chargée) : « Ouvrez l'agenda pour charger vos agendas. »

- [ ] **Step 1 : écrire les tests** :
  - « décocher un agenda l'ajoute aux masqués » — `updateAccountSettings("u1", { hiddenCalendars: ["a"] })` ;
  - « cocher un agenda masqué le retire » ;
  - « idem pour les listes de tâches » ;
  - « menu Agendas : s'ouvre, Échap le ferme sans masquer Quartz » (dans `<Shell />`) ;
  - « Paramètres › Comptes : choix des agendas sous Google quand Google est connecté, absent sinon ».
- [ ] **Step 2 : lancer** `npx vitest run src/agenda src/account` — attendu : échec des nouveaux tests.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer** `npm test`, `npx tsc --noEmit`, `npm run lint` — attendu : verts et propres.
- [ ] **Step 5 : commit** — `feat: Choix des agendas affichés`

### Task 10 : Vérifications finales

- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` — verts et propres.
- [ ] `cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo test` — propres (seule la capability d'ouverture d'URL a pu changer).
- [ ] `npm run tauri build -- --debug --no-bundle` — compile.
- [ ] **En premier dans l'application** (approche « appels directs ») : la section Agenda charge les agendas. En cas d'erreur d'origine dans la console, passer le client sur `fetch` de `@tauri-apps/plugin-http` (permission limitée à `https://www.googleapis.com/*` et `https://tasks.googleapis.com/*`) et noter la décision.
- [ ] Vérification manuelle par l'utilisateur :
  - mois et semaine corrects, aujourd'hui en améthyste, couleurs proches de celles de Google ;
  - événement d'une journée entière, de plusieurs jours, de nuit (22 h – 2 h), événements qui se chevauchent ;
  - tâche datée à son jour, tâches en retard et sans date dans la colonne ; cocher une tâche et la voir cochée dans Google ;
  - masquer puis ré-afficher un agenda, dans le menu et dans les Paramètres, et le voir suivi sur une autre machine si possible ;
  - fiche d'un événement, lien Google Agenda, `Échap` ;
  - couper le réseau : « Hors ligne · mis à jour il y a … », coche refusée puis annulée ;
  - relancer Quartz : l'agenda s'affiche aussitôt depuis le cache.
