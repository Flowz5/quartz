import { beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../account/auth-store";
import { initProjects } from "./init";
import { useProjects } from "./projects-store";
import { useGit } from "./git-store";
import { useWorkspace } from "./workspace/workspace-store";

const mocks = vi.hoisted(() => ({ shown: () => {} }));
vi.mock("../app/overlay", () => ({
  onOverlayShown: vi.fn((cb: () => void) => {
    mocks.shown = cb;
    return Promise.resolve(() => {});
  }),
}));
vi.mock("../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});
vi.mock("./github-store", () => ({ githubToken: vi.fn(), githubLost: vi.fn() }));
vi.mock("./firestore", () => ({}));

const git = { refresh: vi.fn(() => Promise.resolve()), fetchRemote: vi.fn(() => Promise.resolve()), loadPulls: vi.fn(() => Promise.resolve()) };
const files = { recheck: vi.fn(() => Promise.resolve()), refreshDirs: vi.fn(() => Promise.resolve()) };
const actions = { resolve: vi.fn(() => Promise.resolve()), resetFor: vi.fn() };

let dispose: () => void = () => {};
beforeEach(() => {
  dispose();
  vi.clearAllMocks();
  useAuth.setState({ user: null } as never);
  useProjects.setState({ ...actions, view: { kind: "list" } });
  useWorkspace.setState(files);
  useGit.setState({ ...git, projectId: null });
  dispose = initProjects();
});

test("changement d'utilisateur : resetFor", () => {
  useAuth.setState({ user: { uid: "u1" } } as never);
  expect(actions.resetFor).toHaveBeenCalledWith("u1");
  useAuth.setState({ user: null } as never);
  expect(actions.resetFor).toHaveBeenLastCalledWith(null);
});

test("même utilisateur : pas de remise à zéro", () => {
  useAuth.setState({ user: { uid: "u1" } } as never);
  useAuth.setState({ user: { uid: "u1" }, other: 1 } as never);
  expect(actions.resetFor).toHaveBeenCalledTimes(1);
});

test("overlay affiché : chemins revérifiés", async () => {
  await Promise.resolve();
  mocks.shown();
  expect(actions.resolve).toHaveBeenCalled();
});

test("overlay affiché sur un projet ouvert : fichiers et dossiers revérifiés", async () => {
  await Promise.resolve();
  mocks.shown();
  expect(files.recheck).not.toHaveBeenCalled();
  expect(files.refreshDirs).not.toHaveBeenCalled();
  useProjects.setState({ view: { kind: "project", id: "q" } });
  useWorkspace.setState({ projectId: "q" });
  mocks.shown();
  expect(files.recheck).toHaveBeenCalled();
  expect(files.refreshDirs).toHaveBeenCalled();
});

test("overlay affiché sur un projet ouvert : état Git, fetch espacé et PR", async () => {
  await Promise.resolve();
  useGit.setState({ projectId: "q" });
  mocks.shown();
  expect(git.refresh).not.toHaveBeenCalled();
  useProjects.setState({ view: { kind: "project", id: "q" } });
  mocks.shown();
  expect(git.refresh).toHaveBeenCalled();
  expect(git.fetchRemote).toHaveBeenCalledWith(false);
  expect(git.loadPulls).toHaveBeenCalled();
});
