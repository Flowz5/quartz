import { expect, test } from "vitest";
import { dirsWithChanges, isBinaryError, notesOf, parseStoredWorkspace, pushRecent, searchFiles, tabLabels } from "./model";

test("noms d'onglets ambigus", () => {
  expect(tabLabels(["src/index.ts", "lib/index.ts", "src/App.tsx"])).toEqual({
    "src/index.ts": "src/index.ts",
    "lib/index.ts": "lib/index.ts",
    "src/App.tsx": "App.tsx",
  });
  expect(tabLabels(["index.ts", "lib/index.ts"])).toEqual({ "index.ts": "index.ts", "lib/index.ts": "lib/index.ts" });
});

test("searchFiles : flou, limite, plus court à égalité", () => {
  const files = ["src/projects/model.ts", "src/notes/model.ts", "docs/plan.md"];
  expect(searchFiles("model", files).map((r) => r.path)).toEqual(["src/notes/model.ts", "src/projects/model.ts"]);
  expect(searchFiles("", files)).toEqual([]);
  expect(searchFiles("zzz", files)).toEqual([]);
  expect(searchFiles("m", Array.from({ length: 80 }, (_, i) => `m${i}`))).toHaveLength(50);
  expect(searchFiles("plan", files)[0].positions.length).toBeGreaterThan(0);
});

test("pushRecent", () => {
  expect(pushRecent(["a", "b"], "b")).toEqual(["b", "a"]);
  const ten = Array.from({ length: 10 }, (_, i) => `f${i}`);
  expect(pushRecent(ten, "n")).toHaveLength(10);
  expect(pushRecent(ten, "n")[0]).toBe("n");
});

test("parseStoredWorkspace", () => {
  const empty = { tabs: [], active: null, expanded: [], recent: [] };
  expect(parseStoredWorkspace("{")).toEqual(empty);
  expect(parseStoredWorkspace(null)).toEqual(empty);
  expect(
    parseStoredWorkspace(
      JSON.stringify({
        tabs: [{ path: "a.ts", draft: { text: "x", baseHash: "h", crlf: false, bom: false } }, { path: 3 }, { path: "b.ts", draft: { text: 1 } }],
        active: "a.ts",
        expanded: ["src", 2],
        recent: ["a.ts"],
      }),
    ),
  ).toEqual({
    tabs: [{ path: "a.ts", draft: { text: "x", baseHash: "h", crlf: false, bom: false } }, { path: "b.ts" }],
    active: "a.ts",
    expanded: ["src"],
    recent: ["a.ts"],
  });
});

test("isBinaryError", () => {
  expect(isBinaryError({ code: "not-utf8" })).toBe(true);
  expect(isBinaryError({ code: "too-large" })).toBe(true);
  expect(isBinaryError({ code: "conflict" })).toBe(false);
  expect(isBinaryError("x")).toBe(false);
});

test("notesOf : notes du dossier, récursif, sans voisin au préfixe commun", () => {
  const e = (path: string, dir = false) => ({ path, dir });
  expect(
    notesOf(
      [e("Projets/quartz", true), e("Projets/quartz/sous/b.MD"), e("Projets/quartz/a.md"), e("Projets/quartz/img.png"), e("Projets/quartz-bis/c.md"), e("Projets/quartz/sous", true)],
      "Projets/quartz",
    ),
  ).toEqual(["Projets/quartz/a.md", "Projets/quartz/sous/b.MD"]);
  expect(notesOf([e("Projets/q/a.md")], "Projets/q/")).toEqual(["Projets/q/a.md"]);
});

test("dirsWithChanges", () => {
  expect([...dirsWithChanges({ "src/a/b.ts": "modified", "c.ts": "untracked", "src/d.ts": "added" })].sort()).toEqual(["src", "src/a"]);
  expect(dirsWithChanges({}).size).toBe(0);
});
