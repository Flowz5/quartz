import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../account/auth-store";
import { hideOverlay } from "../app/overlay";
import { useShell } from "../app/shell-store";
import { useMachineSettings } from "../settings/machine-store";
import type { Project } from "./model";
import { useProjects } from "./projects-store";
import { ProjectsView } from "./ProjectsView";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("@tauri-apps/api/path", () => ({ homeDir: vi.fn(() => Promise.resolve("/home/u")) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../app/overlay", () => ({ hideOverlay: vi.fn() }));
vi.mock("../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});
vi.mock("./github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: true })), githubToken: vi.fn(), githubLost: vi.fn() };
});
vi.mock("./firestore", () => ({}));

const p = (id: string, name: string, repo: string | null): Project => ({ id, name, repo, notesDir: `Projets/${name}` });
const actions = {
  openAdd: vi.fn(() => Promise.resolve()),
  remove: vi.fn(() => Promise.resolve()),
  rename: vi.fn(() => Promise.resolve()),
  cloneProject: vi.fn(() => Promise.resolve()),
  choosePath: vi.fn(() => Promise.resolve()),
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ status: "ready", user: { uid: "u1" } } as never);
  useShell.setState({ section: "projects", query: "" });
  useMachineSettings.setState({
    settings: {
      shortcut: null,
      autostart: true,
      hideOnBlur: true,
      vaultPath: "/v",
      projectsDir: "/home/u",
      projectPaths: { q: "/home/u/dev/quartz", m: "/home/u/memoire" },
    },
  });
  useProjects.setState({
    uid: "u1",
    loaded: true,
    projects: [p("t", "topaze", "flowz5/topaze"), p("q", "quartz", "flowz5/quartz"), p("m", "memoire", null)],
    existing: new Set(["/home/u/dev/quartz", "/home/u/memoire"]),
    view: { kind: "list" },
    busy: {},
    error: null,
    ...actions,
  });
});

const rows = () => screen.getAllByRole("listitem");

test("liste triée par nom, chemins raccourcis, projets introuvables", async () => {
  render(<ProjectsView />);
  expect(rows().map((r) => within(r).getByRole("heading").textContent)).toEqual(["memoire", "quartz", "topaze"]);
  expect(await screen.findByText("~/dev/quartz")).toBeInTheDocument();
  expect(within(rows()[0]).getByText("pas de dépôt GitHub")).toBeInTheDocument();
  const topaze = rows()[2];
  expect(within(topaze).getByText("introuvable ici")).toBeInTheDocument();
  await userEvent.click(within(topaze).getByRole("button", { name: "Cloner" }));
  expect(actions.cloneProject).toHaveBeenCalledWith("t");
  await userEvent.click(within(topaze).getByRole("button", { name: "Choisir…" }));
  expect(actions.choosePath).toHaveBeenCalledWith("t");
});

test("introuvable sans dépôt : pas de Cloner", () => {
  useProjects.setState({ existing: new Set(["/home/u/dev/quartz"]) });
  render(<ProjectsView />);
  expect(within(rows()[0]).getByText("introuvable ici")).toBeInTheDocument();
  expect(within(rows()[0]).queryByRole("button", { name: "Cloner" })).toBeNull();
});

test("clavier : flèche bas puis Entrée ouvre le projet, a ouvre l'ajout", async () => {
  render(<ProjectsView />);
  screen.getByRole("region", { name: "Projets" }).focus();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(useProjects.getState().view).toEqual({ kind: "project", id: "q" });
  act(() => useProjects.setState({ view: { kind: "list" } }));
  screen.getByRole("region", { name: "Projets" }).focus();
  await userEvent.keyboard("a");
  expect(actions.openAdd).toHaveBeenCalled();
});

test("Retirer de la liste : confirmation puis remove", async () => {
  render(<ProjectsView />);
  await userEvent.click(within(rows()[1]).getByRole("button", { name: "Actions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Retirer de la liste" }));
  expect(actions.remove).not.toHaveBeenCalled();
  expect(screen.getByText(/Les fichiers ne sont pas touchés/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Retirer" }));
  expect(actions.remove).toHaveBeenCalledWith("q");
});

test("Renommer : Entrée enregistre, Échap annule sans atteindre le shell", async () => {
  render(<ProjectsView />);
  await userEvent.click(within(rows()[1]).getByRole("button", { name: "Actions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Renommer" }));
  const input = screen.getByRole("textbox", { name: "Nom du projet" });
  await userEvent.clear(input);
  await userEvent.type(input, "Quartz{Enter}");
  expect(actions.rename).toHaveBeenCalledWith("q", "Quartz");

  // Échap annule le renommage sans atteindre le shell (qui masquerait Quartz).
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  await userEvent.click(within(rows()[1]).getByRole("button", { name: "Actions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Renommer" }));
  await userEvent.keyboard("{Escape}");
  window.removeEventListener("keydown", reached);
  expect(reached).not.toHaveBeenCalled();
  expect(screen.queryByRole("textbox", { name: "Nom du projet" })).toBeNull();
});

test("Ouvrir le dépôt sur GitHub", async () => {
  render(<ProjectsView />);
  await userEvent.click(within(rows()[1]).getByRole("button", { name: "Actions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Ouvrir le dépôt sur GitHub" }));
  expect(openUrl).toHaveBeenCalledWith("https://github.com/flowz5/quartz");
});

test("vue projet : infos, Ouvrir le dossier, Échap revient à la liste sans masquer", async () => {
  useProjects.setState({ view: { kind: "project", id: "q" } });
  render(<ProjectsView />);
  expect(screen.getByRole("heading", { name: "quartz" })).toBeInTheDocument();
  expect(screen.getByText("Projets/quartz")).toBeInTheDocument();
  expect(screen.getByText("L'explorateur et l'éditeur arrivent à l'étape suivante.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ouvrir le dossier" }));
  expect(invoke).toHaveBeenCalledWith("projects_open_dir", { path: "/home/u/dev/quartz" });
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  await userEvent.keyboard("{Escape}");
  window.removeEventListener("keydown", reached);
  expect(useProjects.getState().view).toEqual({ kind: "list" });
  expect(reached).not.toHaveBeenCalled();
  expect(hideOverlay).not.toHaveBeenCalled();
});

test("liste vide", () => {
  useProjects.setState({ projects: [] });
  render(<ProjectsView />);
  expect(screen.getByText("Aucun projet.")).toBeInTheDocument();
});

test("non connecté à Quartz : message et lien vers Comptes", async () => {
  useAuth.setState({ user: null } as never);
  render(<ProjectsView />);
  expect(screen.getByText("Connecte-toi à Quartz pour retrouver tes projets sur toutes tes machines.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ouvrir Paramètres > Comptes" }));
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});
