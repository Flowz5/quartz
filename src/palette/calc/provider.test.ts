import { expect, test, vi } from "vitest";
import type { PaletteContext, ScoredItem } from "../types";
import { calcProvider } from "./provider";

const ctx: PaletteContext = {
  auth: { status: "ready", user: null, googleConnected: false },
  machine: null,
  notes: { status: "ready", paths: [] },
  projects: [],
  bookmarks: [],
};

test("sans chiffre : rien, de façon synchrone", () => {
  expect(calcProvider.search!("agenda", ctx, false)).toEqual([]);
});

test("la première fois une promesse, ensuite synchrone", async () => {
  const first = calcProvider.search!("12*4,5+3", ctx, false);
  expect(first).toBeInstanceOf(Promise);
  const items = (await first) as ScoredItem[];
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ id: "calc:result", title: "= 57", volatile: true, score: 1, positions: [] });
  const again = calcProvider.search!("2*3", ctx, false);
  expect(Array.isArray(again)).toBe(true);
  expect((again as ScoredItem[])[0].title).toBe("= 6");
  // Premier import de mathjs : lent quand toute la suite tourne en parallèle.
}, 20_000);

test("pas un calcul : aucun résultat", async () => {
  expect(await calcProvider.search!("2026", ctx, false)).toEqual([]);
  expect(await calcProvider.search!("2026", ctx, true)).toHaveLength(1);
});

test("Copier copie le format français, l'action secondaire le format brut", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const [item] = (await calcProvider.search!("1000/3", ctx, false)) as ScoredItem[];
  expect(item.primary).toMatchObject({ label: "Copier", keepQuery: true, feedback: "Copié" });
  await item.primary.run();
  expect(writeText).toHaveBeenLastCalledWith("333,333333333");
  expect(item.secondary![0].label).toBe("Copier avec un point");
  await item.secondary![0].run();
  expect(writeText).toHaveBeenLastCalledWith("333.333333333");
});

test("le fournisseur est épinglé, préfixe =", () => {
  expect(calcProvider).toMatchObject({ id: "calc", group: "Calcul", prefix: "=", pinned: true });
});

test("avec le préfixe, une expression sans chiffre est calculée", async () => {
  const [item] = (await calcProvider.search!("pi", ctx, true)) as ScoredItem[];
  expect(item.title).toBe("= 3,14159265359");
  expect(await calcProvider.search!("", ctx, true)).toEqual([]);
});
