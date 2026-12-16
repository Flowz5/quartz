import { beforeEach, expect, test } from "vitest";
import { SECTIONS } from "../../app/sections";
import { useShell } from "../../app/shell-store";
import { search } from "../engine";
import type { PaletteContext } from "../types";
import { PROVIDERS } from ".";
import { sectionsProvider } from "./sections";
import { settingsProvider } from "./settings";

const ctx: PaletteContext = {
  auth: { status: "ready", user: null, googleConnected: false },
  machine: null,
  notes: { status: "ready", paths: [] },
  projects: [],
  bookmarks: [],
};

beforeEach(() => {
  localStorage.clear();
  useShell.setState({ section: "home", query: "", settingsTarget: null });
});

test("une section par entrée de SECTIONS, dans l'ordre", () => {
  expect(sectionsProvider.items!(ctx).map((i) => i.id)).toEqual(SECTIONS.map((s) => `section:${s.id}`));
  expect(sectionsProvider).toMatchObject({ id: "sections", group: "Sections" });
});

test("ouvrir une section change la section du shell", async () => {
  const agenda = sectionsProvider.items!(ctx).find((i) => i.id === "section:agenda")!;
  expect(agenda.primary.label).toBe("Ouvrir");
  await agenda.primary.run();
  expect(useShell.getState().section).toBe("agenda");
});

test("les quatre groupes des Paramètres", () => {
  expect(settingsProvider.items!(ctx).map((i) => [i.id, i.title])).toEqual([
    ["settings:general", "Général"],
    ["settings:chemins", "Chemins"],
    ["settings:comptes", "Comptes"],
    ["settings:apparence", "Apparence"],
  ]);
});

test("ouvrir un groupe des Paramètres pose la cible", async () => {
  await settingsProvider.items!(ctx).find((i) => i.id === "settings:comptes")!.primary.run();
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});

test("les mots-clés trouvent Paramètres et Chemins", () => {
  const ids = (q: string) => search(q, PROVIDERS, ctx, {}, 0).groups.flatMap((g) => g.items.map((i) => i.id));
  expect(ids("réglages")).toContain("section:settings");
  expect(ids("vault")).toContain("settings:chemins");
});

test("PROVIDERS : calcul, sections, paramètres, actions, note rapide, notes, projets, agenda, favoris, web", () => {
  expect(PROVIDERS.map((p) => p.id)).toEqual(["calc", "sections", "settings", "actions", "inbox", "notes", "projects", "entry", "bookmarks", "browser"]);
});

test("le groupe Web arrive après les résultats locaux", () => {
  const groups = search("paramètres", PROVIDERS, ctx, {}, 0).groups;
  expect(groups[groups.length - 1]?.title).toBe("Web");
  expect(groups.length).toBeGreaterThan(1);
});
