import { describe, expect, test } from "vitest";
import {
  assignMissing,
  clonesByRepo,
  notesDirFor,
  parseProject,
  parseRepos,
  repoFromRemote,
  repoStatus,
  shortPath,
  type Project,
  type Repo,
} from "./model";

const repo = (fullName: string): Repo => ({
  fullName,
  displayName: fullName,
  name: fullName.split("/")[1],
  private: false,
  archived: false,
  cloneUrl: `https://github.com/${fullName}.git`,
  htmlUrl: `https://github.com/${fullName}`,
});

const project = (id: string, repoName: string | null): Project => ({
  id,
  name: id,
  repo: repoName,
  notesDir: `Projets/${id}`,
});

test.each([
  ["https://github.com/Flowz5/Quartz.git", "flowz5/quartz"],
  ["https://github.com/flowz5/quartz", "flowz5/quartz"],
  ["git@github.com:Flowz5/quartz.git", "flowz5/quartz"],
  ["ssh://git@github.com/Flowz5/quartz/", "flowz5/quartz"],
  ["https://user@github.com/Flowz5/quartz.git", "flowz5/quartz"],
  ["https://gitlab.com/flowz5/quartz", null],
  ["https://github.com/flowz5", null],
  ["https://github.com.evil.io/flowz5/quartz", null],
  [null, null],
])("repoFromRemote(%s)", (url, expected) => expect(repoFromRemote(url)).toBe(expected));

describe("clones", () => {
  test("deux clones du même dépôt : aucune attribution", () => {
    const clones = clonesByRepo([
      { path: "/a/q", remote: "https://github.com/f/q" },
      { path: "/b/q", remote: "git@github.com:f/q.git" },
    ]);
    expect(assignMissing([project("p", "f/q")], {}, new Set(), clones)).toEqual({});
    expect(repoStatus(repo("f/q"), [], clones)).toEqual({ kind: "several", paths: ["/a/q", "/b/q"] });
  });

  test("chemin existant gardé, chemin disparu remplacé par le clone unique", () => {
    const clones = clonesByRepo([{ path: "/home/u/q", remote: "https://github.com/f/q" }]);
    const p = project("p", "f/q");
    expect(assignMissing([p], { p: "/old/q" }, new Set(["/old/q"]), clones)).toEqual({});
    expect(assignMissing([p], { p: "/old/q" }, new Set(), clones)).toEqual({ p: "/home/u/q" });
    expect(assignMissing([p], {}, new Set(), clones)).toEqual({ p: "/home/u/q" });
  });

  test("projet sans dépôt : jamais attribué", () => {
    const clones = clonesByRepo([{ path: "/x", remote: null }]);
    expect(assignMissing([project("p", null)], {}, new Set(), clones)).toEqual({});
  });

  test("statuts des dépôts", () => {
    const clones = clonesByRepo([{ path: "/h/q", remote: "https://github.com/F/Q.git" }]);
    expect(repoStatus(repo("f/q"), [project("p", "f/q")], clones)).toEqual({ kind: "added" });
    expect(repoStatus(repo("f/q"), [], clones)).toEqual({ kind: "cloned", path: "/h/q" });
    expect(repoStatus(repo("f/z"), [], clones)).toEqual({ kind: "missing" });
  });
});

test("parseProject : notesDir par défaut, repo en minuscules, nom requis", () => {
  expect(parseProject("p", { name: "Quartz", repo: "Flowz5/Quartz" })).toEqual({
    id: "p",
    name: "Quartz",
    repo: "flowz5/quartz",
    notesDir: "Projets/Quartz",
  });
  expect(parseProject("p", { name: "m", repo: null, notesDir: "Cours/m" })).toEqual({
    id: "p",
    name: "m",
    repo: null,
    notesDir: "Cours/m",
  });
  expect(parseProject("p", { repo: "f/q" })).toBeNull();
  expect(parseProject("p", { name: "  " })).toBeNull();
  expect(parseProject("p", undefined)).toBeNull();
});

test("parseRepos", () => {
  expect(
    parseRepos([
      {
        full_name: "Flowz5/Quartz",
        name: "Quartz",
        private: true,
        archived: false,
        clone_url: "https://github.com/Flowz5/Quartz.git",
        html_url: "https://github.com/Flowz5/Quartz",
      },
      { name: "sans-full-name" },
    ]),
  ).toEqual([
    {
      fullName: "flowz5/quartz",
      displayName: "Flowz5/Quartz",
      name: "Quartz",
      private: true,
      archived: false,
      cloneUrl: "https://github.com/Flowz5/Quartz.git",
      htmlUrl: "https://github.com/Flowz5/Quartz",
    },
  ]);
  expect(parseRepos({ message: "Bad credentials" })).toEqual([]);
});

test("notesDirFor", () => expect(notesDirFor("onyx-hub")).toBe("Projets/onyx-hub"));

test("shortPath", () => {
  expect(shortPath("/home/u/dev/q", "/home/u")).toBe("~/dev/q");
  expect(shortPath("/home/u/dev/q", "/home/u/")).toBe("~/dev/q");
  expect(shortPath("/home/uu/q", "/home/u")).toBe("/home/uu/q");
  expect(shortPath("/opt/q", null)).toBe("/opt/q");
});
