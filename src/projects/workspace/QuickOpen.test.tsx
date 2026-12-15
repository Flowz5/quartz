import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useMachineSettings } from "../../settings/machine-store";
import { ProjectPage } from "../ProjectPage";
import { useProjects } from "../projects-store";
import { useWorkspace } from "./workspace-store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("@tauri-apps/api/path", () => ({ homeDir: vi.fn(() => Promise.resolve("/home/u")) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../files-api", () => ({}));
vi.mock("../firestore", () => ({}));
vi.mock("../github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: false })), githubToken: vi.fn(), githubLost: vi.fn() };
});
vi.mock("../git-store", async () => {
  const { create } = await import("zustand");
  return { useGit: create(() => ({ info: undefined, load: vi.fn(() => Promise.resolve()) })) };
});
vi.mock("../../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});

const FILES = ["src/projects/model.ts", "src/notes/model.ts", "docs/plan.md", "README.md"];
const actions = { openFile: vi.fn(() => Promise.resolve()), indexFiles: vi.fn(() => Promise.resolve()), load: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  useMachineSettings.setState({
    settings: { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: "/home/u", projectPaths: { q: "/home/u/quartz" } },
  });
  useProjects.setState({
    projects: [{ id: "q", name: "quartz", repo: null, notesDir: "Projets/quartz" }],
    existing: new Set(["/home/u/quartz"]),
    view: { kind: "project", id: "q" },
  });
  useWorkspace.setState({
    projectId: "q",
    tabs: [],
    active: null,
    dirs: { "": [] },
    expanded: [],
    index: { files: FILES, truncated: false },
    indexing: false,
    recent: ["README.md", "docs/plan.md"],
    closing: null,
    ...actions,
  });
});

const open = () => fireEvent.keyDown(document.body, { key: "p", ctrlKey: true });
const options = () => screen.queryAllByRole("option").map((o) => o.getAttribute("aria-label"));

test("Ctrl+P ouvre le champ, lance l'indexation, montre les récents", () => {
  render(<ProjectPage id="q" />);
  open();
  expect(screen.getByRole("combobox", { name: "Ouvrir un fichier…" })).toHaveFocus();
  expect(actions.indexFiles).toHaveBeenCalled();
  expect(options()).toEqual(["README.md", "docs/plan.md"]);
});

test("recherche floue, flèche bas et Entrée", async () => {
  render(<ProjectPage id="q" />);
  open();
  await userEvent.type(screen.getByRole("combobox"), "model");
  expect(options()).toEqual(["src/notes/model.ts", "src/projects/model.ts"]);
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(actions.openFile).toHaveBeenCalledWith("src/projects/model.ts");
  expect(screen.queryByRole("combobox")).toBeNull();
});

test("Échap ferme seulement Ctrl+P", () => {
  render(<ProjectPage id="q" />);
  open();
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
  window.removeEventListener("keydown", reached);
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(useProjects.getState().view).toEqual({ kind: "project", id: "q" });
  expect(reached).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
});

test("indexation en cours puis liste partielle", () => {
  useWorkspace.setState({ index: null, indexing: true });
  render(<ProjectPage id="q" />);
  open();
  expect(screen.getByText("Indexation…")).toBeInTheDocument();
  act(() => useWorkspace.setState({ index: { files: FILES, truncated: true }, indexing: false }));
  expect(screen.getByText("Projet trop gros : liste partielle")).toBeInTheDocument();
});

test("Échap avec le focus hors du champ : ferme Ctrl+P, reste sur le projet", () => {
  render(<ProjectPage id="q" />);
  open();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(useProjects.getState().view).toEqual({ kind: "project", id: "q" });
});
