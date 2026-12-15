import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, test, vi } from "vitest";
import * as settingsApi from "../settings/api";
import { useMachineSettings } from "../settings/machine-store";
import * as fs from "./firestore";
import * as gh from "./github";
import type { Project, Repo } from "./model";
import { useProjects } from "./projects-store";
import { useGit } from "./git-store";
import { useWorkspace } from "./workspace/workspace-store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./firestore", () => ({
  subscribeProjects: vi.fn(() => () => {}),
  createProject: vi.fn(() => Promise.resolve("nouveau")),
  renameProject: vi.fn(() => Promise.resolve()),
  deleteProject: vi.fn(() => Promise.resolve()),
}));
vi.mock("./github", () => ({ fetchRepos: vi.fn(), getToken: vi.fn(() => Promise.resolve("t")) }));
vi.mock("../settings/api", async (orig) => ({
  ...(await orig<typeof import("../settings/api")>()),
  setProjectPath: vi.fn(),
  setPaths: vi.fn(),
  pickFolder: vi.fn(),
  getMachineSettings: vi.fn(),
}));

const SETTINGS: settingsApi.MachineSettings = {
  shortcut: null,
  autostart: true,
  hideOnBlur: true,
  vaultPath: "/v",
  projectsDir: "/home/u",
  projectPaths: {},
};
const INITIAL = useProjects.getState();
const p = (id: string, repo: string | null): Project => ({ id, name: id, repo, notesDir: `Projets/${id}` });
const repo = (fullName: string): Repo => ({
  fullName,
  displayName: fullName,
  name: fullName.split("/")[1],
  private: false,
  archived: false,
  cloneUrl: `https://github.com/${fullName}.git`,
  htmlUrl: `https://github.com/${fullName}`,
});

/** Réponses simulées des commandes Rust. */
function rust(handlers: Record<string, (args: never) => unknown>) {
  vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
    const h = handlers[cmd];
    if (!h) throw new Error(`commande inattendue : ${cmd}`);
    return h(args as never);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useProjects.setState(INITIAL, true);
  useMachineSettings.setState({ settings: SETTINGS });
  useProjects.setState({ uid: "u1" });
  vi.mocked(settingsApi.setProjectPath).mockImplementation(async (id, path) => {
    const cur = useMachineSettings.getState().settings!;
    const projectPaths = { ...cur.projectPaths };
    if (path) projectPaths[id] = path;
    else delete projectPaths[id];
    return { ...cur, projectPaths };
  });
});

test("resolve attribue le clone unique trouvé dans le dossier de projets", async () => {
  useProjects.setState({ projects: [p("q", "f/q")] });
  rust({
    projects_check: () => [],
    projects_scan: () => [{ path: "/home/u/q", remote: "https://github.com/f/q.git" }],
  });
  await useProjects.getState().resolve();
  expect(settingsApi.setProjectPath).toHaveBeenCalledWith("q", "/home/u/q");
  expect(useMachineSettings.getState().settings!.projectPaths).toEqual({ q: "/home/u/q" });
  expect(useProjects.getState().existing.has("/home/u/q")).toBe(true);
});

test("resolve : deux clones du même dépôt, rien n'est attribué", async () => {
  useProjects.setState({ projects: [p("q", "f/q")] });
  rust({
    projects_check: () => [],
    projects_scan: () => [
      { path: "/home/u/q", remote: "https://github.com/f/q" },
      { path: "/home/u/old/q", remote: "git@github.com:f/q.git" },
    ],
  });
  await useProjects.getState().resolve();
  expect(settingsApi.setProjectPath).not.toHaveBeenCalled();
});

test("resolve : chemins tous valides, pas de parcours", async () => {
  useMachineSettings.setState({ settings: { ...SETTINGS, projectPaths: { q: "/x/q" } } });
  useProjects.setState({ projects: [p("q", "f/q")] });
  rust({ projects_check: () => [true] });
  await useProjects.getState().resolve();
  expect(invoke).not.toHaveBeenCalledWith("projects_scan", expect.anything());
  expect(useProjects.getState().existing.has("/x/q")).toBe(true);
});

test("remove : document et chemin local effacés, aucun fichier touché", async () => {
  useMachineSettings.setState({ settings: { ...SETTINGS, projectPaths: { q: "/x/q" } } });
  useProjects.setState({ projects: [p("q", "f/q")] });
  rust({});
  const forget = vi.fn();
  const reset = vi.fn();
  useWorkspace.setState({ forget });
  useGit.setState({ projectId: "q", reset });
  await useProjects.getState().remove("q");
  expect(forget).toHaveBeenCalledWith("q");
  expect(reset).toHaveBeenCalled();
  expect(fs.deleteProject).toHaveBeenCalledWith("u1", "q");
  expect(settingsApi.setProjectPath).toHaveBeenCalledWith("q", null);
  expect(invoke).not.toHaveBeenCalled();
});

test("cloneAndAdd : clone dans le dossier de projets puis crée le projet", async () => {
  rust({ projects_clone: () => undefined });
  await useProjects.getState().cloneAndAdd(repo("f/onyx"), "onyx", "Projets/onyx");
  expect(invoke).toHaveBeenCalledWith("projects_clone", { url: "https://github.com/f/onyx.git", dest: "/home/u/onyx" });
  expect(fs.createProject).toHaveBeenCalledWith("u1", { name: "onyx", repo: "f/onyx", notesDir: "Projets/onyx" });
  expect(settingsApi.setProjectPath).toHaveBeenCalledWith("nouveau", "/home/u/onyx");
  expect(useProjects.getState().busy).toEqual({});
});

test("cloneAndAdd : échec du clonage, rien n'est créé", async () => {
  rust({
    projects_clone: () => {
      throw "fatal: repository not found";
    },
  });
  await useProjects.getState().cloneAndAdd(repo("f/onyx"), "onyx", "Projets/onyx");
  expect(fs.createProject).not.toHaveBeenCalled();
  expect(useProjects.getState().error).toBe("fatal: repository not found");
  expect(useProjects.getState().busy).toEqual({});
});

test("cloneAndAdd sans dossier de projets : abandon si aucun dossier choisi", async () => {
  useMachineSettings.setState({ settings: { ...SETTINGS, projectsDir: null } });
  vi.mocked(settingsApi.pickFolder).mockResolvedValue(null);
  rust({});
  await useProjects.getState().cloneAndAdd(repo("f/onyx"), "onyx", "Projets/onyx");
  expect(invoke).not.toHaveBeenCalled();
  expect(fs.createProject).not.toHaveBeenCalled();
});

test("addFromFolder : dépôt déjà dans la liste", async () => {
  useProjects.setState({ projects: [p("q", "f/q")] });
  vi.mocked(settingsApi.pickFolder).mockResolvedValue("/ailleurs/q");
  rust({ projects_remote: () => "https://github.com/F/Q.git" });
  expect(await useProjects.getState().addFromFolder()).toBeNull();
  expect(useProjects.getState().error).toBe("Ce projet est déjà dans la liste");
});

test("addFromFolder : dossier sans GitHub", async () => {
  vi.mocked(settingsApi.pickFolder).mockResolvedValue("/home/u/memoire");
  rust({ projects_remote: () => null });
  expect(await useProjects.getState().addFromFolder()).toEqual({ path: "/home/u/memoire", repo: null, name: "memoire" });
});

test("openAdd : jeton refusé → reconnect, liste des projets intacte", async () => {
  useProjects.setState({ projects: [p("q", "f/q")] });
  vi.mocked(gh.fetchRepos).mockRejectedValue({ code: "reconnect", message: "Accès GitHub perdu" });
  rust({ projects_scan: () => [] });
  await useProjects.getState().openAdd();
  expect(useProjects.getState()).toMatchObject({ view: { kind: "add" }, reposError: "reconnect" });
  expect(useProjects.getState().projects).toHaveLength(1);
});

test("openAdd : dépôts et clones chargés", async () => {
  vi.mocked(gh.fetchRepos).mockResolvedValue([repo("f/q")]);
  rust({ projects_scan: () => [{ path: "/home/u/q", remote: "https://github.com/f/q" }] });
  await useProjects.getState().openAdd();
  expect(useProjects.getState().repos).toHaveLength(1);
  expect(useProjects.getState().clones?.get("f/q")).toEqual(["/home/u/q"]);
});

test("resolve : un projet non cloné ne relance pas le parcours à chaque affichage", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 15, 12));
  useProjects.setState({ projects: [p("z", "f/z")], scannedAt: null });
  rust({ projects_check: () => [], projects_scan: () => [] });
  await useProjects.getState().resolve();
  await useProjects.getState().resolve();
  expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === "projects_scan")).toHaveLength(1);
  vi.setSystemTime(new Date(2026, 11, 15, 12, 6));
  await useProjects.getState().resolve();
  expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === "projects_scan")).toHaveLength(2);
  vi.useRealTimers();
});
