import { expect, test } from "vitest";
import { parseBookmark, sameUrl, siteOf, sortBookmarks, type Bookmark } from "./bookmarks";

test("sameUrl : barre finale, fragment et casse de l'hôte ignorés, requête gardée", () => {
  expect(sameUrl("https://a.fr/doc/", "https://a.fr/doc")).toBe(true);
  expect(sameUrl("https://a.fr/doc#s", "https://A.fr/doc")).toBe(true);
  expect(sameUrl("https://a.fr/doc?x=1", "https://a.fr/doc")).toBe(false);
  expect(sameUrl("https://a.fr/", "https://a.fr")).toBe(true);
  expect(sameUrl("pas une adresse", "pas une adresse")).toBe(true);
  expect(sameUrl("pas une adresse", "https://a.fr")).toBe(false);
});

test("sortBookmarks : en attente du serveur d'abord, puis du plus récent au plus ancien", () => {
  const b = (id: string, createdAt: number): Bookmark => ({ id, title: id, url: `https://${id}/`, createdAt });
  expect(sortBookmarks([b("a", 5), b("b", 0), b("c", 9)]).map((x) => x.id)).toEqual(["b", "c", "a"]);
});

test("parseBookmark : titre et adresse requis, horodatage du serveur", () => {
  expect(parseBookmark("x", { title: "", url: "https://a" })).toBeNull();
  expect(parseBookmark("x", { title: "A", url: "" })).toBeNull();
  expect(parseBookmark("x", null)).toBeNull();
  expect(parseBookmark("x", { title: "A", url: "https://a", createdAt: { toMillis: () => 42 } })).toEqual({
    id: "x",
    title: "A",
    url: "https://a",
    createdAt: 42,
  });
  expect(parseBookmark("x", { title: "A", url: "https://a", createdAt: null })?.createdAt).toBe(0);
});

test("siteOf : hôte sans www", () => {
  expect(siteOf("https://www.rust-lang.org/learn")).toBe("rust-lang.org");
  expect(siteOf("pas une adresse")).toBe("pas une adresse");
});

test("sameUrl : la barre finale n'est retirée que du chemin, jamais de la requête", () => {
  expect(sameUrl("https://a.fr/doc?next=/", "https://a.fr/doc?next=")).toBe(false);
  expect(sameUrl("https://ent.fr/login/?service=/", "https://ent.fr/login?service=/")).toBe(true);
});
