import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import { useMachineSettings } from "../../settings/machine-store";
import { AddProject } from "../AddProject";
import { useGithub } from "../github-store";
import { useProjects } from "../projects-store";
import { CreateProject } from "./CreateProject";
import { useCreate } from "./create-store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("@tauri-apps/api/path", () => ({ homeDir: vi.fn(() => Promise.resolve("/home/u")) }));
vi.mock("../firestore", () => ({}));
vi.mock("../github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: true, login: "flowz5" })), githubToken: vi.fn(), githubLost: vi.fn() };
});
vi.mock("../../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});

const INITIAL = useCreate.getState();
const start = vi.fn(() => Promise.resolve());
const retry = vi.fn(() => Promise.resolve());
const close = vi.fn(() => useCreate.setState({ form: null }));
const open = vi.fn();
const back = vi.fn();
const FORM = { name: "mon-outil", description: "", private: true, template: "node" as const, notesDir: "Projets/mon-outil" };

beforeEach(() => {
  vi.clearAllMocks();
  useCreate.setState({ ...INITIAL, start, retry, close }, true);
  useGithub.setState({ connected: true, login: "flowz5" });
  useMachineSettings.setState({
    settings: { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: "/home/u/dev", projectPaths: {} },
  });
  useProjects.setState({ view: { kind: "create" }, open, back });
});

test("formulaire : valeurs par défaut et aperçu", async () => {
  render(<CreateProject />);
  expect(screen.getByRole("radio", { name: "Privé" })).toBeChecked();
  expect(screen.getByRole("combobox", { name: ".gitignore" })).toHaveValue("node");
  await userEvent.type(screen.getByRole("textbox", { name: "Nom" }), "mon-outil");
  expect(screen.getByText("~/dev/mon-outil · github.com/flowz5/mon-outil")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Dossier de notes" })).toHaveValue("Projets/mon-outil");
});

test("nom invalide : message et Créer désactivé", async () => {
  render(<CreateProject />);
  expect(screen.getByRole("button", { name: "Créer" })).toBeDisabled();
  await userEvent.type(screen.getByRole("textbox", { name: "Nom" }), "mon outil");
  expect(screen.getByText("Lettres, chiffres, - _ . seulement")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Créer" })).toBeDisabled();
});

test("dossier de notes : suit le nom, puis plus après modification", async () => {
  render(<CreateProject />);
  const notes = screen.getByRole("textbox", { name: "Dossier de notes" });
  await userEvent.type(screen.getByRole("textbox", { name: "Nom" }), "a");
  await userEvent.clear(notes);
  await userEvent.type(notes, "Notes/a");
  await userEvent.type(screen.getByRole("textbox", { name: "Nom" }), "b");
  expect(notes).toHaveValue("Notes/a");
});

test("Créer : formulaire complet envoyé ; Ctrl+Entrée aussi", async () => {
  render(<CreateProject />);
  await userEvent.type(screen.getByRole("textbox", { name: "Nom" }), "mon-outil");
  await userEvent.type(screen.getByRole("textbox", { name: "Description" }), "Un outil");
  await userEvent.click(screen.getByRole("radio", { name: "Public" }));
  await userEvent.selectOptions(screen.getByRole("combobox", { name: ".gitignore" }), "rust");
  await userEvent.click(screen.getByRole("button", { name: "Créer" }));
  expect(start).toHaveBeenCalledWith({ name: "mon-outil", description: "Un outil", private: false, template: "rust", notesDir: "Projets/mon-outil" });
  fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
  expect(start).toHaveBeenCalledTimes(2);
});

test("refus avant de commencer affiché", () => {
  useCreate.setState({ formError: "Ce dossier existe déjà" });
  render(<CreateProject />);
  expect(screen.getByRole("alert")).toHaveTextContent("Ce dossier existe déjà");
});

test("étapes : états, échec, Réessayer et Fermer", async () => {
  useCreate.setState({
    form: FORM,
    steps: { dir: "done", git: "done", github: "done", push: "failed", notes: "pending", list: "pending" },
    error: "Authentication failed",
  });
  render(<CreateProject />);
  expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual([
    "Dossier : faite",
    "Dépôt Git local : faite",
    "Dépôt GitHub : faite",
    "Branches main et develop : échouée",
    "Dossier de notes : en attente",
    "Ajout à la liste : en attente",
  ]);
  expect(screen.getByText("Authentication failed")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  expect(retry).toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
  expect(close).toHaveBeenCalled();
  expect(back).toHaveBeenCalled();
});

test("étape en cours et étape ignorée", () => {
  useCreate.setState({ form: FORM, steps: { dir: "running", git: "pending", github: "pending", push: "pending", notes: "skipped", list: "pending" } });
  render(<CreateProject />);
  expect(screen.getByLabelText("Dossier : en cours")).toBeInTheDocument();
  expect(screen.getByLabelText("Dossier de notes : ignorée")).toHaveTextContent("ignorée : vault non configurée");
  expect(screen.queryByRole("button", { name: "Fermer" })).toBeNull();
});

test("fin : Ouvrir le projet", async () => {
  useCreate.setState({
    form: FORM,
    steps: { dir: "done", git: "done", github: "done", push: "done", notes: "done", list: "done" },
    projectId: "id1",
  });
  render(<CreateProject />);
  expect(screen.getByText("Projet créé")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ouvrir le projet" }));
  expect(close).toHaveBeenCalled();
  expect(open).toHaveBeenCalledWith("id1");
});

test("GitHub non connecté : Connecter GitHub", async () => {
  useGithub.setState({ connected: false });
  render(<CreateProject />);
  await userEvent.click(screen.getByRole("button", { name: "Connecter GitHub" }));
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});

test("Échap sur le formulaire : retour", () => {
  render(<CreateProject />);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(back).toHaveBeenCalled();
});

test("Ajouter un projet : bouton Créer un projet", async () => {
  const openCreate = vi.fn();
  useProjects.setState({ view: { kind: "add" }, openCreate, repos: [], reposError: null });
  render(<AddProject />);
  await userEvent.click(screen.getByRole("button", { name: "Créer un projet" }));
  expect(openCreate).toHaveBeenCalled();
});
