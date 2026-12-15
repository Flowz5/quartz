import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../app/shell-store";
import { useMachineSettings } from "../settings/machine-store";
import { AddProject } from "./AddProject";
import { useGithub } from "./github-store";
import type { Repo } from "./model";
import { useProjects } from "./projects-store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/path", () => ({ homeDir: vi.fn(() => Promise.resolve("/home/u")) }));
vi.mock("../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});
vi.mock("./github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: true })), githubToken: vi.fn(), githubLost: vi.fn() };
});
vi.mock("./firestore", () => ({}));

const repo = (fullName: string, o: Partial<Repo> = {}): Repo => ({
  fullName: fullName.toLowerCase(),
  displayName: fullName,
  name: fullName.split("/")[1],
  private: false,
  archived: false,
  cloneUrl: `https://github.com/${fullName}.git`,
  htmlUrl: `https://github.com/${fullName}`,
  ...o,
});

const actions = {
  back: vi.fn(),
  confirmAdd: vi.fn(() => Promise.resolve()),
  cloneAndAdd: vi.fn(() => Promise.resolve()),
  addFromFolder: vi.fn(() => Promise.resolve(null)),
};

beforeEach(() => {
  vi.clearAllMocks();
  useGithub.setState({ connected: true });
  useShell.setState({ section: "projects", query: "" });
  useMachineSettings.setState({
    settings: { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: "/home/u", projectPaths: {} },
  });
  useProjects.setState({
    uid: "u1",
    view: { kind: "add" },
    projects: [{ id: "q", name: "quartz", repo: "flowz5/quartz", notesDir: "Projets/quartz" }],
    repos: [
      repo("Flowz5/onyx-hub", { private: true }),
      repo("Flowz5/autre"),
      repo("Flowz5/quartz"),
      repo("Flowz5/topaze", { archived: true }),
    ],
    reposError: null,
    clones: new Map([
      ["flowz5/onyx-hub", ["/home/u/onyx-hub"]],
      ["flowz5/topaze", ["/home/u/topaze", "/home/u/old/topaze"]],
    ]),
    busy: {},
    error: null,
    ...actions,
  });
});

const row = (name: string) => screen.getByText(name).closest("li")!;

test("statuts : cloné, non cloné, déjà dans la liste, plusieurs clones", async () => {
  render(<AddProject />);
  expect(within(row("Flowz5/onyx-hub")).getByText("privé")).toBeInTheDocument();
  expect(await within(row("Flowz5/onyx-hub")).findByText("cloné : ~/onyx-hub")).toBeInTheDocument();
  expect(within(row("Flowz5/onyx-hub")).getByRole("button", { name: "Ajouter" })).toBeInTheDocument();
  expect(within(row("Flowz5/autre")).getByRole("button", { name: "Cloner et ajouter" })).toBeInTheDocument();
  expect(within(row("Flowz5/quartz")).getByText("déjà dans la liste")).toBeInTheDocument();
  expect(within(row("Flowz5/topaze")).getByText("plusieurs clones trouvés")).toBeInTheDocument();
  expect(within(row("Flowz5/topaze")).getByRole("button", { name: "~/old/topaze" })).toBeInTheDocument();
});

test("filtre par sous-chaîne, sans casse, focalisé à l'ouverture", async () => {
  render(<AddProject />);
  const filter = screen.getByRole("searchbox", { name: "Filtrer les dépôts" });
  expect(filter).toHaveFocus();
  await userEvent.type(filter, "ONYX");
  expect(screen.getByText("Flowz5/onyx-hub")).toBeInTheDocument();
  expect(screen.queryByText("Flowz5/autre")).toBeNull();
});

test("Ajouter : confirmation préremplie puis confirmAdd", async () => {
  render(<AddProject />);
  await userEvent.click(within(row("Flowz5/onyx-hub")).getByRole("button", { name: "Ajouter" }));
  expect(screen.getByRole("textbox", { name: "Nom" })).toHaveValue("onyx-hub");
  expect(screen.getByRole("textbox", { name: "Dossier de notes" })).toHaveValue("Projets/onyx-hub");
  await userEvent.click(screen.getByRole("button", { name: "Confirmer l'ajout" }));
  expect(actions.confirmAdd).toHaveBeenCalledWith({
    path: "/home/u/onyx-hub",
    repo: "flowz5/onyx-hub",
    name: "onyx-hub",
    notesDir: "Projets/onyx-hub",
  });
});

test("renommer avant l'ajout met à jour le dossier de notes par défaut", async () => {
  render(<AddProject />);
  await userEvent.click(within(row("Flowz5/autre")).getByRole("button", { name: "Cloner et ajouter" }));
  const name = screen.getByRole("textbox", { name: "Nom" });
  await userEvent.clear(name);
  await userEvent.type(name, "Autre");
  expect(screen.getByRole("textbox", { name: "Dossier de notes" })).toHaveValue("Projets/Autre");
  await userEvent.click(screen.getByRole("button", { name: "Confirmer l'ajout" }));
  expect(actions.cloneAndAdd).toHaveBeenCalledWith(expect.objectContaining({ fullName: "flowz5/autre" }), "Autre", "Projets/Autre");
});

test("clonage en cours", () => {
  useProjects.setState({ busy: { "flowz5/autre": "clone" } });
  render(<AddProject />);
  expect(within(row("Flowz5/autre")).getByText("Clonage…")).toBeInTheDocument();
});

test("parcours pas fini : pas d'action proposée", () => {
  useProjects.setState({ clones: null });
  render(<AddProject />);
  expect(within(row("Flowz5/autre")).queryByRole("button", { name: "Cloner et ajouter" })).toBeNull();
});

test("GitHub non connecté : seul Choisir un dossier reste", async () => {
  useGithub.setState({ connected: false });
  useProjects.setState({ repos: null });
  render(<AddProject />);
  expect(screen.getByText("Connecte GitHub pour voir tes dépôts")).toBeInTheDocument();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getByRole("button", { name: "Choisir un dossier…" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Connecter GitHub" }));
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});

test("jeton refusé : même message", () => {
  useProjects.setState({ reposError: "reconnect" });
  render(<AddProject />);
  expect(screen.getByText("Connecte GitHub pour voir tes dépôts")).toBeInTheDocument();
});

test("Choisir un dossier : confirmation avec le dossier choisi", async () => {
  actions.addFromFolder.mockResolvedValueOnce({ path: "/home/u/memoire", repo: null, name: "memoire" } as never);
  render(<AddProject />);
  await userEvent.click(screen.getByRole("button", { name: "Choisir un dossier…" }));
  expect(await screen.findByRole("textbox", { name: "Nom" })).toHaveValue("memoire");
  await userEvent.click(screen.getByRole("button", { name: "Confirmer l'ajout" }));
  expect(actions.confirmAdd).toHaveBeenCalledWith({ path: "/home/u/memoire", repo: null, name: "memoire", notesDir: "Projets/memoire" });
});

test("Échap dans le filtre : retour à la liste sans atteindre le shell", async () => {
  render(<AddProject />);
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  await userEvent.type(screen.getByRole("searchbox", { name: "Filtrer les dépôts" }), "x{Escape}");
  window.removeEventListener("keydown", reached);
  expect(actions.back).toHaveBeenCalled();
  expect(reached).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
});

test("Échap pendant la confirmation ferme seulement la confirmation", async () => {
  render(<AddProject />);
  await userEvent.click(within(row("Flowz5/onyx-hub")).getByRole("button", { name: "Ajouter" }));
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("textbox", { name: "Nom" })).toBeNull();
  expect(actions.back).not.toHaveBeenCalled();
  act(() => {});
});
