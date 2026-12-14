import { expect, test } from "vitest";
import { buildTree } from "./tree";

test("dossiers d'abord, tri naturel, sans .md", () => {
  const t = buildTree([
    { path: "b.md", dir: false },
    { path: "Cours", dir: true },
    { path: "Cours/Chap 10.md", dir: false },
    { path: "Cours/Chap 2.md", dir: false },
    { path: "Écrits", dir: true },
    { path: "a.md", dir: false },
  ]);
  expect(t.map((n) => n.name)).toEqual(["Cours", "Écrits", "a", "b"]);
  expect(t[0].children.map((n) => n.name)).toEqual(["Chap 2", "Chap 10"]);
  expect(t[0].children[0]).toMatchObject({ path: "Cours/Chap 2.md", dir: false });
  expect(t[1]).toMatchObject({ path: "Écrits", dir: true, children: [] });
});

test("un fichier dont le dossier n'est pas listé reste rattaché", () => {
  const t = buildTree([{ path: "X/n.md", dir: false }]);
  expect(t[0]).toMatchObject({ name: "X", dir: true });
  expect(t[0].children[0].name).toBe("n");
});
