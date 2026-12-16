import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import { useBrowser } from "../../browser/browser-store";
import { searchUrl } from "../../browser/model";
import type { PaletteContext, ScoredItem } from "../types";
import { browserProvider } from "./browser";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));

const ctx = {} as PaletteContext;
const open = vi.fn(async (_input: string) => {});
const searchWeb = vi.fn(async (_input: string) => {});
const search = (t: string) => browserProvider.search!(t, ctx, false) as ScoredItem[];

beforeEach(() => {
  vi.clearAllMocks();
  useShell.setState({ section: "home", query: "" });
  useBrowser.setState({ open, searchWeb });
});

test("texte libre : recherche sur le web", () => {
  const items = search("tauri webview");
  expect(items.map((i) => i.title)).toEqual(["Rechercher sur le web : tauri webview"]);
  expect(items[0].volatile).toBe(true);
});

test("adresse : Ouvrir en premier, puis la recherche", () => {
  expect(search("doc.rust-lang.org").map((i) => i.title)).toEqual([
    "Ouvrir doc.rust-lang.org",
    "Rechercher sur le web : doc.rust-lang.org",
  ]);
});

test("exécution : section Navigateur et ouverture", async () => {
  await search("tauri webview")[0].primary.run();
  expect(useShell.getState().section).toBe("browser");
  expect(searchWeb).toHaveBeenCalledWith("tauri webview");
  await search("doc.rust-lang.org")[0].primary.run();
  expect(open).toHaveBeenCalledWith("https://doc.rust-lang.org");
  await search("doc.rust-lang.org")[1].primary.run();
  expect(searchWeb).toHaveBeenLastCalledWith("doc.rust-lang.org");
});

test("ouvrir une adresse dans le navigateur système", async () => {
  await search("doc.rust-lang.org")[0].secondary![0].run();
  expect(openUrl).toHaveBeenCalledWith("https://doc.rust-lang.org");
  await search("tauri")[0].secondary![0].run();
  expect(openUrl).toHaveBeenLastCalledWith(searchUrl("tauri"));
});

test("saisie vide : rien", () => {
  expect(search("  ")).toEqual([]);
});
