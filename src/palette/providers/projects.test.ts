import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import { useProjects } from "../../projects/projects-store";
import { search } from "../engine";
import type { PaletteContext } from "../types";
import { PROVIDERS } from ".";
import { projectsProvider } from "./projects";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../projects/firestore", () => ({}));
vi.mock("../../projects/github-store", () => ({ githubToken: vi.fn(), githubLost: vi.fn() }));

const ctx: PaletteContext = {
  auth: { status: "ready", user: { uid: "u1", email: null, displayName: null, providers: [] }, googleConnected: false },
  machine: null,
  notes: { status: "ready", paths: [] },
  projects: [
    { id: "q", name: "quartz", repo: "flowz5/quartz", notesDir: "Projets/quartz" },
    { id: "m", name: "memoire", repo: null, notesDir: "Projets/memoire" },
  ],
  bookmarks: [],
};

const openAdd = vi.fn(() => Promise.resolve());
const openCreate = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  useShell.setState({ section: "home", query: "" });
  useProjects.setState({ view: { kind: "list" }, openAdd, openCreate });
});

test("un item par projet, plus l'ajout", () => {
  const items = projectsProvider.items!(ctx);
  expect(items.map((i) => [i.id, i.title, i.subtitle])).toEqual([
    ["project:q", "quartz", "flowz5/quartz"],
    ["project:m", "memoire", undefined],
    ["action:project-add", "Ajouter un projet", undefined],
    ["action:project-create", "Créer un projet", undefined],
  ]);
  expect(projectsProvider.group).toBe("Projets");
});

test("Ouvrir : section Projets sur le projet", async () => {
  await projectsProvider.items!(ctx)[0].primary.run();
  expect(useShell.getState().section).toBe("projects");
  expect(useProjects.getState().view).toEqual({ kind: "project", id: "q" });
});

test("Ajouter un projet ouvre le panneau", async () => {
  await projectsProvider.items!(ctx).slice(-2)[0].primary.run();
  expect(useShell.getState().section).toBe("projects");
  expect(openAdd).toHaveBeenCalled();
});

test("Créer un projet ouvre le formulaire", async () => {
  await projectsProvider.items!(ctx).slice(-1)[0].primary.run();
  expect(useShell.getState().section).toBe("projects");
  expect(openCreate).toHaveBeenCalled();
});

test("sans compte Quartz : rien", () => {
  expect(projectsProvider.items!({ ...ctx, auth: { ...ctx.auth, user: null }, projects: [] })).toEqual([]);
});

test("recherche : « quartz » trouve le projet", () => {
  const { groups } = search("quartz", PROVIDERS, ctx, {}, Date.now());
  expect(groups.find((g) => g.title === "Projets")?.items[0].id).toBe("project:q");
});
