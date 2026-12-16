import { expect, test } from "vitest";
import { findLinks, resolveLink } from "./links";

test("trouve les liens, alias, titres et intégrations", () => {
  expect(findLinks("voir [[Primitives]] et [[Cours/IPP|l'IPP]], ![[img.png]], [[Plan#Étapes]]")).toEqual([
    { from: 5, to: 19, target: "Primitives", embed: false },
    { from: 23, to: 42, target: "Cours/IPP", embed: false },
    { from: 44, to: 56, target: "img.png", embed: true },
    { from: 58, to: 73, target: "Plan", embed: false },
  ]);
  expect(findLinks("[[]] et [[ouvert")).toEqual([]);
});

const NOTES = ["Cours/Maths/Primitives.md", "Primitives.md", "Archives/Vieux/Primitives.md", "Plan.md", "Cours/IPP.md"];

test("résolution comme Obsidian", () => {
  expect(resolveLink("primitives", "Cours/Maths/Intégrales.md", NOTES)).toBe("Cours/Maths/Primitives.md");
  expect(resolveLink("Primitives", "Ailleurs/x.md", NOTES)).toBe("Primitives.md");
  expect(resolveLink("Cours/IPP", "x.md", NOTES)).toBe("Cours/IPP.md");
  expect(resolveLink("Plan.md", "x.md", NOTES)).toBe("Plan.md");
  expect(resolveLink("Inconnue", "x.md", NOTES)).toBeNull();
});

test("ambiguïté à profondeur égale : ordre alphabétique", () => {
  expect(resolveLink("N", "z.md", ["B/N.md", "A/N.md"])).toBe("A/N.md");
});
