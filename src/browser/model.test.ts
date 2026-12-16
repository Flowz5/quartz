import { describe, expect, test } from "vitest";
import { canGo, current, EMPTY_HISTORY, reduce, toTarget, type History, type HistoryEvent } from "./model";

const run = (...evs: HistoryEvent[]): History => evs.reduce(reduce, EMPTY_HISTORY);
const visit = (url: string): HistoryEvent[] => [
  { type: "started", url },
  { type: "finished", url },
];
const urls = (h: History) => h.entries.map((e) => (e.kind === "page" ? e.url : `?${e.query}`));

describe("toTarget", () => {
  test("adresses et recherches", () => {
    expect(toTarget("")).toBeNull();
    expect(toTarget("   ")).toBeNull();
    expect(toTarget("https://x.fr/a")).toEqual({ kind: "url", url: "https://x.fr/a" });
    expect(toTarget("doc.rust-lang.org")).toEqual({ kind: "url", url: "https://doc.rust-lang.org" });
    expect(toTarget("localhost:1420")).toEqual({ kind: "url", url: "https://localhost:1420" });
    expect(toTarget("file:///tmp/x")).toEqual({ kind: "url", url: "file:///tmp/x" });
    expect(toTarget("tauri multiwebview")).toEqual({ kind: "search", query: "tauri multiwebview" });
    expect(toTarget("a.b c")).toEqual({ kind: "search", query: "a.b c" });
  });
});

describe("historique", () => {
  test("redirection : une seule entrée, URL finale", () => {
    const h = run(
      { type: "started", url: "https://github.com/" },
      { type: "url", url: "https://github.com/?locale=fr-fr", provisional: true },
      { type: "finished", url: "https://github.com/?locale=fr-fr" },
    );
    expect(urls(h)).toEqual(["https://github.com/?locale=fr-fr"]);
    expect(h.loading).toBe(false);
  });

  test("application à une page : nouvelle entrée sans chargement", () => {
    const h = run(...visit("https://a/"), { type: "url", url: "https://a/issues" });
    expect(urls(h)).toEqual(["https://a/", "https://a/issues"]);
    expect(h.index).toBe(1);
  });

  test("précédent puis lien : la suite est coupée", () => {
    const h = run(...visit("https://a/"), ...visit("https://b/"), { type: "move", delta: -1 }, ...visit("https://a/"), ...visit("https://c/"));
    expect(urls(h)).toEqual(["https://a/", "https://c/"]);
  });

  test("précédent sans doublon", () => {
    const h = run(...visit("https://a/"), ...visit("https://b/"), { type: "move", delta: -1 });
    expect(h.moving).toBe(true);
    const after = run(...visit("https://a/"), ...visit("https://b/"), { type: "move", delta: -1 }, ...visit("https://a/"));
    expect(urls(after)).toEqual(["https://a/", "https://b/"]);
    expect(after.index).toBe(0);
    expect(after.moving).toBe(false);
  });

  test("résultats de recherche dans l'historique", () => {
    const h = run({ type: "results", query: "q" }, ...visit("https://a/"), { type: "move", delta: -1 });
    expect(current(h)).toEqual({ kind: "results", query: "q" });
    expect(h.moving).toBe(false);
  });

  test("titre de l'entrée courante", () => {
    const h = run(...visit("https://a/"), { type: "title", title: "A" });
    expect(current(h)).toEqual({ kind: "page", url: "https://a/", title: "A" });
  });

  test("limites", () => {
    expect(canGo(EMPTY_HISTORY, -1)).toBe(false);
    const h = run(...visit("https://a/"), ...visit("https://b/"));
    expect(canGo(h, -1)).toBe(true);
    expect(canGo(h, 1)).toBe(false);
    expect(reduce(h, { type: "move", delta: 1 })).toBe(h);
  });
});

describe("ordre réel de WebKit (adresse annoncée avant le chargement)", () => {
  test("redirection GitHub : une seule entrée", () => {
    const h = run(
      { type: "url", url: "https://github.com/" },
      { type: "started", url: "https://github.com/" },
      { type: "url", url: "https://github.com/?locale=fr-fr", provisional: true },
      { type: "finished", url: "https://github.com/?locale=fr-fr" },
    );
    expect(urls(h)).toEqual(["https://github.com/?locale=fr-fr"]);
  });

  test("lien cliqué avant la fin du chargement : la page courante reste dans l'historique", () => {
    const h = run(
      { type: "url", url: "https://a/" },
      { type: "started", url: "https://a/" },
      { type: "url", url: "https://b/" },
      { type: "started", url: "https://b/" },
      { type: "finished", url: "https://b/" },
    );
    expect(urls(h)).toEqual(["https://a/", "https://b/"]);
  });

  test("précédent : l'adresse annoncée n'ajoute pas d'entrée", () => {
    const h = run(
      ...visit("https://a/"),
      ...visit("https://b/"),
      { type: "move", delta: -1 },
      { type: "url", url: "https://a/" },
      { type: "started", url: "https://a/" },
      { type: "finished", url: "https://a/" },
    );
    expect(urls(h)).toEqual(["https://a/", "https://b/"]);
    expect(h.index).toBe(0);
  });
});
