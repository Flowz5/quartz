# Étape 3 — Palette : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi.

**Objectif :** faire de la barre du haut une vraie palette : registre de fournisseurs, classement flou maison avec bonus d'usage, résultats groupés dans la zone de contenu, navigation au clavier, Accueil (Récents + Sections), calcul avec mathjs chargé à la demande, et les premières commandes (sections, groupes des Paramètres, actions).

**Architecture :**
- Tout est côté front, dans `src/palette/` : des **fonctions pures** (classement, historique, moteur, calcul) testées unitairement, puis une couche React (store de sélection, hook de résultats, composant de liste) branchée dans `Shell`.
- Un **fournisseur** donne soit une liste d'éléments (le moteur les filtre et les classe), soit une fonction de recherche synchrone ou asynchrone (le calcul est asynchrone la première fois, le temps de charger mathjs).
- Rust : une seule commande ajoutée, `quit_app`.

**Stack :** existante (React 19, Zustand 5, Tailwind 4, Vitest, lucide-react), plus `mathjs` 15 (import dynamique uniquement).

**Spec :** [`docs/palette.md`](palette.md) (design de l'étape 3) et [`docs/plan.md`](plan.md) §5.4.

## Contraintes globales

- Aucun emoji dans l'interface : icônes `lucide-react` uniquement. Interface en français.
- `mathjs` n'est **jamais** importé statiquement : seulement par `import("mathjs")`, pour rester hors du bundle principal.
- Pas de debounce sur les fournisseurs synchrones : une frappe affiche ses résultats dans le même rendu.
- 5 résultats par groupe au plus ; 50 quand un préfixe vise un seul fournisseur.
- Historique d'usage : `localStorage` (clé `quartz.palette-history`), 200 entrées au plus, jamais synchronisé.
- Bonus d'usage borné : `MAX_USAGE_BONUS = 0.3`, score flou dans `(0, 1]`.
- Calcul : 12 chiffres significatifs au plus, format français (virgule, espace fine U+202F pour les milliers).
- Le comportement existant de `Échap` (vide, puis masque) et de `Ctrl+K` est conservé.
- Commits `type: Message en français`, sans attribution Claude ; branche `feature/palette`.

## Points de vigilance (revue)

1. **Saisie faite uniquement d'espaces** : traitée comme vide (la section s'affiche, aucune recherche). Testé en tâche 6.
2. **Caractères spéciaux dans la saisie** (`(`, `[`, `+`, `\`, `*`) : le classement ne doit jamais lever d'exception. Testé en tâche 1.
3. **Résultats non finis ou non numériques** (`1/0`, `sqrt(-1)`, matrices) : aucun résultat de calcul, pas d'« Infinity » affiché. Testé en tâche 4.
4. **Frappe rapide pendant le premier chargement de mathjs** : la réponse d'une saisie périmée ne doit jamais s'afficher. Testé en tâche 6.
5. **Récent qui n'existe plus** (action devenue indisponible, par exemple « Se déconnecter » après déconnexion) : absent des Récents. Testé en tâche 3.

---

### Tâche 1 : Correspondance floue

**Fichiers :**
- Créer : `src/palette/fuzzy.ts`
- Test : `src/palette/fuzzy.test.ts`

**Interfaces :**
- Produit : `fuzzyMatch(query: string, text: string): { score: number; positions: number[] } | null` — `score` dans `(0, 1]`, `positions` = indices des caractères correspondants **dans `text` d'origine** ; `null` si pas de correspondance ou `query` vide (après `trim`).
- Produit : `normalize(s: string): string` — minuscules, sans accents, **caractère par caractère** (même longueur que l'entrée, pour garder les indices).

- [ ] **Étape 1 : écrire les tests**

```ts
import { expect, test } from "vitest";
import { fuzzyMatch, normalize } from "./fuzzy";

const rank = (q: string, texts: string[]) =>
  texts
    .map((t) => ({ t, m: fuzzyMatch(q, t) }))
    .filter((x) => x.m)
    .sort((a, b) => b.m!.score - a.m!.score)
    .map((x) => x.t);

test("normalize enlève casse et accents sans changer la longueur", () => {
  expect(normalize("Paramètres")).toBe("parametres");
  expect(normalize("ÉCHAP").length).toBe(5);
});

test("les lettres doivent apparaître dans l'ordre", () => {
  expect(fuzzyMatch("ga", "Agenda")).toBeNull();
  expect(fuzzyMatch("xyz", "Agenda")).toBeNull();
  expect(fuzzyMatch("", "Agenda")).toBeNull();
  expect(fuzzyMatch("   ", "Agenda")).toBeNull();
});

test("ag donne Agenda en premier", () => {
  expect(rank("ag", ["Paramètres", "Apparence générale", "Agenda"])[0]).toBe("Agenda");
});

test("insensible aux accents", () => {
  expect(fuzzyMatch("parametres", "Paramètres")).not.toBeNull();
  expect(fuzzyMatch("général", "General")).not.toBeNull();
});

test("débuts de mots favorisés", () => {
  expect(rank("lg", ["Langage", "Lier un compte Google"])[0]).toBe("Lier un compte Google");
});

test("début du texte et lettres consécutives favorisés", () => {
  expect(rank("gen", ["Agenda", "Général"])[0]).toBe("Général");
});

test("positions dans le texte d'origine", () => {
  expect(fuzzyMatch("ag", "Agenda")!.positions).toEqual([0, 1]);
  expect(fuzzyMatch("pa", "Paramètres")!.positions).toEqual([0, 1]);
});

test("score dans (0, 1]", () => {
  for (const [q, t] of [["a", "Agenda"], ["agenda", "Agenda"], ["s", "Se déconnecter"]]) {
    const s = fuzzyMatch(q, t)!.score;
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThanOrEqual(1);
  }
});

test("caractères spéciaux sans exception", () => {
  for (const q of ["(", "[", "+", "\\", "*", ".*", "?"]) {
    expect(() => fuzzyMatch(q, "Agenda (a+b) [x]")).not.toThrow();
  }
  expect(fuzzyMatch("(a+", "Agenda (a+b)")).not.toBeNull();
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/palette/fuzzy.test.ts`** — attendu : échec (module absent).

- [ ] **Étape 3 : implémenter `fuzzyMatch` et `normalize`**

Pas de regex construite depuis la saisie. Les espaces de la saisie sont ignorés. Approche suggérée : parcours gloutons de la saisie normalisée dans le texte normalisé, en essayant chaque position de départ possible de la première lettre et en gardant le meilleur score. Bonus : correspondance à l'indice 0, au début d'un mot (précédé d'un espace, `-`, `·`, `/`, `(`), lettre consécutive à la précédente ; malus proportionnel aux trous. Ramener le total dans `(0, 1]` (par exemple en divisant par le score maximal possible pour cette longueur de saisie).

- [ ] **Étape 4 : relancer les tests** — attendu : tous verts.

- [ ] **Étape 5 : commit** — `feat: Correspondance floue de la palette`

---

### Tâche 2 : Historique d'usage

**Fichiers :**
- Créer : `src/palette/history.ts`
- Test : `src/palette/history.test.ts`

**Interfaces :**
- Produit : `interface UsageEntry { count: number; last: number }` (`last` en millisecondes).
- Produit : `usePaletteHistory` (Zustand + `persist`, clé `quartz.palette-history`) avec `entries: Record<string, UsageEntry>` et `record(id: string, now?: number): void`.
- Produit : `MAX_USAGE_BONUS = 0.3`, `MAX_HISTORY = 200`.
- Produit : `usageBonus(entry: UsageEntry | undefined, now: number): number` dans `[0, MAX_USAGE_BONUS]`.
- Produit : `recentIds(entries: Record<string, UsageEntry>, limit: number): string[]` (du plus récent au plus ancien).

- [ ] **Étape 1 : écrire les tests**

```ts
import { beforeEach, expect, test } from "vitest";
import { MAX_HISTORY, MAX_USAGE_BONUS, recentIds, usageBonus, usePaletteHistory } from "./history";

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

beforeEach(() => {
  localStorage.clear();
  usePaletteHistory.setState({ entries: {} });
});

test("record compte les lancements et garde la date", () => {
  const { record } = usePaletteHistory.getState();
  record("section:agenda", NOW - 10);
  record("section:agenda", NOW);
  expect(usePaletteHistory.getState().entries["section:agenda"]).toEqual({ count: 2, last: NOW });
});

test("persisté sous quartz.palette-history", () => {
  usePaletteHistory.getState().record("x", NOW);
  expect(JSON.parse(localStorage.getItem("quartz.palette-history")!).state.entries.x.count).toBe(1);
});

test("au plus 200 entrées, les plus anciennes supprimées", () => {
  const { record } = usePaletteHistory.getState();
  for (let i = 0; i <= MAX_HISTORY; i++) record(`id${i}`, NOW + i);
  const entries = usePaletteHistory.getState().entries;
  expect(Object.keys(entries)).toHaveLength(MAX_HISTORY);
  expect(entries.id0).toBeUndefined();
  expect(entries[`id${MAX_HISTORY}`]).toBeDefined();
});

test("bonus nul sans usage, borné, croissant avec le nombre, décroissant avec l'ancienneté", () => {
  expect(usageBonus(undefined, NOW)).toBe(0);
  expect(usageBonus({ count: 1000, last: NOW }, NOW)).toBeLessThanOrEqual(MAX_USAGE_BONUS);
  expect(usageBonus({ count: 5, last: NOW }, NOW)).toBeGreaterThan(usageBonus({ count: 1, last: NOW }, NOW));
  expect(usageBonus({ count: 5, last: NOW - 30 * DAY }, NOW)).toBeLessThan(usageBonus({ count: 5, last: NOW }, NOW));
});

test("recentIds trie du plus récent au plus ancien et limite", () => {
  const entries = { a: { count: 9, last: 1 }, b: { count: 1, last: 3 }, c: { count: 1, last: 2 } };
  expect(recentIds(entries, 2)).toEqual(["b", "c"]);
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/palette/history.test.ts`** — attendu : échec.

- [ ] **Étape 3 : implémenter** — même modèle que `src/app/shell-store.ts` pour `persist`. Formule libre pour `usageBonus` tant que les tests passent (par exemple saturation sur le nombre × demi-vie de 7 jours sur l'ancienneté).

- [ ] **Étape 4 : relancer les tests** — attendu : verts.

- [ ] **Étape 5 : commit** — `feat: Historique d'usage de la palette`

---

### Tâche 3 : Registre, types et moteur

**Fichiers :**
- Créer : `src/palette/types.ts`, `src/palette/engine.ts`
- Test : `src/palette/engine.test.ts`

**Interfaces :**
- Consomme : `fuzzyMatch` (tâche 1), `usageBonus`, `recentIds`, `UsageEntry` (tâche 2).
- Produit (`types.ts`) :

```ts
import type { LucideIcon } from "lucide-react";
import type { AccountUser } from "../account/auth-api";
import type { MachineSettings } from "../settings/api";

export interface PaletteAction {
  label: string;                 // « Ouvrir », « Copier »…
  run(): void | Promise<void>;
  keepQuery?: boolean;           // true pour les copies
  feedback?: string;             // « Copié », affiché brièvement si keepQuery
}

export interface PaletteItem {
  id: string;                    // stable : « section:agenda », « settings:comptes », « action:sign-out »
  title: string;
  subtitle?: string;
  keywords?: string[];           // cachés, cherchés comme le titre
  icon: LucideIcon;
  color: string;                 // couleur CSS de la section
  primary: PaletteAction;
  secondary?: PaletteAction[];
  volatile?: boolean;            // true : jamais enregistré dans l'historique (calcul)
}

export interface ScoredItem extends PaletteItem {
  score: number;
  positions: number[];           // dans title ; [] si la correspondance vient d'un mot-clé
}

export interface PaletteContext {
  auth: { status: "unconfigured" | "loading" | "ready"; user: AccountUser | null; googleConnected: boolean };
  machine: MachineSettings | null;
}

export interface Provider {
  id: string;
  group: string;                 // titre du groupe affiché
  prefix?: string;               // « = » pour le calcul
  pinned?: boolean;              // groupe toujours en tête quand il a des résultats
  items?(ctx: PaletteContext): PaletteItem[];
  search?(text: string, ctx: PaletteContext, forced: boolean): ScoredItem[] | Promise<ScoredItem[]>;
}

export interface ResultGroup { providerId: string; title: string; items: ScoredItem[] }
```

- Produit (`engine.ts`) :
  - `parseQuery(raw: string, prefixes: string[]): { prefix: string | null; text: string }` — un préfixe est reconnu si `raw` commence par `prefix + " "`, ou, pour un préfixe **non alphabétique**, si `raw` commence par `prefix` (`=12*3`). `text` est le reste, `trim`é. Sinon `{ prefix: null, text: raw.trim() }`.
  - `search(raw: string, providers: Provider[], ctx: PaletteContext, history: Record<string, UsageEntry>, now: number): { groups: ResultGroup[]; pending: Promise<ResultGroup>[] }` — avec un préfixe, seul son fournisseur répond (`forced = true`), limite 50 ; sinon tous répondent (`forced = false`), limite 5. Pour un fournisseur `items`, le moteur calcule `fuzzyMatch` sur le titre puis sur chaque mot-clé (garde le meilleur ; `positions` seulement si c'est le titre) et ajoute `usageBonus`. Un fournisseur `search` qui renvoie une promesse alimente `pending` (groupe déjà limité et trié). Les groupes vides sont omis.
  - `orderGroups(groups: ResultGroup[], providers: Provider[]): ResultGroup[]` — fournisseurs `pinned` d'abord, puis par meilleur score décroissant.
  - `homeGroups(providers: Provider[], ctx: PaletteContext, history: Record<string, UsageEntry>): ResultGroup[]` — « Récents » (`providerId: "recent"`, 8 au plus, éléments dont l'`id` existe parmi les `items(ctx)` de tous les fournisseurs, non `volatile`), puis le groupe du fournisseur `sections` en entier, dans l'ordre déclaré. Récents omis s'il est vide. Score 0 partout.
  - `flatten(groups: ResultGroup[]): ScoredItem[]`.

- [ ] **Étape 1 : écrire les tests** — fournisseurs factices construits dans le fichier de test (icône `Circle`, actions `vi.fn()`).

```ts
// item(id, title, keywords?) fabrique un PaletteItem ; ctx est un PaletteContext minimal.
test("parseQuery reconnaît « = » collé ou suivi d'une espace, et ignore un préfixe inconnu", () => {
  expect(parseQuery("=12*3", ["="])).toEqual({ prefix: "=", text: "12*3" });
  expect(parseQuery("= 12*3", ["="])).toEqual({ prefix: "=", text: "12*3" });
  expect(parseQuery("n echo", ["="])).toEqual({ prefix: null, text: "n echo" });
  expect(parseQuery("  agenda ", ["="])).toEqual({ prefix: null, text: "agenda" });
});

test("un préfixe alphabétique exige l'espace", () => {
  expect(parseQuery("notes", ["n"])).toEqual({ prefix: null, text: "notes" });
  expect(parseQuery("n notes", ["n"])).toEqual({ prefix: "n", text: "notes" });
});

test("filtre, classe, et limite à 5 par groupe", () => {
  // fournisseur « many » avec 8 éléments qui contiennent tous « a »
  const { groups } = search("a", [many], ctx, {}, NOW);
  expect(groups[0].items).toHaveLength(5);
});

test("avec un préfixe, seul son fournisseur répond et la limite passe à 50", () => {
  // fournisseur « pref » (prefix « > ») avec 8 éléments, plus « many »
  const { groups } = search("> a", [many, pref], ctx, {}, NOW);
  expect(groups.map((g) => g.providerId)).toEqual(["pref"]);
  expect(groups[0].items).toHaveLength(8);
});

test("les mots-clés trouvent un élément, sans positions dans le titre", () => {
  // élément « Paramètres » avec keywords ["réglages"]
  const { groups } = search("reglages", [settingsLike], ctx, {}, NOW);
  expect(groups[0].items[0].title).toBe("Paramètres");
  expect(groups[0].items[0].positions).toEqual([]);
});

test("à correspondance égale, l'élément utilisé passe devant", () => {
  // deux éléments « Agenda A » et « Agenda B », historique { "b": { count: 3, last: NOW } }
  expect(search("agenda", [twins], ctx, { b: { count: 3, last: NOW } }, NOW).groups[0].items[0].id).toBe("b");
});

test("le bonus d'usage n'écrase pas une correspondance nettement meilleure", () => {
  // « Agenda » (non utilisé) contre « Apparence générale » (count 1000)
  const items = search("agenda", [mixed], ctx, { app: { count: 1000, last: NOW } }, NOW).groups[0].items;
  expect(items[0].title).toBe("Agenda");
});

test("groupe épinglé en tête, autres groupes par meilleur score", () => {
  // pinned avec score 0.1, deux groupes items de meilleurs scores différents
  expect(orderGroups(groups, providers).map((g) => g.providerId)).toEqual(["pinned", "best", "other"]);
});

test("une recherche asynchrone part dans pending", async () => {
  // fournisseur search qui renvoie Promise.resolve([scoredItem])
  const { groups, pending } = search("x", [asyncProv], ctx, {}, NOW);
  expect(groups).toEqual([]);
  expect((await pending[0]).items).toHaveLength(1);
});

test("homeGroups : Récents puis Sections, sans id disparu ni volatile, 8 au plus", () => {
  // historique de 10 ids de sections + "action:gone" (absent des items) + un id volatile
  const groups = homeGroups([sections, actions], ctx, history);
  expect(groups.map((g) => g.title)).toEqual(["Récents", "Sections"]);
  expect(groups[0].items).toHaveLength(8);
  expect(groups[0].items.map((i) => i.id)).not.toContain("action:gone");
});

test("homeGroups sans historique : seulement Sections", () => {
  expect(homeGroups([sections], ctx, {}).map((g) => g.title)).toEqual(["Sections"]);
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/palette/engine.test.ts`** — attendu : échec.

- [ ] **Étape 3 : implémenter `types.ts` et `engine.ts`** selon les signatures ci-dessus.

- [ ] **Étape 4 : relancer les tests** — attendu : verts.

- [ ] **Étape 5 : commit** — `feat: Registre et moteur de la palette`

---

### Tâche 4 : Calcul

**Fichiers :**
- Modifier : `package.json` (`npm install mathjs@^15`)
- Créer : `src/palette/calc/french.ts`, `src/palette/calc/evaluate.ts`, `src/palette/calc/format.ts`, `src/palette/calc/provider.ts`
- Test : `src/palette/calc/french.test.ts`, `src/palette/calc/evaluate.test.ts`, `src/palette/calc/format.test.ts`

**Interfaces :**
- Consomme : `Provider`, `ScoredItem` (tâche 3).
- Produit : `toMathjs(input: string): string` (`french.ts`).
- Produit : `interface CalcResult { value: number; unit: string | null }` et `evaluateCalc(math: MathJsInstance, input: string, forced: boolean): CalcResult | null` (`evaluate.ts`, `MathJsInstance` importé **en type seulement** : `import type`).
- Produit : `formatFr(r: CalcResult): string`, `formatPlain(r: CalcResult): string` (`format.ts`).
- Produit : `calcProvider: Provider` (`provider.ts`) : `id: "calc"`, `group: "Calcul"`, `prefix: "="`, `pinned: true`, `search` seulement.

Table des unités françaises (mots entiers ; `Ko/Mo/Go/To` sensibles à la casse), à compléter librement :

| Français | mathjs |
|---|---|
| `seconde(s)`, `minute(s)`, `heure(s)`, `jour(s)`, `semaine(s)`, `mois`, `an(s)`, `année(s)` | `seconds`, `minutes`, `hours`, `days`, `weeks`, `months`, `years`, `years` |
| `mètre(s)`, `kilomètre(s)`, `centimètre(s)`, `pouce(s)`, `pied(s)` | `m`, `km`, `cm`, `inch`, `ft` |
| `gramme(s)`, `kilo(s)`, `tonne(s)`, `litre(s)` | `g`, `kg`, `tonne`, `L` |
| `octet(s)`, `Ko`, `Mo`, `Go`, `To` | `bytes`, `kB`, `MB`, `GB`, `TB` |
| `°C`, `°F` | `degC`, `degF` |

- [ ] **Étape 1 : écrire les tests**

```ts
// french.test.ts
test.each([
  ["5 km en miles", "5 km to miles"],
  ["4,5*2", "4.5*2"],
  ["max(3;7)", "max(3,7)"],
  ["2 heures en minutes", "2 hours to minutes"],
  ["1,5 Go en Mo", "1.5 GB to MB"],
  ["100 °C en °F", "100 degC to degF"],
  ["10 cm en pouces", "10 cm to inch"],
  ["12*4.5+3", "12*4.5+3"],
])("%s → %s", (fr, out) => expect(toMathjs(fr)).toBe(out));

// format.test.ts
test("format français : virgule, espaces fines, 12 chiffres significatifs", () => {
  expect(formatFr({ value: 1234567.891, unit: null })).toBe("1 234 567,891");
  expect(formatFr({ value: 0.1 + 0.2, unit: null })).toBe("0,3");
  expect(formatFr({ value: 1 / 3, unit: null })).toBe("0,333333333333");
  expect(formatFr({ value: 212, unit: "degF" })).toBe("212 °F");
  expect(formatFr({ value: 3.5, unit: "miles" })).toBe("3,5 miles");
});
test("format brut : point, sans espaces", () => {
  expect(formatPlain({ value: 1234567.891, unit: null })).toBe("1234567.891");
  expect(formatPlain({ value: 1 / 3, unit: null })).toBe("0.333333333333");
  expect(formatPlain({ value: 3.5, unit: "miles" })).toBe("3.5 miles");
});

// evaluate.test.ts — avec le vrai mathjs
const math = (await import("mathjs")).create((await import("mathjs")).all);
test("opérations", () => {
  expect(evaluateCalc(math, "12*4.5+3", false)).toEqual({ value: 57, unit: null });
  expect(evaluateCalc(math, "4,5*2", false)).toEqual({ value: 9, unit: null });
  expect(evaluateCalc(math, "max(3;7)", false)!.value).toBe(7);
});
test("conversions", () => {
  const r = evaluateCalc(math, "5 km en miles", false)!;
  expect(r.value).toBeCloseTo(3.10686, 4);
  expect(r.unit).toMatch(/mile/);
  expect(evaluateCalc(math, "100 °C en °F", false)!.value).toBeCloseTo(212, 6);
  expect(evaluateCalc(math, "2 heures en minutes", false)!.value).toBeCloseTo(120, 6);
});
test("sans préfixe, une valeur seule ne donne rien ; avec, si", () => {
  expect(evaluateCalc(math, "2026", false)).toBeNull();
  expect(evaluateCalc(math, "5 km", false)).toBeNull();
  expect(evaluateCalc(math, "2026", true)).toEqual({ value: 2026, unit: null });
});
test("invalide, non fini ou non numérique : rien", () => {
  for (const s of ["", "abc", "iphone 15", "3 notes", "1/0", "sqrt(-1)", "[1,2]", "12*"]) {
    expect(evaluateCalc(math, s, true)).toBeNull();
  }
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/palette/calc`** — attendu : échec.

- [ ] **Étape 3 : implémenter**
  - `toMathjs` : virgule entre deux chiffres → point ; `;` → `,` ; ` en ` entre deux termes → ` to ` ; table des unités en remplacement par mot entier.
  - `evaluateCalc` : sans `forced`, rejeter d'emblée une saisie sans chiffre ou de la forme « nombre, éventuellement suivi d'un seul mot d'unité » (`/^-?[\d\s.,]+\s*[\p{L}°]*$/u` sur la saisie française). Évaluer `toMathjs(input)` dans un `try` ; accepter un `number` fini (et `-0` → `0`) ou une `Unit` (valeur `toNumeric()`, unité `formatUnits()`), sinon `null`.
  - `formatFr` : `Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 12 })` ; `degC`/`degF` affichés `°C`/`°F`.
  - `formatPlain` : `String(Number(value.toPrecision(12)))`, unité après une espace.
  - `calcProvider.search(text, ctx, forced)` : sans chiffre dans `text`, renvoyer `[]` sans charger mathjs. Sinon, si mathjs est déjà chargé, renvoyer le résultat **de façon synchrone** ; sinon renvoyer une promesse qui charge `import("mathjs")` une fois (promesse partagée, instance `create(all)` gardée en module) puis évalue. Un résultat donne un seul `ScoredItem` : `id: "calc:result"`, `volatile: true`, `title: "= " + formatFr(r)`, `subtitle: "Calcul"`, icône `Equal`, couleur `var(--q-accent)`, `score: 1`, `positions: []`, primaire `{ label: "Copier", keepQuery: true, feedback: "Copié", run: copie de formatFr(r) }`, secondaire `[{ label: "Copier avec un point", keepQuery: true, feedback: "Copié", run: copie de formatPlain(r) }]` via `navigator.clipboard.writeText`.

- [ ] **Étape 4 : relancer les tests** — attendu : verts.

- [ ] **Étape 5 : commit** — `feat: Calcul dans la palette (mathjs à la demande)`

---

### Tâche 5 : Fournisseurs Sections et Paramètres, défilement vers un groupe

**Fichiers :**
- Créer : `src/palette/providers/sections.ts`, `src/palette/providers/settings.ts`, `src/palette/providers/index.ts`
- Modifier : `src/app/shell-store.ts`, `src/settings/ui.tsx` (`Group`), `src/settings/SettingsView.tsx`, `src/account/AccountGroup.tsx`, `src/account/AppearanceGroup.tsx`
- Test : `src/palette/providers/providers.test.ts`, `src/app/shell-store.test.ts`, `src/settings/SettingsView.test.tsx`

**Interfaces :**
- Consomme : `Provider`, `PaletteItem` (tâche 3), `calcProvider` (tâche 4), `SECTIONS` (`src/app/sections.ts`).
- Produit (`shell-store.ts`) : `type SettingsGroupId = "general" | "chemins" | "comptes" | "apparence"` ; état `settingsTarget: SettingsGroupId | null` (non persisté) ; `openSettings(group: SettingsGroupId): void` (section `settings` + cible) ; `clearSettingsTarget(): void`.
- Produit (`ui.tsx`) : `Group` accepte `id?: string`, posé sur sa `<section>` sous la forme `settings-<id>`.
- Produit : `sectionsProvider` (`id: "sections"`, `group: "Sections"`, ids `section:<SectionId>`, action primaire « Ouvrir » → `useShell.getState().setSection(id)`), `settingsProvider` (`id: "settings"`, `group: "Paramètres"`, ids `settings:<SettingsGroupId>`, titres « Général », « Chemins », « Comptes », « Apparence », sous-titre « Paramètres », action « Ouvrir » → `openSettings`), et `PROVIDERS: Provider[] = [calcProvider, sectionsProvider, settingsProvider]` dans `index.ts` (l'ordre déclaré n'influe pas sur l'affichage, sauf pour Accueil).
- Mots-clés : Accueil `["palette", "recherche"]` ; Paramètres `["réglages", "préférences", "options"]` ; Général `["raccourci", "démarrage", "focus"]` ; Chemins `["vault", "dossier", "projets"]` ; Comptes `["google", "connexion", "email"]` ; Apparence `["couleur", "accent", "thème"]`.

- [ ] **Étape 1 : écrire les tests**

```ts
// providers.test.ts
test("une section par entrée de SECTIONS, dans l'ordre", () => {
  expect(sectionsProvider.items!(ctx).map((i) => i.id)).toEqual(SECTIONS.map((s) => `section:${s.id}`));
});
test("ouvrir une section change la section du shell", async () => {
  const agenda = sectionsProvider.items!(ctx).find((i) => i.id === "section:agenda")!;
  await agenda.primary.run();
  expect(useShell.getState().section).toBe("agenda");
});
test("ouvrir un groupe des Paramètres pose la cible", async () => {
  await settingsProvider.items!(ctx).find((i) => i.id === "settings:comptes")!.primary.run();
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});

// shell-store.test.ts (ajout)
test("settingsTarget n'est pas persisté", () => {
  useShell.getState().openSettings("chemins");
  expect(JSON.parse(localStorage.getItem("quartz.shell")!).state).toEqual({ section: "settings" });
});

// SettingsView.test.tsx (ajout ; Element.prototype.scrollIntoView = vi.fn() dans le test)
test("une cible fait défiler jusqu'au groupe puis s'efface", async () => {
  useShell.setState({ settingsTarget: "chemins" });
  render(<SettingsView />);
  await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toHaveAttribute("id", "settings-chemins");
  expect(useShell.getState().settingsTarget).toBeNull();
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/palette/providers src/app src/settings`** — attendu : échec des nouveaux tests.

- [ ] **Étape 3 : implémenter** — fournisseurs et store comme ci-dessus ; `id` passé à chaque `Group` (`general`, `chemins`, `comptes`, `apparence`) ; dans `SettingsView`, un `useEffect` sur `settingsTarget` (une fois les réglages chargés) appelle `document.getElementById("settings-" + target)?.scrollIntoView({ block: "start" })` puis `clearSettingsTarget()`.

- [ ] **Étape 4 : relancer `npm test`** — attendu : tout vert (les anciens tests compris).

- [ ] **Étape 5 : commit** — `feat: Commandes Sections et Paramètres de la palette`

---

### Tâche 6 : Résultats, clavier et intégration dans le shell

**Fichiers :**
- Créer : `src/palette/palette-store.ts`, `src/palette/execute.ts`, `src/palette/use-palette.ts`, `src/palette/PaletteResults.tsx`
- Modifier : `src/app/PaletteBar.tsx` (prop `onKeyDown`), `src/app/Shell.tsx`, `src/app/SectionView.tsx` (Accueil n'a plus de vue propre)
- Test : `src/palette/PaletteResults.test.tsx`, `src/app/Shell.test.tsx`

**Interfaces :**
- Consomme : `search`, `homeGroups`, `orderGroups`, `flatten`, types (tâche 3) ; `usePaletteHistory` (tâche 2) ; `PROVIDERS` (tâche 5) ; `useAuth` (`src/account/auth-store.ts`).
- Produit (`palette-store.ts`, Zustand non persisté) : `selectedId: string | null`, `secondary: number | null` (index dans les actions secondaires ouvertes, `null` = fermé), `flash: string | null`, et `select(id: string | null)`, `openSecondary()`, `moveSecondary(delta: 1 | -1, count: number)`, `closeSecondary()`, `showFlash(text: string)` (s'efface après 1500 ms).
- Produit (`execute.ts`) : `executeItem(item: PaletteItem, action: PaletteAction): Promise<void>` — enregistre l'`id` dans l'historique sauf `volatile` ; lance l'action ; si `keepQuery`, `showFlash(action.feedback ?? "Fait")` ; sinon `useShell.getState().setQuery("")` ; ferme les actions secondaires. En cas d'erreur : `console.error` et `showFlash("Échec de l'action")`.
- Produit (`use-palette.ts`) :
  - `usePaletteContext(): PaletteContext` — lit `useAuth` (status, user, googleConnected) ; `machine: null` jusqu'à la tâche 7.
  - `usePaletteResults(query: string, section: SectionId): ResultGroup[]` — saisie `trim` vide et section `home` → `homeGroups` ; saisie non vide → `search` puis ajout des `pending` résolus **seulement si la saisie n'a pas changé entre-temps** (jeton de requête), groupes réordonnés par `orderGroups` à chaque ajout.
  - `usePaletteKeys(groups: ResultGroup[]): (e: KeyboardEvent<HTMLInputElement>) => void` — `↓`/`↑` : sélection suivante/précédente avec boucle (ou navigation dans les actions secondaires si ouvertes) ; `Entrée` : action primaire de la ligne (ou action secondaire choisie) ; `Tab` : ouvre/ferme les actions secondaires si la ligne en a (toujours `preventDefault`) ; `Échap` : si les actions secondaires sont ouvertes, les ferme avec `preventDefault` **et `stopPropagation`** (le shell ne voit rien), sinon ne fait rien (le shell garde son comportement).
  - Sélection : à chaque changement de saisie, première ligne ; quand des groupes arrivent, la sélection suit `selectedId` s'il existe encore, sinon première ligne.
- Produit (`PaletteResults.tsx`) : `PaletteResults({ groups }: { groups: ResultGroup[] })` — `role="listbox"` `aria-label="Résultats"` ; titre de groupe en petites capitales (style des titres de `Group`) ; ligne `role="option"` `aria-selected`, icône dans `color`, titre avec les `positions` mises en valeur (`text-q-text` plus marqué), sous-titre en `text-q-text-2`, libellé de l'action primaire à droite de la ligne sélectionnée ; actions secondaires listées sous la ligne quand ouvertes ; survol = sélection, clic = action primaire ; « Aucun résultat » si aucun groupe ; `flash` dans un `role="status"`.
- `Shell` : `showResults = query.trim() !== "" || section === "home"` ; la section courante (sauf `home`) reste montée, avec l'attribut `hidden` quand `query.trim() !== ""`.

- [ ] **Étape 1 : écrire les tests** — dans `Shell.test.tsx`, garder les tests existants, poser `useAuth.setState({ status: "ready", user: null, googleConnected: false })` et réinitialiser `usePaletteHistory` et `usePalette` dans `beforeEach`.

```ts
test("taper affiche les résultats à la place de la section, vider la saisie la rend", async () => {
  useShell.setState({ section: "notes" });
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "agen");
  expect(screen.queryByRole("heading", { name: "Notes" })).toBeNull();
  expect(screen.getByRole("option", { name: /Agenda/ })).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("heading", { name: "Notes" })).toBeVisible();
});

test("une saisie faite d'espaces garde la section", async () => {
  useShell.setState({ section: "notes" });
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "   ");
  expect(screen.getByRole("heading", { name: "Notes" })).toBeVisible();
});

test("Accueil, saisie vide : Récents puis Sections", async () => {
  usePaletteHistory.setState({ entries: { "section:agenda": { count: 1, last: Date.now() } } });
  render(<Shell />);
  const groups = screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"));
  expect(groups).toEqual(["Récents", "Sections"]);
});

test("Entrée ouvre la section, vide la saisie et enregistre l'usage", async () => {
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "agen{Enter}");
  expect(useShell.getState()).toMatchObject({ section: "agenda", query: "" });
  expect(usePaletteHistory.getState().entries["section:agenda"].count).toBe(1);
});

test("↑ et ↓ bouclent", async () => {
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "a"); // plusieurs résultats
  const options = () => screen.getAllByRole("option");
  await user.keyboard("{ArrowUp}");
  expect(options().at(-1)).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{ArrowDown}");
  expect(options()[0]).toHaveAttribute("aria-selected", "true");
});

test("Échap en trois temps : actions secondaires, saisie, masquage", async () => {
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "=12*3");
  await screen.findByRole("option", { name: /= 36/ });
  await user.keyboard("{Tab}");
  expect(screen.getByText("Copier avec un point")).toBeVisible();
  await user.keyboard("{Escape}");
  expect(screen.queryByText("Copier avec un point")).toBeNull();
  expect(screen.getByRole("searchbox")).toHaveValue("=12*3");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("searchbox")).toHaveValue("");
  await user.keyboard("{Escape}");
  expect(hideOverlay).toHaveBeenCalledOnce();
});

test("Entrée sur un calcul copie, garde la saisie et affiche Copié", async () => {
  // navigator.clipboard.writeText mocké
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "12*4,5+3");
  await screen.findByRole("option", { name: /= 57/ });
  await user.keyboard("{Enter}");
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith("57");
  expect(screen.getByRole("status")).toHaveTextContent("Copié");
  expect(screen.getByRole("searchbox")).toHaveValue("12*4,5+3");
});

test("Entrée sans résultat ne fait rien", async () => {
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "zzzzqq{Enter}");
  expect(screen.getByText("Aucun résultat")).toBeVisible();
});
```

Dans `PaletteResults.test.tsx`, avec un fournisseur asynchrone factice dont on contrôle la promesse (`vi.mock("./providers", ...)`) :

```ts
test("la réponse d'une saisie périmée est ignorée", async () => {
  // le fournisseur renvoie une promesse par saisie, résolue à la main dans le désordre
  // taper « 12 » puis « 13 » ; résoudre d'abord la promesse de « 13 », puis celle de « 12 »
  expect(screen.getByRole("option", { name: /13/ })).toBeVisible();
  expect(screen.queryByRole("option", { name: /12/ })).toBeNull();
});

test("un groupe asynchrone arrivé ne déplace pas la sélection", async () => {
  // résultats synchrones A, B ; sélection sur B (↓) ; puis le groupe épinglé asynchrone arrive en tête
  expect(screen.getByRole("option", { name: /B/ })).toHaveAttribute("aria-selected", "true");
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/app src/palette`** — attendu : échec des nouveaux tests.

- [ ] **Étape 3 : implémenter** les quatre fichiers et l'intégration. `PaletteBar` transmet `onKeyDown` à l'`<input>`. Les groupes ont `role="group"` et `aria-label` = titre. `SectionView` ne gère plus `home`.

- [ ] **Étape 4 : relancer `npm test`, `npx tsc --noEmit`, `npm run lint`** — attendu : tout vert et propre.

- [ ] **Étape 5 : commit** — `feat: Résultats et navigation au clavier de la palette`

---

### Tâche 7 : Actions (compte, vault, masquer, quitter)

**Fichiers :**
- Créer : `src/settings/machine-store.ts`, `src/palette/providers/actions.ts`
- Modifier : `src/settings/SettingsView.tsx`, `src/palette/use-palette.ts` (`machine`), `src/palette/providers/index.ts`, `src/app/overlay.ts`, `src-tauri/src/overlay.rs`, `src-tauri/src/lib.rs`
- Test : `src/palette/providers/actions.test.ts`, `src/settings/machine-store.test.ts`

**Interfaces :**
- Consomme : `useAuth().run`, `authApi.signInWithGoogle`, `authApi.linkGoogle`, `authApi.signOut` ; `api.getMachineSettings`, `api.pickFolder`, `api.setPaths` ; `hideOverlay` ; `openSettings` (tâche 5).
- Produit (`machine-store.ts`) : `useMachineSettings` (Zustand) avec `settings: MachineSettings | null`, `load(): Promise<void>`, `set(s: MachineSettings): void`. `SettingsView` y écrit chaque `MachineSettings` reçu de Rust (chargement initial et `apply`) ; `Shell` appelle `load()` au montage.
- Produit (Rust) : commande `quit_app(app: AppHandle)` dans `overlay.rs` (`app.exit(0)`), enregistrée dans `lib.rs` ; côté front `quitApp(): Promise<void>` dans `src/app/overlay.ts`.
- Produit : `actionsProvider: Provider` (`id: "actions"`, `group: "Actions"`), ajouté à `PROVIDERS`. Couleur : celle de la section Paramètres.

| id | Titre | Icône | Visible si | Action primaire |
|---|---|---|---|---|
| `action:google-sign-in` | Se connecter avec Google | `LogIn` | `status === "ready"` et pas d'utilisateur | `openSettings("comptes")` puis `run("google", signInWithGoogle)` |
| `action:google-link` | Lier un compte Google | `Link` | utilisateur sans `google.com` dans `providers` | `openSettings("comptes")` puis `run("google", linkGoogle)` |
| `action:sign-out` | Se déconnecter | `LogOut` | utilisateur connecté | `run("email", signOut)` |
| `action:copy-vault` | Copier le chemin de la vault | `Copy` | `machine.vaultPath` défini | copie, `keepQuery`, `feedback: "Copié"` |
| `action:pick-vault` | Choisir la vault | `FolderOpen` | toujours | `pickFolder()` ; si un dossier : `setPaths({ vaultPath, projectsDir })` puis `useMachineSettings.set` |
| `action:hide` | Masquer Quartz | `EyeOff` | toujours | `hideOverlay()` |
| `action:quit` | Quitter Quartz | `Power` | toujours | `quitApp()` |

Les actions de compte n'attendent pas la fin de `run` (le navigateur peut rester ouvert longtemps) : elles le lancent avec `void`.

- [ ] **Étape 1 : écrire les tests**

```ts
// actions.test.ts — ctx construit à la main
const ids = (ctx: PaletteContext) => actionsProvider.items!(ctx).map((i) => i.id);
test("déconnecté : connexion Google, pas de déconnexion", () => {
  expect(ids(ctx({ user: null }))).toContain("action:google-sign-in");
  expect(ids(ctx({ user: null }))).not.toContain("action:sign-out");
});
test("comptes non configurés : aucune action de compte", () => {
  expect(ids(ctx({ status: "unconfigured" })).filter((id) => /google|sign/.test(id))).toEqual([]);
});
test("compte email sans Google : lier, et pas se connecter", () => {
  const c = ctx({ user: { uid: "u", email: "a@b.c", displayName: null, providers: ["password"] } });
  expect(ids(c)).toEqual(expect.arrayContaining(["action:google-link", "action:sign-out"]));
  expect(ids(c)).not.toContain("action:google-sign-in");
});
test("compte Google : ni lier ni se connecter", () => {
  const c = ctx({ user: { uid: "u", email: null, displayName: null, providers: ["google.com"] } });
  expect(ids(c)).not.toContain("action:google-link");
});
test("copier la vault seulement si elle est définie", () => {
  expect(ids(ctx({ vaultPath: null }))).not.toContain("action:copy-vault");
  expect(ids(ctx({ vaultPath: "/home/x/vault" }))).toContain("action:copy-vault");
});
test("se connecter ouvre Paramètres › Comptes et lance la connexion", async () => {
  // useAuth.run et authApi mockés
  await item("action:google-sign-in").primary.run();
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
  expect(run).toHaveBeenCalledWith("google", authApi.signInWithGoogle);
});
test("choisir la vault : rien si on annule le sélecteur", async () => {
  vi.mocked(api.pickFolder).mockResolvedValue(null);
  await item("action:pick-vault").primary.run();
  expect(api.setPaths).not.toHaveBeenCalled();
});

// machine-store.test.ts
test("load lit les réglages de Rust", async () => {
  vi.mocked(api.getMachineSettings).mockResolvedValue(settings);
  await useMachineSettings.getState().load();
  expect(useMachineSettings.getState().settings).toEqual(settings);
});
```

- [ ] **Étape 2 : lancer `npx vitest run src/palette src/settings`** — attendu : échec.

- [ ] **Étape 3 : implémenter** (front et commande Rust).

- [ ] **Étape 4 : vérifier** — `npm test`, `npx tsc --noEmit`, `npm run lint`, puis dans `src-tauri` : `cargo clippy -- -D warnings` et `cargo test`. Attendu : tout vert et propre.

- [ ] **Étape 5 : commit** — `feat: Actions de la palette (compte, vault, masquer, quitter)`

---

### Tâche 8 : Vérifications finales

- [ ] **Étape 1 : vérifier que mathjs est hors du bundle principal** — `npm run build`, puis `grep -l "createUnit" dist/assets/*.js`. Attendu : un seul fichier, **différent** du script chargé par `dist/index.html` (`grep -o 'assets/[^"]*\.js' dist/index.html`).

- [ ] **Étape 2 : suite complète** — `npm test`, `npx tsc --noEmit`, `npm run lint`, puis dans `src-tauri` : `cargo clippy -- -D warnings` et `cargo test`. Attendu : tout vert, sans avertissement.

- [ ] **Étape 3 : vérification à la main** (build `npm run tauri build -- --debug --no-bundle`, lancement via le raccourci) :
  - frappe rapide dans la palette : aucun retard perceptible ;
  - premier calcul après lancement (chargement de mathjs) : résultat en moins d'une demi-seconde, et l'ouverture de Quartz n'a pas ralenti ;
  - `5 km en miles`, `100 °C en °F`, `4,5*2`, `=2026` ; `Entrée` copie ; `Tab` → « Copier avec un point » ;
  - « comptes » → Entrée : Paramètres s'ouvre sur le groupe Comptes ;
  - Accueil : Récents puis Sections ; les Récents suivent l'usage ;
  - « Masquer Quartz » masque, « Quitter Quartz » ferme l'application.

- [ ] **Étape 4 : commit** des éventuelles corrections — `fix: …` selon ce qui a été trouvé.
