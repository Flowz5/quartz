import { beforeEach, expect, test, vi } from "vitest";
import * as fs from "./bookmarks-firestore";
import { useBookmarks } from "./bookmarks-store";

let pushed: ((list: unknown[]) => void) | null = null;
vi.mock("./bookmarks-firestore", () => ({
  subscribeBookmarks: vi.fn((_uid: string, cb: (l: unknown[]) => void) => {
    pushed = cb;
    return () => {};
  }),
  newBookmark: vi.fn(() => "nouveau"),
  renameBookmark: vi.fn(() => Promise.resolve()),
  deleteBookmark: vi.fn(() => Promise.resolve()),
}));

beforeEach(() => {
  vi.clearAllMocks();
  pushed = null;
  useBookmarks.getState().resetFor(null);
});

test("sans compte : rien n'est créé", () => {
  expect(useBookmarks.getState().add("https://a/", "A")).toBeNull();
  expect(fs.newBookmark).not.toHaveBeenCalled();
});

test("ajout avant la première liste du serveur : refusé", () => {
  useBookmarks.getState().resetFor("u1");
  expect(useBookmarks.getState().add("https://a/", "A")).toBeNull();
  expect(fs.newBookmark).not.toHaveBeenCalled();
});

test("ajout : identifiant rendu et favori visible sans attendre le serveur", () => {
  useBookmarks.getState().resetFor("u1");
  pushed!([]);
  expect(useBookmarks.getState().add("https://a/", "A")).toBe("nouveau");
  expect(fs.newBookmark).toHaveBeenCalledWith("u1", { title: "A", url: "https://a/" });
  expect(useBookmarks.getState().bookmarks).toEqual([{ id: "nouveau", title: "A", url: "https://a/", createdAt: 0 }]);
});

test("même adresse ajoutée deux fois : un seul favori", () => {
  useBookmarks.getState().resetFor("u1");
  pushed!([]);
  const first = useBookmarks.getState().add("https://a/", "A");
  const second = useBookmarks.getState().add("https://a", "A bis");
  expect(second).toBe(first);
  expect(fs.newBookmark).toHaveBeenCalledTimes(1);
});

test("liste du serveur : remplace la liste locale, triée", () => {
  useBookmarks.getState().resetFor("u1");
  pushed!([
    { id: "a", title: "A", url: "https://a/", createdAt: 5 },
    { id: "b", title: "B", url: "https://b/", createdAt: 9 },
  ]);
  expect(useBookmarks.getState().bookmarks.map((b) => b.id)).toEqual(["b", "a"]);
});

test("renommer : titre vide ignoré, sinon enregistré", () => {
  useBookmarks.getState().resetFor("u1");
  useBookmarks.getState().rename("a", "  ");
  expect(fs.renameBookmark).not.toHaveBeenCalled();
  useBookmarks.getState().rename("a", " Nouveau ");
  expect(fs.renameBookmark).toHaveBeenCalledWith("u1", "a", "Nouveau");
});

test("retirer", () => {
  useBookmarks.getState().resetFor("u1");
  useBookmarks.getState().remove("a");
  expect(fs.deleteBookmark).toHaveBeenCalledWith("u1", "a");
});

test("déconnexion : liste vidée", () => {
  useBookmarks.getState().resetFor("u1");
  pushed!([]);
  useBookmarks.getState().add("https://a/", "A");
  useBookmarks.getState().resetFor(null);
  expect(useBookmarks.getState().bookmarks).toEqual([]);
});

test("avant la première liste du serveur : rien n'est ajouté (évite un doublon)", () => {
  useBookmarks.getState().resetFor("u1");
  expect(useBookmarks.getState().loaded).toBe(false);
  pushed!([]);
  expect(useBookmarks.getState().loaded).toBe(true);
});
