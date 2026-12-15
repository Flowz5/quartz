import { beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../account/auth-store";
import { initProjects } from "./init";
import { useProjects } from "./projects-store";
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

const files = { recheck: vi.fn(() => Promise.resolve()), refreshDirs: vi.fn(() => Promise.resolve()) };
const actions = { resolve: vi.fn(() => Promise.resolve()), resetFor: vi.fn() };

let dispose: () => void = () => {};
beforeEach(() => {
  dispose();
  vi.clearAllMocks();
  useAuth.setState({ user: null } as never);
  useProjects.setState({ ...actions, view: { kind: "list" } });
  useWorkspace.setState(files);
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
