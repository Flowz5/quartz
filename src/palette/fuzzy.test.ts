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
  expect(fuzzyMatch("ga", "Agenda")).not.toBeNull(); // g (1) puis a (5)
  expect(fuzzyMatch("dg", "Agenda")).toBeNull();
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
  expect(fuzzyMatch("tres", "Paramètres")!.positions).toEqual([6, 7, 8, 9]);
});

test("score dans (0, 1]", () => {
  for (const [q, t] of [
    ["a", "Agenda"],
    ["agenda", "Agenda"],
    ["s", "Se déconnecter"],
    ["sd", "Se déconnecter"],
  ]) {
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
