import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, test, vi } from "vitest";
import * as notesApi from "../../notes/api";
import { useMachineSettings } from "../../settings/machine-store";
import * as gh from "../github";
import { githubLost, useGithub } from "../github-store";
import { useProjects } from "../projects-store";
import { useCreate, type CreateForm } from "./create-store";
import { gitignoreFor } from "./model";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../github", () => ({ getRepo: vi.fn(), createRepo: vi.fn(), fetchRepos: vi.fn(() => Promise.resolve([])) }));
vi.mock("../github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: true, login: "Flowz5" })), githubToken: vi.fn(() => Promise.resolve("t")), githubLost: vi.fn() };
});
vi.mock("../../notes/api", () => ({ createDir: vi.fn(() => Promise.resolve()) }));
vi.mock("../firestore", () => ({}));
vi.mock("../../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});

const form = (o: Partial<CreateForm> = {}): CreateForm => ({
  name: "mon-outil",
  description: "Un outil",
  private: true,
  template: "rust",
  notesDir: "Projets/mon-outil",
  ...o,
});
const REPO = { fullName: "Flowz5/mon-outil", cloneUrl: "https://github.com/Flowz5/mon-outil.git" };
const INITIAL = useCreate.getState();
const register = vi.fn(() => Promise.resolve("id1"));
let failures: Record<string, string> = {};

beforeEach(() => {
  vi.clearAllMocks();
  failures = {};
  useCreate.setState(INITIAL, true);
  useGithub.setState({ connected: true, login: "Flowz5" });
  useMachineSettings.setState({
    settings: { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: "/home/u", projectPaths: {} },
  });
  useProjects.setState({ projects: [], register, view: { kind: "add" } });
  vi.mocked(invoke).mockImplementation(async (cmd: string) => {
    if (failures[cmd]) throw failures[cmd];
    if (cmd === "projects_check") return [false];
    return undefined;
  });
  vi.mocked(gh.getRepo).mockResolvedValue(null);
  vi.mocked(gh.createRepo).mockResolvedValue(REPO);
});

const calls = (cmd: string) => vi.mocked(invoke).mock.calls.filter((c) => c[0] === cmd);
const states = () => Object.values(useCreate.getState().steps);

test("chemin heureux : six étapes dans l'ordre", async () => {
  await useCreate.getState().start(form());
  expect(states()).toEqual(["done", "done", "done", "done", "done", "done"]);
  expect(invoke).toHaveBeenCalledWith("create_dir", { path: "/home/u/mon-outil" });
  expect(invoke).toHaveBeenCalledWith("create_init", { path: "/home/u/mon-outil", readme: "# mon-outil\n\nUn outil\n", gitignore: gitignoreFor("rust") });
  expect(gh.createRepo).toHaveBeenCalledWith("t", { name: "mon-outil", description: "Un outil", private: true });
  expect(invoke).toHaveBeenCalledWith("create_origin", { path: "/home/u/mon-outil", url: REPO.cloneUrl });
  expect(invoke).toHaveBeenCalledWith("create_push", { path: "/home/u/mon-outil" });
  expect(notesApi.createDir).toHaveBeenCalledWith("Projets/mon-outil");
  expect(register).toHaveBeenCalledWith({ path: "/home/u/mon-outil", repo: "flowz5/mon-outil", name: "mon-outil", notesDir: "Projets/mon-outil" });
  expect(useCreate.getState()).toMatchObject({ projectId: "id1", error: null });
});

test.each([
  ["nom invalide", () => {}, form({ name: "mon outil" }), "Lettres, chiffres, - _ . seulement"],
  ["GitHub non connecté", () => useGithub.setState({ connected: false }), form(), "Connecter GitHub"],
  [
    "dossier de projets absent",
    () => useMachineSettings.setState({ settings: { ...useMachineSettings.getState().settings!, projectsDir: null } }),
    form(),
    "Choisir le dossier de projets",
  ],
  ["dossier existant", () => vi.mocked(invoke).mockImplementation(async (c: string) => (c === "projects_check" ? [true] : undefined)), form(), "Ce dossier existe déjà"],
  ["dépôt existant", () => vi.mocked(gh.getRepo).mockResolvedValue(REPO), form(), "Ce dépôt existe déjà sur GitHub"],
  [
    "déjà dans la liste",
    () => useProjects.setState({ projects: [{ id: "p", name: "x", repo: "flowz5/mon-outil", notesDir: "x" }] }),
    form(),
    "Ce projet est déjà dans la liste",
  ],
])("vérifications : %s", async (_, arrange, f, message) => {
  arrange();
  await useCreate.getState().start(f);
  expect(useCreate.getState().formError).toBe(message);
  expect(calls("create_dir")).toHaveLength(0);
  expect(gh.createRepo).not.toHaveBeenCalled();
  expect(states().every((s) => s === "pending")).toBe(true);
});

test("échec à l'envoi puis Réessayer : seules les étapes restantes", async () => {
  failures.create_push = "Authentication failed";
  await useCreate.getState().start(form());
  expect(useCreate.getState().steps).toMatchObject({ dir: "done", git: "done", github: "done", push: "failed", notes: "pending", list: "pending" });
  expect(useCreate.getState().error).toBe("Authentication failed");
  delete failures.create_push;
  await useCreate.getState().retry();
  expect(states()).toEqual(["done", "done", "done", "done", "done", "done"]);
  expect(calls("create_dir")).toHaveLength(1);
  expect(calls("create_init")).toHaveLength(1);
  expect(gh.createRepo).toHaveBeenCalledTimes(1);
  expect(calls("create_push")).toHaveLength(2);
  expect(useCreate.getState().error).toBeNull();
});

test("reprise à l'étape GitHub : dépôt déjà créé réutilisé", async () => {
  failures.create_origin = "boum";
  await useCreate.getState().start(form());
  expect(useCreate.getState().steps.github).toBe("failed");
  delete failures.create_origin;
  vi.mocked(gh.getRepo).mockResolvedValue(REPO);
  await useCreate.getState().retry();
  expect(gh.createRepo).toHaveBeenCalledTimes(1);
  expect(calls("create_origin").slice(-1)[0][1]).toEqual({ path: "/home/u/mon-outil", url: REPO.cloneUrl });
  expect(useCreate.getState().steps.list).toBe("done");
});

test("jeton refusé à la création du dépôt : Reconnecter GitHub", async () => {
  vi.mocked(gh.createRepo).mockRejectedValueOnce({ code: "reconnect", message: "Accès GitHub perdu" });
  await useCreate.getState().start(form());
  expect(githubLost).toHaveBeenCalled();
  expect(useCreate.getState()).toMatchObject({ error: "Accès GitHub perdu", steps: { github: "failed" } });
});

test("vault non configurée : notes ignorées", async () => {
  useMachineSettings.setState({ settings: { ...useMachineSettings.getState().settings!, vaultPath: null } });
  await useCreate.getState().start(form());
  expect(useCreate.getState().steps).toMatchObject({ notes: "skipped", list: "done" });
  expect(notesApi.createDir).not.toHaveBeenCalled();
});

test("dossier de notes déjà présent : pas une erreur", async () => {
  vi.mocked(notesApi.createDir).mockRejectedValueOnce({ code: "already-exists", message: "Un dossier porte déjà ce nom" });
  await useCreate.getState().start(form());
  expect(useCreate.getState().steps.notes).toBe("done");
});

test("close : refusé pendant une étape, efface tout ensuite", async () => {
  useCreate.setState({ form: form(), steps: { ...INITIAL.steps, dir: "running" } });
  useCreate.getState().close();
  expect(useCreate.getState().form).not.toBeNull();
  useCreate.setState({ steps: INITIAL.steps });
  await useCreate.getState().start(form());
  useCreate.getState().close();
  expect(useCreate.getState()).toMatchObject({ form: null, projectId: null });
});

test("Ajouter un projet pendant une création affichée : écran de création", async () => {
  useCreate.setState({ form: form() });
  await useProjects.getState().openAdd();
  expect(useProjects.getState().view).toEqual({ kind: "create" });
  useCreate.setState({ form: null });
  useProjects.getState().openCreate();
  expect(useProjects.getState().view).toEqual({ kind: "create" });
});
