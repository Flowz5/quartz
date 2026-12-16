import { Circle } from "lucide-react";
import { expect, test, vi } from "vitest";
import { flatten, homeGroups, orderGroups, parseQuery, search } from "./engine";
import type { PaletteContext, PaletteItem, Provider, ResultGroup, ScoredItem } from "./types";

const NOW = 1_800_000_000_000;
const ctx: PaletteContext = {
  auth: { status: "ready", user: null, googleConnected: false },
  machine: null,
  notes: { status: "ready", paths: [] },
  projects: [],
  bookmarks: [],
};

function item(id: string, title: string, extra: Partial<PaletteItem> = {}): PaletteItem {
  return { id, title, icon: Circle, color: "red", primary: { label: "Ouvrir", run: vi.fn() }, ...extra };
}
const scored = (it: PaletteItem, score: number): ScoredItem => ({ ...it, score, positions: [] });
const itemsProvider = (id: string, group: string, items: PaletteItem[], extra: Partial<Provider> = {}): Provider => ({
  id,
  group,
  items: () => items,
  ...extra,
});

const many = itemsProvider("many", "Beaucoup", Array.from({ length: 8 }, (_, i) => item(`m${i}`, `Article ${i}`)));
const pref = itemsProvider("pref", "Préfixé", Array.from({ length: 8 }, (_, i) => item(`p${i}`, `Article ${i}`)), {
  prefix: ">",
});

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
  const { groups } = search("a", [many], ctx, {}, NOW);
  expect(groups).toHaveLength(1);
  expect(groups[0]).toMatchObject({ providerId: "many", title: "Beaucoup" });
  expect(groups[0].items).toHaveLength(5);
});

test("ce qui ne correspond pas est écarté, et un groupe vide est omis", () => {
  const p = itemsProvider("p", "P", [item("a", "Agenda"), item("n", "Notes")]);
  expect(search("agen", [p], ctx, {}, NOW).groups[0].items.map((i) => i.id)).toEqual(["a"]);
  expect(search("zzz", [p], ctx, {}, NOW).groups).toEqual([]);
});

test("avec un préfixe, seul son fournisseur répond et la limite passe à 50", () => {
  const { groups } = search("> a", [many, pref], ctx, {}, NOW);
  expect(groups.map((g) => g.providerId)).toEqual(["pref"]);
  expect(groups[0].items).toHaveLength(8);
});

test("les mots-clés trouvent un élément, sans positions dans le titre", () => {
  const settingsLike = itemsProvider("s", "S", [item("s", "Paramètres", { keywords: ["réglages"] })]);
  const { groups } = search("reglages", [settingsLike], ctx, {}, NOW);
  expect(groups[0].items[0].title).toBe("Paramètres");
  expect(groups[0].items[0].positions).toEqual([]);
});

test("une correspondance dans le titre porte ses positions", () => {
  const p = itemsProvider("p", "P", [item("a", "Agenda")]);
  expect(search("ag", [p], ctx, {}, NOW).groups[0].items[0].positions).toEqual([0, 1]);
});

test("à correspondance égale, l'élément utilisé passe devant", () => {
  const twins = itemsProvider("t", "T", [item("a", "Agenda A"), item("b", "Agenda B")]);
  expect(search("agenda", [twins], ctx, { b: { count: 3, last: NOW } }, NOW).groups[0].items[0].id).toBe("b");
});

test("le bonus d'usage n'écrase pas une correspondance nettement meilleure", () => {
  const mixed = itemsProvider("x", "X", [item("app", "Paramètres de langage"), item("ag", "Agenda")]);
  const items = search("ag", [mixed], ctx, { app: { count: 1000, last: NOW } }, NOW).groups[0].items;
  expect(items[0].title).toBe("Agenda");
});

test("groupe épinglé en tête, autres groupes par meilleur score", () => {
  const providers: Provider[] = [
    { id: "other", group: "Autre" },
    { id: "best", group: "Meilleur" },
    { id: "pinned", group: "Épinglé", pinned: true },
  ];
  const groups: ResultGroup[] = [
    { providerId: "other", title: "Autre", items: [scored(item("o", "o"), 0.4)] },
    { providerId: "pinned", title: "Épinglé", items: [scored(item("p", "p"), 0.1)] },
    { providerId: "best", title: "Meilleur", items: [scored(item("b", "b"), 0.9)] },
  ];
  expect(orderGroups(groups, providers).map((g) => g.providerId)).toEqual(["pinned", "best", "other"]);
});

test("une recherche synchrone répond tout de suite, triée et limitée", () => {
  const sync: Provider = {
    id: "sync",
    group: "Sync",
    search: () => Array.from({ length: 7 }, (_, i) => scored(item(`s${i}`, `S${i}`), i / 10)),
  };
  const { groups, pending } = search("x", [sync], ctx, {}, NOW);
  expect(pending).toEqual([]);
  expect(groups[0].items.map((i) => i.id)).toEqual(["s6", "s5", "s4", "s3", "s2"]);
});

test("une recherche asynchrone part dans pending", async () => {
  const asyncProv: Provider = {
    id: "async",
    group: "Async",
    search: () => Promise.resolve([scored(item("x", "X"), 1)]),
  };
  const { groups, pending } = search("x", [asyncProv], ctx, {}, NOW);
  expect(groups).toEqual([]);
  const group = await pending[0];
  expect(group).toMatchObject({ providerId: "async", title: "Async" });
  expect(group.items).toHaveLength(1);
});

test("forced vaut true seulement avec le préfixe du fournisseur", () => {
  const spy = vi.fn(() => []);
  const calc: Provider = { id: "calc", group: "Calcul", prefix: "=", search: spy };
  search("12", [calc], ctx, {}, NOW);
  search("=12", [calc], ctx, {}, NOW);
  expect(spy.mock.calls.map((c) => (c as unknown[])[2])).toEqual([false, true]);
});

test("flatten met les groupes bout à bout", () => {
  const a = scored(item("a", "A"), 1);
  const b = scored(item("b", "B"), 1);
  expect(flatten([{ providerId: "x", title: "X", items: [a] }, { providerId: "y", title: "Y", items: [b] }])).toEqual([a, b]);
});

const sections = itemsProvider(
  "sections",
  "Sections",
  Array.from({ length: 10 }, (_, i) => item(`section:${i}`, `Section ${i}`)),
);
const actions = itemsProvider("actions", "Actions", [item("action:hide", "Masquer"), item("calc:x", "Calcul", { volatile: true })]);

test("homeGroups : Récents puis Sections, sans id disparu ni volatile, 8 au plus", () => {
  const history: Record<string, { count: number; last: number }> = {
    "action:gone": { count: 1, last: NOW + 100 },
    "calc:x": { count: 1, last: NOW + 99 },
  };
  for (let i = 0; i < 10; i++) history[`section:${i}`] = { count: 1, last: NOW + i };
  const groups = homeGroups([sections, actions], ctx, history);
  expect(groups.map((g) => g.title)).toEqual(["Récents", "Sections"]);
  expect(groups[0].providerId).toBe("recent");
  expect(groups[0].items).toHaveLength(8);
  expect(groups[0].items[0].id).toBe("section:9");
  expect(groups[0].items.map((i) => i.id)).not.toContain("action:gone");
  expect(groups[0].items.map((i) => i.id)).not.toContain("calc:x");
  expect(groups[1].items).toHaveLength(10);
});

test("homeGroups sans historique : seulement Sections", () => {
  expect(homeGroups([sections], ctx, {}).map((g) => g.title)).toEqual(["Sections"]);
});
