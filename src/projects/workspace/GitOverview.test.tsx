import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import type { GitInfo } from "../git-api";
import { useGit } from "../git-store";
import { useGithub } from "../github-store";
import type { Project } from "../model";
import type { Pull } from "../pulls";
import { GitOverview } from "./GitOverview";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../github-store", async () => {
  const { create } = await import("zustand");
  return { useGithub: create(() => ({ connected: true })), githubToken: vi.fn(), githubLost: vi.fn() };
});
vi.mock("../../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})) };
});

const NOW = new Date("2026-12-15T12:00:00Z").getTime();
const project: Project = { id: "q", name: "quartz", repo: "flowz5/quartz", notesDir: "Projets/quartz" };
const info = (o: Partial<GitInfo> = {}): GitInfo => ({
  branch: "develop",
  head: "7aa4c63",
  upstream: "origin/develop",
  ahead: 2,
  behind: 1,
  changes: { "a.ts": "modified", "b.ts": "untracked", "c.ts": "added" },
  branches: [
    { name: "develop", current: true, upstream: "origin/develop", ahead: 2, behind: 1 },
    { name: "feature/x", current: false, upstream: null, ahead: 0, behind: 0 },
  ],
  commits: [{ hash: "7aa4c63f00", short: "7aa4c63", subject: "merge: Étape 6b", author: "auteur", date: "2026-12-15T11:00:00Z" }],
  ...o,
});
const pull = (o: Partial<Pull> = {}): Pull => ({
  number: 9,
  title: "feat: 6b",
  url: "https://github.com/flowz5/quartz/pull/9",
  draft: false,
  head: "feature/x",
  base: "develop",
  updatedAt: "2026-12-15T09:00:00Z",
  author: "flowz5",
  checks: "success",
  ...o,
});
const actions = {
  load: vi.fn(() => Promise.resolve()),
  fetchRemote: vi.fn(() => Promise.resolve()),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  useGithub.setState({ connected: true });
  useGit.setState({
    projectId: "q",
    repo: "flowz5/quartz",
    info: info(),
    error: null,
    fetching: false,
    fetchedAt: NOW - 2 * 60_000,
    fetchError: null,
    pulls: [pull()],
    pullsError: null,
    ...actions,
  });
});

test("en-tête : branche, avance, retard, modifications, récupération", async () => {
  render(<GitOverview project={project} />);
  expect(screen.getByText("develop", { selector: "strong" })).toBeInTheDocument();
  // En-tête et ligne de la branche courante.
  expect(screen.getAllByText("↑2")).toHaveLength(2);
  expect(screen.getAllByText("↓1")).toHaveLength(2);
  expect(screen.getByText("origin/develop")).toBeInTheDocument();
  expect(screen.getByText("3 fichiers modifiés")).toBeInTheDocument();
  expect(screen.getByText("Récupéré il y a 2 min")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Actualiser" }));
  expect(actions.fetchRemote).toHaveBeenCalledWith(true);
});

test("variantes de l'en-tête", () => {
  useGit.setState({ info: info({ changes: { "a.ts": "modified" }, upstream: null, ahead: 0, behind: 0 }), fetchedAt: null });
  const { rerender } = render(<GitOverview project={project} />);
  expect(screen.getByText("1 fichier modifié")).toBeInTheDocument();
  expect(screen.getAllByText("sans suivi").length).toBeGreaterThan(0);
  expect(screen.queryByText("↑0")).toBeNull();
  expect(screen.getByText("Jamais récupéré")).toBeInTheDocument();
  useGit.setState({ info: info({ changes: {}, branch: null }), fetching: true });
  rerender(<GitOverview project={project} />);
  expect(screen.getByText("Aucune modification")).toBeInTheDocument();
  expect(screen.getByText("7aa4c63", { selector: "strong" })).toBeInTheDocument();
  expect(screen.getByText("Récupération…")).toBeInTheDocument();
  useGit.setState({ fetching: false, fetchError: "Délai dépassé" });
  rerender(<GitOverview project={project} />);
  expect(screen.getByText("Récupération impossible : Délai dépassé")).toBeInTheDocument();
});

test("pull requests", async () => {
  useGit.setState({
    pulls: [pull(), pull({ number: 8, checks: "failure" }), pull({ number: 7, checks: "pending", draft: true }), pull({ number: 6, checks: null })],
  });
  render(<GitOverview project={project} />);
  const list = screen.getByRole("list", { name: "Pull requests" });
  expect(within(list).getByLabelText("Vérifications réussies")).toBeInTheDocument();
  expect(within(list).getByLabelText("Vérifications en échec")).toBeInTheDocument();
  expect(within(list).getByLabelText("Vérifications en cours")).toBeInTheDocument();
  expect(within(list).getByText("Brouillon")).toBeInTheDocument();
  expect(within(list).getAllByText("feature/x → develop")).toHaveLength(4);
  await userEvent.click(within(list).getByText("#9"));
  expect(openUrl).toHaveBeenCalledWith("https://github.com/flowz5/quartz/pull/9");
});

test("pull requests : vide, non connecté, erreur, sans dépôt", async () => {
  useGit.setState({ pulls: [] });
  const { rerender } = render(<GitOverview project={project} />);
  expect(screen.getByText("Aucune pull request ouverte")).toBeInTheDocument();
  useGithub.setState({ connected: false });
  useGit.setState({ pulls: null });
  rerender(<GitOverview project={project} />);
  await userEvent.click(screen.getByRole("button", { name: "Connecter GitHub pour voir les pull requests" }));
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
  useGithub.setState({ connected: true });
  useGit.setState({ pullsError: "Dépôt GitHub inaccessible" });
  rerender(<GitOverview project={project} />);
  expect(screen.getByText("Dépôt GitHub inaccessible")).toBeInTheDocument();
  rerender(<GitOverview project={{ ...project, repo: null }} />);
  expect(screen.queryByText("Pull requests")).toBeNull();
});

test("branches et commits", async () => {
  render(<GitOverview project={project} />);
  const branches = screen.getByRole("list", { name: "Branches" });
  expect(within(branches).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["develop↑2↓1", "feature/xsans suivi"]);
  const commits = screen.getByRole("list", { name: "Derniers commits" });
  expect(within(commits).getByText("merge: Étape 6b")).toBeInTheDocument();
  expect(within(commits).getByText("auteur · il y a 1 h")).toBeInTheDocument();
  await userEvent.click(within(commits).getByText("7aa4c63"));
  expect(openUrl).toHaveBeenCalledWith("https://github.com/flowz5/quartz/commit/7aa4c63f00");
});

test("commits sans dépôt GitHub : pas de lien", () => {
  render(<GitOverview project={{ ...project, repo: null }} />);
  expect(within(screen.getByRole("list", { name: "Derniers commits" })).queryByRole("button")).toBeNull();
});

test("pas un dépôt Git", () => {
  useGit.setState({ info: null });
  render(<GitOverview project={project} />);
  expect(screen.getByText("Ce dossier n'est pas un dépôt Git.")).toBeInTheDocument();
});

test("charge l'état Git du projet à l'affichage", () => {
  useGit.setState({ projectId: null });
  render(<GitOverview project={project} />);
  expect(actions.load).toHaveBeenCalledWith("q", "flowz5/quartz");
});
