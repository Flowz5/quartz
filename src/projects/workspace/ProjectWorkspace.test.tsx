import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorView } from "@codemirror/view";
import { beforeEach, expect, test, vi } from "vitest";
import { useMachineSettings } from "../../settings/machine-store";
import * as api from "../files-api";
import { ProjectPage } from "../ProjectPage";
import { useProjects } from "../projects-store";
import { useWorkspace, type Tab } from "./workspace-store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("@tauri-apps/api/path", () => ({ homeDir: vi.fn(() => Promise.resolve("/home/u")) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../files-api", () => ({ openExternally: vi.fn(() => Promise.resolve()) }));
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

const file = (text: string) => ({ text, hash: `h-${text}`, crlf: false, bom: false });
const ready = (path: string, text = "x", o: Partial<Tab> = {}): Tab => ({
  path,
  file: file(text),
  draft: null,
  state: "ready",
  message: null,
  saved: false,
  ...o,
});

const actions = {
  load: vi.fn(() => Promise.resolve()),
  toggleDir: vi.fn(() => Promise.resolve()),
  openFile: vi.fn(() => Promise.resolve()),
  activate: vi.fn((path: string | null) => {
    useWorkspace.setState({ active: path });
    return Promise.resolve();
  }),
  edit: vi.fn(),
  save: vi.fn(() => Promise.resolve()),
  close: vi.fn(),
  keepDisk: vi.fn(() => Promise.resolve()),
  keepMine: vi.fn(() => Promise.resolve()),
};

beforeEach(() => {
  vi.clearAllMocks();
  useMachineSettings.setState({
    settings: { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: "/home/u", projectPaths: { q: "/home/u/quartz" } },
  });
  useProjects.setState({
    projects: [{ id: "q", name: "quartz", repo: "flowz5/quartz", notesDir: "Projets/quartz" }],
    existing: new Set(["/home/u/quartz"]),
    view: { kind: "project", id: "q" },
  });
  useWorkspace.setState({
    projectId: "q",
    tabs: [],
    active: null,
    expanded: ["src"],
    dirs: {
      "": [
        { name: "src", path: "src", dir: true },
        { name: "docs", path: "docs", dir: true },
        { name: "package.json", path: "package.json", dir: false },
      ],
      src: [{ name: "App.tsx", path: "src/App.tsx", dir: false }],
      docs: "error",
    },
    closing: null,
    ...actions,
  });
});

test("explorateur : dossiers dépliés, clic dossier et fichier, dossier illisible", async () => {
  useWorkspace.setState({ expanded: ["src", "docs"] });
  render(<ProjectPage id="q" />);
  // Sans état Git : libellés de la 6b.
  const tree = screen.getByRole("tree", { name: "Explorateur" });
  expect(within(tree).getAllByRole("treeitem").map((i) => i.getAttribute("aria-label"))).toEqual([
    "src",
    "App.tsx",
    "docs",
    "package.json",
  ]);
  expect(within(tree).getByText("illisible")).toBeInTheDocument();
  await userEvent.click(within(tree).getByRole("treeitem", { name: "src" }));
  expect(actions.toggleDir).toHaveBeenCalledWith("src");
  await userEvent.click(within(tree).getByRole("treeitem", { name: "App.tsx" }));
  expect(actions.openFile).toHaveBeenCalledWith("src/App.tsx");
});

test("onglets : Aperçu d'abord, noms ambigus, point si modifié", () => {
  useWorkspace.setState({
    tabs: [ready("src/index.ts"), ready("lib/index.ts", "x", { draft: "y" }), ready("src/App.tsx")],
    active: "src/App.tsx",
  });
  render(<ProjectPage id="q" />);
  expect(screen.getAllByRole("tab").map((t) => t.getAttribute("aria-label"))).toEqual([
    "Aperçu",
    "Notes",
    "src/index.ts",
    "lib/index.ts, modifié",
    "App.tsx",
  ]);
});

test("Aperçu : informations du projet", async () => {
  render(<ProjectPage id="q" />);
  expect(screen.getByText("Projets/quartz")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "Aperçu" }));
  expect(actions.activate).toHaveBeenCalledWith(null);
});

test("fermer un onglet modifié : confirmation puis Fermer", async () => {
  useWorkspace.setState({ tabs: [ready("a.ts", "x", { draft: "y" })], active: "a.ts", requestClose: (p: string) => useWorkspace.setState({ closing: p }) } as never);
  render(<ProjectPage id="q" />);
  await userEvent.click(screen.getByRole("button", { name: "Fermer a.ts" }));
  expect(screen.getByText("Fermer sans enregistrer ?")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
  expect(actions.close).toHaveBeenCalledWith("a.ts");
});

test("fichier binaire : ouvrir avec l'application du système", async () => {
  useWorkspace.setState({ tabs: [{ ...ready("logo.png"), file: null, state: "binary" }], active: "logo.png" });
  render(<ProjectPage id="q" />);
  expect(screen.getByText("Fichier binaire ou trop gros pour l'éditeur")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ouvrir avec l'application du système" }));
  expect(api.openExternally).toHaveBeenCalledWith("q", "logo.png");
});

test("conflit et fichier supprimé : bandeaux", async () => {
  useWorkspace.setState({ tabs: [ready("a.ts", "x", { draft: "y", state: "conflict" })], active: "a.ts" });
  const { unmount } = render(<ProjectPage id="q" />);
  expect(screen.getByText("Ce fichier a été modifié ailleurs.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Garder la version du disque" }));
  expect(actions.keepDisk).toHaveBeenCalledWith("a.ts");
  await userEvent.click(screen.getByRole("button", { name: "Garder la mienne" }));
  expect(actions.keepMine).toHaveBeenCalledWith("a.ts");
  unmount();

  useWorkspace.setState({ tabs: [ready("a.ts", "x", { draft: "y", state: "deleted" })] });
  render(<ProjectPage id="q" />);
  expect(screen.getByText("Ce fichier a été supprimé ailleurs.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Recréer" }));
  expect(actions.keepMine).toHaveBeenLastCalledWith("a.ts");
});

test("pied : chemin, langage et état", () => {
  useWorkspace.setState({ tabs: [ready("src/App.tsx", "x", { draft: "y" })], active: "src/App.tsx" });
  render(<ProjectPage id="q" />);
  expect(screen.getByText("src/App.tsx · TypeScript (JSX)")).toBeInTheDocument();
  expect(screen.getByText("Modifié")).toBeInTheDocument();
});

test("Échap dans la recherche de l'éditeur : ferme la recherche, reste sur le projet", async () => {
  useWorkspace.setState({ tabs: [ready("a.ts", "const a = 1;")], active: "a.ts" });
  render(<ProjectPage id="q" />);
  const content = document.querySelector(".cm-content") as HTMLElement;
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  act(() => EditorView.findFromDOM(content)!.focus());
  fireEvent.keyDown(content, { key: "f", ctrlKey: true });
  const field = await waitFor(() => document.querySelector(".cm-search input") as HTMLInputElement);
  expect(field).not.toBeNull();
  fireEvent.keyDown(field, { key: "Escape" });
  window.removeEventListener("keydown", reached);
  expect(document.querySelector(".cm-search")).toBeNull();
  expect(useProjects.getState().view).toEqual({ kind: "project", id: "q" });
  expect(reached).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
});

test("Échap dans l'éditeur sans panneau : retour à la liste sans atteindre le shell", () => {
  useWorkspace.setState({ tabs: [ready("a.ts", "const a = 1;")], active: "a.ts" });
  render(<ProjectPage id="q" />);
  const content = document.querySelector(".cm-content") as HTMLElement;
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  fireEvent.keyDown(content, { key: "Escape" });
  window.removeEventListener("keydown", reached);
  expect(useProjects.getState().view).toEqual({ kind: "list" });
  expect(reached).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
});

test("Échap pendant la confirmation de fermeture : annule seulement", () => {
  const cancelClose = vi.fn(() => useWorkspace.setState({ closing: null }));
  useWorkspace.setState({ tabs: [ready("a.ts", "x", { draft: "y" })], active: "a.ts", closing: "a.ts", cancelClose });
  render(<ProjectPage id="q" />);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(cancelClose).toHaveBeenCalled();
  expect(useProjects.getState().view).toEqual({ kind: "project", id: "q" });
});

test("projet ouvert : chargement de l'espace de travail s'il change", () => {
  useWorkspace.setState({ projectId: "autre" });
  render(<ProjectPage id="q" />);
  expect(actions.load).toHaveBeenCalledWith("q");
});

test("onglet Notes : showNotes, puis liste des notes du projet", async () => {
  const showNotes = vi.fn(() => useWorkspace.setState({ active: null, fixed: "notes" }));
  useWorkspace.setState({ showNotes, fixed: "overview" });
  render(<ProjectPage id="q" />);
  await userEvent.click(screen.getByRole("tab", { name: "Notes" }));
  expect(showNotes).toHaveBeenCalled();
  expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("button", { name: "Nouvelle note" })).toBeInTheDocument();
});

test("dossier introuvable : Aperçu et Notes quand même", async () => {
  useProjects.setState({ existing: new Set() });
  render(<ProjectPage id="q" />);
  expect(screen.getAllByRole("tab").map((t) => t.getAttribute("aria-label"))).toEqual(["Aperçu", "Notes"]);
  await userEvent.click(screen.getByRole("tab", { name: "Notes" }));
  expect(screen.getByRole("button", { name: "Nouvelle note" })).toBeInTheDocument();
});

test("explorateur : état Git des fichiers et dossiers", async () => {
  const { useGit } = await import("../git-store");
  useGit.setState({
    projectId: "q",
    info: { branch: "main", head: "a", upstream: null, ahead: 0, behind: 0, branches: [], commits: [], changes: { "src/App.tsx": "modified", "package.json": "untracked" } },
  } as never);
  useWorkspace.setState({ expanded: ["src"] });
  render(<ProjectPage id="q" />);
  const tree = screen.getByRole("tree", { name: "Explorateur" });
  expect(within(tree).getAllByRole("treeitem").map((i) => i.getAttribute("aria-label"))).toEqual([
    "src, contient des modifications",
    "App.tsx, modifié",
    "docs",
    "package.json, non suivi",
  ]);
  expect(within(tree).getByText("M")).toBeInTheDocument();
  expect(within(tree).getByText("U")).toBeInTheDocument();
  useGit.setState({ projectId: "autre" } as never);
});
