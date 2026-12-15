import { beforeEach, expect, test, vi } from "vitest";
import * as api from "./git-api";
import type { GitInfo } from "./git-api";
import { useGit } from "./git-store";
import { githubLost, githubToken, useGithub } from "./github-store";
import * as pullsApi from "./pulls";

vi.mock("./git-api", () => ({ gitInfo: vi.fn(), gitFetch: vi.fn() }));
vi.mock("./pulls", () => ({ fetchPulls: vi.fn() }));
vi.mock("./github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: true })), githubToken: vi.fn(() => Promise.resolve("t")), githubLost: vi.fn() };
});

const info = (o: Partial<GitInfo> = {}): GitInfo => ({
  branch: "main",
  head: "abc1234",
  upstream: "origin/main",
  ahead: 0,
  behind: 0,
  changes: {},
  branches: [],
  commits: [],
  ...o,
});
const INITIAL = useGit.getState();
let now = 1_000_000;

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  useGit.setState(INITIAL, true);
  useGithub.setState({ connected: true });
  now += 10_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.mocked(api.gitInfo).mockResolvedValue(info());
  vi.mocked(api.gitFetch).mockResolvedValue();
  vi.mocked(pullsApi.fetchPulls).mockResolvedValue([]);
});

test("load : état lu, fetch, relu après le fetch", async () => {
  vi.mocked(api.gitInfo).mockResolvedValueOnce(info({ behind: 0 })).mockResolvedValueOnce(info({ behind: 2 }));
  await useGit.getState().load("q", "f/q");
  expect(api.gitFetch).toHaveBeenCalledWith("q");
  expect(api.gitInfo).toHaveBeenCalledTimes(2);
  expect(useGit.getState()).toMatchObject({ projectId: "q", fetchedAt: now, fetching: false, info: { behind: 2 } });
});

test("fetch espacé de 5 min, sauf forcé", async () => {
  await useGit.getState().load("q", null);
  now += 299_000;
  await useGit.getState().load("q", null);
  expect(api.gitFetch).toHaveBeenCalledTimes(1);
  await useGit.getState().fetchRemote(true);
  expect(api.gitFetch).toHaveBeenCalledTimes(2);
  now += 300_000;
  await useGit.getState().fetchRemote(false);
  expect(api.gitFetch).toHaveBeenCalledTimes(3);
});

test("fetch en échec : message, état local gardé", async () => {
  vi.mocked(api.gitFetch).mockRejectedValueOnce({ code: "io", message: "Délai dépassé" });
  // Projet jamais récupéré (les instants de fetch sont gardés par projet).
  await useGit.getState().load("jamais", null);
  expect(useGit.getState()).toMatchObject({ fetchError: "Délai dépassé", fetchedAt: null, info: { branch: "main" } });
});

test("pas un dépôt : pas de fetch", async () => {
  vi.mocked(api.gitInfo).mockResolvedValue(null);
  await useGit.getState().load("q", "f/q");
  expect(useGit.getState().info).toBeNull();
  expect(api.gitFetch).not.toHaveBeenCalled();
});

test("projet changé pendant un fetch ou une requête GitHub : pas d'écrasement", async () => {
  const f = deferred<void>();
  const p = deferred<pullsApi.Pull[]>();
  vi.mocked(api.gitFetch).mockReturnValueOnce(f.promise);
  vi.mocked(pullsApi.fetchPulls).mockReturnValueOnce(p.promise);
  const first = useGit.getState().load("q", "f/q");
  await vi.waitFor(() => expect(api.gitFetch).toHaveBeenCalled());
  vi.mocked(api.gitInfo).mockResolvedValue(info({ branch: "autre" }));
  await useGit.getState().load("r", null);
  f.resolve();
  p.resolve([{ number: 1 } as pullsApi.Pull]);
  await first;
  expect(useGit.getState()).toMatchObject({ projectId: "r", info: { branch: "autre" }, pulls: null });
});

test("loadPulls : conditions et erreurs", async () => {
  await useGit.getState().load("q", null);
  expect(pullsApi.fetchPulls).not.toHaveBeenCalled();
  useGithub.setState({ connected: false });
  await useGit.getState().load("r", "f/r");
  expect(pullsApi.fetchPulls).not.toHaveBeenCalled();
  useGithub.setState({ connected: true });
  vi.mocked(pullsApi.fetchPulls).mockRejectedValueOnce({ code: "reconnect", message: "Accès GitHub perdu" });
  await useGit.getState().loadPulls();
  expect(githubLost).toHaveBeenCalled();
  expect(useGit.getState().pullsError).toBe("Accès GitHub perdu");
  vi.mocked(pullsApi.fetchPulls).mockRejectedValueOnce({ code: "other", message: "Dépôt GitHub inaccessible" });
  await useGit.getState().loadPulls();
  expect(useGit.getState()).toMatchObject({ pullsError: "Dépôt GitHub inaccessible", pulls: null });
  vi.mocked(pullsApi.fetchPulls).mockResolvedValueOnce([{ number: 3 } as pullsApi.Pull]);
  await useGit.getState().loadPulls();
  expect(githubToken).toHaveBeenCalled();
  expect(useGit.getState()).toMatchObject({ pullsError: null, pulls: [{ number: 3 }] });
});

test("reset", async () => {
  await useGit.getState().load("q", null);
  useGit.getState().reset();
  expect(useGit.getState()).toMatchObject({ projectId: null, info: undefined });
});
